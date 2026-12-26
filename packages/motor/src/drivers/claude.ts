/**
 * Driver do Claude pelo Agent SDK (`@anthropic-ai/claude-agent-sdk`), com o
 * `claude` instalado pelo usuário e o login dele (Keychain ou `~/.claude`).
 *
 * - Uma sessão é um `query()` com entrada em stream: cada `enviar` empurra uma mensagem do usuário.
 * - O MCP entra em `mcpServers`, por stdio ou por HTTP, só nesta sessão; `settingSources: []` deixa
 *   de fora as configurações, os MCP, as skills, os hooks e o `CLAUDE.md` do usuário e do projeto.
 *   Os conectores do claude.ai vêm da conta, não de arquivo: `ENABLE_CLAUDEAI_MCP_SERVERS` os desliga.
 * - As ferramentas de servidores `preAprovado` entram em `allowedTools` (`mcp__<servidor>`), se a
 *   política permite; as demais passam por `canUseTool`, que as classifica (`classificarClaude`) e
 *   aplica a política: `perguntar` vira `PedidoAprovacao`.
 * - As instruções da sessão (com as skills do app) vão no `append` do system prompt `claude_code`.
 * - Telemetria: as variáveis de `TELEMETRIA_CLAUDE` no ambiente, sem as `OTEL_*` herdadas.
 * - Texto parcial: `includePartialMessages` entrega os `stream_event`; cada `text_delta` vira
 *   `TextoParcial` e o bloco completo (`assistant`), `TextoFinal`.
 * - **Retomada:** a sessão nova recebe um `sessionId` (UUID) escolhido aqui, que é o `idNativo`; a
 *   retomada abre o `query()` com `resume`, como o `ClaudeAdapterV2` do T3. Para isso o SDK grava a
 *   transcrição (`persistSession`, o padrão) em `~/.claude/projects/`, como o Claude Code e o T3.
 * - **Queda:** quando o stream do SDK acaba sem que a sessão tenha sido encerrada (o processo do
 *   `claude` morreu), o turno corrente falha e a sessão recusa os próximos (`Canal.morrer`).
 */
import {
  deleteSession,
  query,
  type CanUseTool,
  type McpServerConfig,
  type Options,
  type PermissionResult,
  type Query,
  type SDKMessage,
  type SDKUserMessage,
} from "@anthropic-ai/claude-agent-sdk";
import * as Cause from "effect/Cause";
import * as Context from "effect/Context";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Schema from "effect/Schema";
import * as Canal from "../Canal.ts";
import { type ConfigSessao, type Driver, type DeteccaoProvider, FalhaProvider, Gravador } from "../Driver.ts";
import { alvoWeb, erroDoTurno, type Evento, type MotivoFim, resumir, textoDeBlocos } from "../eventos.ts";
import { ehNivelClaude, modelosClaude } from "../modelos.ts";
import {
  ambienteSemTelemetria,
  buscaWebLigada,
  caminhosDoComando,
  type ClassePedido,
  type Politica,
} from "../politica.ts";
import { type Ambiente, limparAmbiente, localizar, primeiraLinha } from "../processo.ts";
import { resolveClaudeSdkExecutablePath } from "../t3/ClaudeExecutable.ts";
import * as ClaudeHome from "../t3/ClaudeHome.ts";
import { compareSemverVersions } from "../t3/semver.ts";

/** `mcp__ifpr__buscar_norma` → `ifpr.buscar_norma`; ferramentas nativas ficam como vieram. */
export function nomeFerramentaClaude(nome: string): string {
  const partes = /^mcp__(.+?)__(.+)$/.exec(nome);
  return partes ? `${partes[1]}.${partes[2]}` : nome;
}

/** Os blocos de conteúdo do Claude que não são ferramenta. */
const BLOCOS_SEM_FERRAMENTA = new Set<string>(["text", "thinking", "redacted_thinking"]);

/**
 * Traduz as mensagens do Agent SDK em eventos. Guarda o nome de cada `tool_use` para o resultado,
 * que só traz o id. `servidoresApp` são os servidores MCP `preAprovado` da sessão (o tipo das
 * ferramentas, `classificarClaude`).
 */
export function criarNormalizadorClaude(
  opcoes: { readonly semFerramentas?: boolean; readonly servidoresApp?: ReadonlyArray<string> } = {},
): (mensagem: SDKMessage) => ReadonlyArray<Evento> {
  const nomes = new Map<string, string>();
  return (mensagem) => {
    switch (mensagem.type) {
      case "stream_event": {
        // Texto de subagente (`parent_tool_use_id`) não é a resposta; ele chega pela ferramenta.
        if (mensagem.parent_tool_use_id !== null) return [];
        const evento = mensagem.event;
        if (evento.type === "content_block_delta" && evento.delta.type === "text_delta") {
          return [{ _tag: "TextoParcial", texto: evento.delta.text }];
        }
        return [];
      }
      case "assistant": {
        // Mensagens de subagentes (`parent_tool_use_id`) ficam de fora: o resultado chega pela ferramenta.
        if (mensagem.parent_tool_use_id !== null) return [];
        const eventos: Array<Evento> = [];
        for (const bloco of mensagem.message.content) {
          if (bloco.type === "text" && bloco.text.trim() !== "") {
            eventos.push({ _tag: "TextoFinal", texto: bloco.text });
          } else if (bloco.type === "tool_use" || bloco.type === "mcp_tool_use") {
            const nome = nomeFerramentaClaude(bloco.name);
            nomes.set(bloco.id, nome);
            const entrada = registroDe(bloco.input);
            const web =
              bloco.name === "WebFetch"
                ? alvoWeb("ler", entrada.url)
                : bloco.name === "WebSearch"
                  ? alvoWeb("pesquisar", entrada.query)
                  : undefined;
            eventos.push({
              _tag: "FerramentaIniciada",
              id: bloco.id,
              nome,
              tipo: classificarClaude(bloco.name, entrada, opcoes.servidoresApp ?? []).tipo,
              ...(web === undefined ? {} : { web }),
              entrada: bloco.input,
            });
          } else if (opcoes.semFerramentas === true && !BLOCOS_SEM_FERRAMENTA.has(bloco.type)) {
            // No lado seguro: numa sessão de julgamento, bloco que não é texto nem raciocínio
            // (`server_tool_use`, resultados de ferramentas do servidor, tipos novos) conta como ferramenta.
            eventos.push({
              _tag: "FerramentaIniciada",
              id: `bloco-${eventos.length}`,
              nome: `bloco.${bloco.type}`,
              tipo: "outra",
              entrada: {},
            });
          }
        }
        return eventos;
      }
      case "user": {
        if (mensagem.parent_tool_use_id !== null || typeof mensagem.message.content === "string") return [];
        const eventos: Array<Evento> = [];
        for (const bloco of mensagem.message.content) {
          if (bloco.type !== "tool_result") continue;
          eventos.push({
            _tag: "FerramentaConcluida",
            id: bloco.tool_use_id,
            nome: nomes.get(bloco.tool_use_id) ?? "",
            resumo: resumir(textoDeBlocos(bloco.content)),
            falhou: bloco.is_error === true,
          });
        }
        return eventos;
      }
      case "result": {
        const eventos: Array<Evento> = [
          {
            _tag: "UsoTokens",
            entrada: mensagem.usage.input_tokens,
            saida: mensagem.usage.output_tokens,
            cacheLeitura: mensagem.usage.cache_read_input_tokens ?? 0,
            cacheEscrita: mensagem.usage.cache_creation_input_tokens ?? 0,
            custoUsd: mensagem.total_cost_usd,
          },
        ];
        let motivo: MotivoFim = "concluido";
        if (mensagem.subtype !== "success") {
          eventos.push(erroDoTurno(`turno terminou com ${mensagem.subtype}`));
          motivo = "falha";
        } else if (mensagem.is_error) {
          eventos.push(erroDoTurno(mensagem.result));
          motivo = "falha";
        }
        eventos.push({ _tag: "FimTurno", motivo });
        return eventos;
      }
      default:
        return [];
    }
  };
}

/** A entrada de uma ferramenta como registro (o SDK a tipa como `unknown`). */
const registroDe = (valor: unknown): Record<string, unknown> =>
  typeof valor === "object" && valor !== null && !Array.isArray(valor) ? (valor as Record<string, unknown>) : {};

const PROVIDER = "claude" as const;
const ehFalhaProvider = Schema.is(FalhaProvider);

const LEITURA = new Set(["Read", "Glob", "Grep", "LS", "NotebookRead"]);
const ESCRITA = new Set(["Write", "Edit", "MultiEdit", "NotebookEdit"]);
const WEB = new Set(["WebFetch", "WebSearch"]);
const RECURSOS_MCP = new Set(["ReadMcpResourceTool", "ListMcpResourcesTool"]);

/**
 * Classifica o pedido do `canUseTool` pelo nome da ferramenta do Claude Code e tira da entrada os
 * caminhos que ele toca. `servidoresApp` são os servidores MCP `preAprovado` da sessão.
 */
export function classificarClaude(
  ferramenta: string,
  entrada: Record<string, unknown>,
  servidoresApp: ReadonlyArray<string>,
): ClassePedido {
  const caminho = (chave: string) => (typeof entrada[chave] === "string" ? [entrada[chave]] : []);
  const mcp = /^mcp__(.+?)__/.exec(ferramenta);
  if (mcp) return { tipo: servidoresApp.includes(mcp[1] ?? "") ? "mcp-app" : "mcp-outro", caminhos: [] };
  if (RECURSOS_MCP.has(ferramenta)) {
    const servidor = typeof entrada.server === "string" ? entrada.server : undefined;
    return { tipo: servidor !== undefined && servidoresApp.includes(servidor) ? "mcp-app" : "mcp-outro", caminhos: [] };
  }
  if (LEITURA.has(ferramenta)) {
    return { tipo: "leitura", caminhos: [...caminho("file_path"), ...caminho("path"), ...caminho("notebook_path")] };
  }
  if (ESCRITA.has(ferramenta))
    return { tipo: "escrita", caminhos: [...caminho("file_path"), ...caminho("notebook_path")] };
  if (ferramenta === "Bash") {
    return { tipo: "comando", caminhos: typeof entrada.command === "string" ? caminhosDoComando(entrada.command) : [] };
  }
  if (WEB.has(ferramenta)) {
    const exigeUrl = ferramenta === "WebFetch";
    const urls = exigeUrl && typeof entrada.url === "string" && entrada.url.trim() !== "" ? [entrada.url] : [];
    return {
      tipo: "web",
      caminhos: [],
      ...(urls.length > 0 ? { urls } : {}),
      ...(exigeUrl ? { exigeUrl: true } : {}),
    };
  }
  return { tipo: "outra", caminhos: [] };
}

/** `mcpServers` do `query()`: `McpHttpServerConfig` do Agent SDK. */
export function mcpServersClaude(config: ConfigSessao): Record<string, McpServerConfig> {
  const saida: Record<string, McpServerConfig> = {};
  for (const servidor of config.servidoresMcp) {
    saida[servidor.nome] = {
      type: "http" as const,
      url: servidor.url,
      ...(servidor.cabecalhos ? { headers: { ...servidor.cabecalhos } } : {}),
      // Sem isso, as ferramentas MCP ficam atrás do ToolSearch, e cada turno gasta duas idas e
      // voltas só para descobri-las.
      alwaysLoad: true,
    };
  }
  return saida;
}

function mensagemDoUsuario(texto: string): SDKUserMessage {
  return { type: "user", message: { role: "user", content: texto }, parent_tool_use_id: null };
}

/**
 * Ambiente de todo processo `claude` do app: telemetria desligada e sem os conectores do claude.ai
 * (Gmail, Drive, Notion…), que chegariam ao modelo em toda sessão, já que `settingSources: []` não
 * os alcança.
 */
export function ambienteClaude(ambiente: Ambiente): Record<string, string | undefined> {
  return { ...ambienteSemTelemetria(PROVIDER, limparAmbiente(ambiente)), ENABLE_CLAUDEAI_MCP_SERVERS: "false" };
}

/** Ambiente passado ao SDK do Claude na sessão (nova, retomada ou sem ferramentas), a partir de `ambienteClaude`. */
export function envSessaoClaude(
  ambiente: Ambiente,
  opcoes: { readonly retomar?: string | undefined; readonly semFerramentas?: boolean | undefined },
): Record<string, string | undefined> {
  return {
    ...ambienteClaude(ambiente),
    // Como o T3 (`claudeQueryEnvironment`): na retomada, o primeiro pedido espera os MCP conectarem;
    // sem isso, o Claude diz ao modelo que o servidor `ifpr` caiu.
    ...(opcoes.retomar === undefined ? {} : { MCP_CONNECTION_NONBLOCKING: "0" }),
    // Julgamento: um turno por sessão, então gravar o pedido no cache (1,25× o preço da entrada) não
    // tem retorno; no teste real, 343 mil tokens foram gravados no cache sem nenhuma leitura útil.
    ...(opcoes.semFerramentas === true ? { DISABLE_PROMPT_CACHING: "1" } : {}),
  };
}

const opcoesBase = (ambiente: Ambiente, executavel: string) =>
  ({
    pathToClaudeCodeExecutable: executavel,
    env: ambienteClaude(ambiente),
    // Isolamento: sem settings, CLAUDE.md, hooks nem MCP do usuário ou do projeto.
    settingSources: [],
    persistSession: false,
  }) satisfies Options;

/** Prompt que nunca entrega mensagem: o SDK inicializa (login, modelos) sem chamar a API. */
// oxlint-disable-next-line require-yield -- nunca entrega mensagem, então nenhum prompt chega à API
async function* nuncaEntrega(sinal: AbortSignal): AsyncGenerator<SDKUserMessage> {
  await new Promise<void>((resolver) => sinal.addEventListener("abort", () => resolver(), { once: true }));
}

/** As ferramentas nativas de web do Claude Code: a busca e a leitura de página. */
export const FERRAMENTAS_WEB_CLAUDE = ["WebSearch", "WebFetch"] as const;

/** As opções do `query` que tiram a web da sessão: com a busca web desligada na política, as duas ferramentas saem. */
export function opcoesWebClaude(politica: Politica): { disallowedTools?: Array<string> } {
  return buscaWebLigada(politica) ? {} : { disallowedTools: [...FERRAMENTAS_WEB_CLAUDE] };
}

/**
 * O Claude Code mais antigo que o app usa. O Agent SDK entrega os `mcpServers` na mensagem de
 * inicialização (`mcpServersDelivery: "initialize"`, o padrão desde o 0.3.333) e encerra a sessão com erro
 * se o Claude Code é anterior a esta versão, que não os lê. Conferir a versão antes dá à pessoa o que
 * fazer (atualizar), em vez da falha do SDK. A entrega `"argv"` aceita qualquer versão, mas põe os
 * cabeçalhos dos servidores, com o token do `ifpr`, na linha de comando. Conferir ao subir o SDK.
 */
export const VERSAO_MINIMA_CLAUDE = "2.1.326";

/**
 * A versão na primeira linha do `claude --version`, se ela tem a forma do Claude Code
 * (`2.1.30 (Claude Code)`); senão, `undefined`. O sufixo é só o do semver: noutro, a comparação com a
 * versão mínima seria por texto, em que `2.1.9rc1` passa de `2.1.326`.
 */
export function versaoClaudeValida(linha: string): string | undefined {
  return /^(\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.+-]+)?) \(Claude Code\)\s*$/.exec(linha.trim())?.[1];
}

export const make = Effect.fn("DriverClaude.make")(function* (opcoes: { readonly ambiente: Ambiente }) {
  /**
   * O `claude` do PATH ou, sem ele, o da pasta do instalador oficial (`~/.local/bin`): a pessoa que
   * acabou de instalar (o passo guiado das boas-vindas, M1.8) tem o PATH novo só nos terminais novos, e
   * o servidor leu o PATH ao abrir. No Windows o SDK não passa pelo shell: o `claude.cmd` do npm vira o
   * `claude.exe` do pacote (T3).
   */
  const path = yield* Path.Path;
  const sistemaArquivos = yield* FileSystem.FileSystem;
  /** Os candidatos, em ordem: o do PATH e os da pasta do instalador oficial. */
  const candidatos = Effect.gen(function* () {
    const casa = opcoes.ambiente.HOME ?? opcoes.ambiente.USERPROFILE;
    const achados: Array<string> = [];
    for (const nome of [
      "claude",
      ...(casa === undefined
        ? []
        : [path.join(casa, ".local", "bin", "claude"), path.join(casa, ".local", "bin", "claude.exe")]),
    ]) {
      const local = yield* localizar(nome, opcoes.ambiente);
      if (Option.isSome(local) && !achados.includes(local.value)) achados.push(local.value);
    }
    return achados;
  });
  /**
   * O primeiro candidato que responde ao `--version` como o Claude Code (`versaoClaudeValida`), da
   * `VERSAO_MINIMA_CLAUDE` em diante: um arquivo `claude` qualquer no PATH não conta como instalado, e um
   * Claude Code antigo no PATH não esconde o novo da pasta do instalador. Só com antigos, a versão do
   * primeiro deles vai em `versaoAntiga`.
   */
  const localizarExecutavel = Effect.gen(function* () {
    let versaoAntiga: string | undefined;
    for (const candidato of yield* candidatos) {
      const resolvido = yield* resolveClaudeSdkExecutablePath(candidato, limparAmbiente(opcoes.ambiente));
      const linha = yield* primeiraLinha(resolvido, ["--version"], opcoes.ambiente);
      const versao = Option.isSome(linha) ? versaoClaudeValida(linha.value) : undefined;
      if (versao === undefined) continue;
      if (compareSemverVersions(versao, VERSAO_MINIMA_CLAUDE) >= 0) return { executavel: resolvido, versao };
      versaoAntiga ??= versao;
    }
    return { executavel: undefined, versaoAntiga };
  });
  // Só os serviços: o contexto inteiro levaria o `Scope` e o span da montagem a cada `detectar`.
  const servicosLocalizar = Context.pick(
    FileSystem.FileSystem,
    Path.Path,
    ChildProcessSpawner.ChildProcessSpawner,
  )(yield* Effect.context<Effect.Services<typeof localizarExecutavel>>());
  let achado = yield* localizarExecutavel;
  const procurar = localizarExecutavel.pipe(
    Effect.provideContext(servicosLocalizar),
    Effect.tap((novo) =>
      Effect.sync(() => {
        achado = novo;
      }),
    ),
  );
  /**
   * O executável achado e conferido. Enquanto não acha um que sirva, ou se o guardado deixou de existir (a pessoa
   * desinstalou ou trocou de instalação), procura de novo a cada pedido, sem reiniciar o app. O `detectar`
   * sempre procura: a versão no mesmo caminho pode ter mudado.
   */
  const executavelAtual = Effect.gen(function* () {
    if (
      achado.executavel !== undefined &&
      (yield* sistemaArquivos.exists(achado.executavel).pipe(Effect.orElseSucceed(() => false)))
    )
      return achado;
    return yield* procurar;
  });
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const aleatorio = yield* SecureRandom.SecureRandom;

  const detectar: Driver["detectar"] = Effect.gen(function* () {
    const { executavel, versao, versaoAntiga } = yield* procurar;
    if (executavel === undefined) {
      if (versaoAntiga !== undefined) {
        return {
          provider: PROVIDER,
          instalado: false,
          autenticado: false,
          versao: versaoAntiga,
          versaoMinima: VERSAO_MINIMA_CLAUDE,
          mensagem: `Claude Code ${versaoAntiga}: versão antiga, o app precisa da ${VERSAO_MINIMA_CLAUDE} ou mais nova`,
        } satisfies DeteccaoProvider;
      }
      return {
        provider: PROVIDER,
        instalado: false,
        autenticado: false,
        mensagem: "CLI `claude` não encontrada no PATH",
      } satisfies DeteccaoProvider;
    }
    // @effect-diagnostics-next-line abortControllerInEffect:off -- o Agent SDK recebe um AbortController, não um AbortSignal
    const abortar = new AbortController();
    const conta = yield* Effect.tryPromise({
      try: async () => {
        const consulta = query({
          prompt: nuncaEntrega(abortar.signal),
          options: { ...opcoesBase(opcoes.ambiente, executavel), abortController: abortar },
        });
        const inicio = await consulta.initializationResult();
        return { conta: inicio.account, modelos: inicio.models };
      },
      catch: Canal.falhaDe(PROVIDER, "detectar"),
    }).pipe(Effect.timeout("30 seconds"), Effect.ensuring(Effect.sync(() => abortar.abort())), Effect.option);
    const info = Option.getOrUndefined(conta)?.conta;
    const modelos = modelosClaude(Option.getOrUndefined(conta)?.modelos ?? []);
    // Mesmo critério do T3 (`ClaudeProvider.ts`): chave de API, e-mail ou assinatura contam como login.
    const autenticado =
      info !== undefined && (info.apiKeySource !== undefined || info.email !== undefined || !!info.subscriptionType);
    // Com um `managed-mcp.json` da organização, o Claude ignora os MCP da sessão: o `ifpr` não sobe.
    const mcpGerenciado = yield* ClaudeHome.hasClaudeManagedMcpConfig();
    return {
      provider: PROVIDER,
      instalado: true,
      autenticado,
      versao,
      ...(info?.tokenSource ? { metodo: info.tokenSource } : info?.apiKeySource ? { metodo: "apiKey" } : {}),
      ...(info?.subscriptionType ? { plano: info.subscriptionType } : {}),
      ...(autenticado ? {} : { mensagem: "Claude sem login: rode `claude` no Terminal e entre na conta" }),
      ...(autenticado && modelos.length > 0 ? { modelos } : {}),
      ...(mcpGerenciado
        ? {
            aviso:
              "Uma configuração da sua instituição neste computador impede o Claude de consultar a base do IFPR. Fale com a TI do campus (arquivo managed-mcp.json).",
          }
        : {}),
    } satisfies DeteccaoProvider;
  }).pipe(
    Effect.provideService(ChildProcessSpawner.ChildProcessSpawner, spawner),
    Effect.provideService(FileSystem.FileSystem, sistemaArquivos),
  );

  const iniciar = Effect.fn("DriverClaude.iniciar")(function* (config: ConfigSessao, politica: Politica) {
    const { executavel, versaoAntiga } = yield* executavelAtual;
    if (executavel === undefined) {
      const tipo = versaoAntiga === undefined ? "cliAusente" : "versao";
      return yield* new FalhaProvider({ provider: PROVIDER, operacao: "iniciar", tipo });
    }
    const canal = yield* Canal.comPolitica(politica, config.pastaTrabalho);
    const gravar = yield* Gravador;
    const servicos = yield* Effect.context<never>();
    const servidoresApp = config.servidoresMcp.filter((s) => s.preAprovado).map((s) => s.nome);
    const entrada = yield* Queue.unbounded<SDKUserMessage, Cause.Done>();
    const queda = yield* Deferred.make<FalhaProvider>();
    // O id da sessão no Claude: escolhido aqui na sessão nova, o retomado na retomada. O SDK o confirma
    // em cada mensagem (`session_id`); se mudar, vale o dele.
    let idNativo = config.retomar ?? (yield* aleatorio.uuidV4());
    // @effect-diagnostics-next-line abortControllerInEffect:off -- o Agent SDK recebe um AbortController; o finalizador da sessão aborta
    const abortar = new AbortController();

    const canUseTool: CanUseTool = async (ferramenta, dados, contexto) => {
      gravar("entrada", { type: "can_use_tool", toolName: ferramenta, input: dados, toolUseID: contexto.toolUseID });
      const { decisao, motivo } = await Effect.runPromiseWith(servicos)(
        canal.aprovar({
          id: contexto.toolUseID,
          ferramenta: nomeFerramentaClaude(ferramenta),
          descricao: contexto.title ?? contexto.description ?? `usar ${ferramenta}`,
          entrada: dados,
          classe: classificarClaude(ferramenta, dados, servidoresApp),
        }),
        { signal: contexto.signal },
      );
      const resposta: PermissionResult =
        decisao === "permitir"
          ? { behavior: "allow", updatedInput: dados }
          : { behavior: "deny", message: motivo ?? "O usuário negou esta ação." };
      gravar("saida", { type: "can_use_tool_response", toolUseID: contexto.toolUseID, ...resposta });
      return resposta;
    };

    const base = opcoesBase(opcoes.ambiente, executavel);
    const env = envSessaoClaude(opcoes.ambiente, {
      retomar: config.retomar,
      semFerramentas: config.semFerramentas,
    });

    const consulta: Query = query({
      prompt: Stream.toAsyncIterable(Stream.fromQueue(entrada)),
      options: {
        ...base,
        env,
        // Julgamento: a sessão não é retomada, e o PPC não fica na transcrição do `~/.claude/projects/`.
        persistSession: config.semFerramentas !== true,
        ...(config.retomar === undefined ? { sessionId: idNativo } : { resume: config.retomar }),
        abortController: abortar,
        cwd: config.pastaTrabalho,
        mcpServers: mcpServersClaude(config),
        // As ferramentas do app passam sem `canUseTool` quando a política as permite.
        // WebSearch e WebFetch ficam fora de `allowedTools` para passarem pelo `canUseTool` e pelo
        // filtro determinístico de URL de `avaliar`.
        allowedTools: politica.ferramentas.mcpApp === "permitir" ? servidoresApp.map((nome) => `mcp__${nome}`) : [],
        ...opcoesWebClaude(politica),
        // Julgamento: nenhuma ferramenta no contexto e nenhuma pergunta (`dontAsk` nega o que não foi
        // pré-aprovado); o prompt de sistema é só o do app.
        permissionMode: config.semFerramentas === true ? "dontAsk" : "default",
        ...(config.semFerramentas === true ? { tools: [] } : {}),
        canUseTool,
        includePartialMessages: true,
        ...(config.instrucoes === undefined
          ? {}
          : config.semFerramentas === true
            ? { systemPrompt: config.instrucoes }
            : { systemPrompt: { type: "preset" as const, preset: "claude_code" as const, append: config.instrucoes } }),
        ...(config.modelo ? { model: config.modelo } : {}),
        ...(ehNivelClaude(config.esforco) ? { effort: config.esforco } : {}),
      },
    });
    yield* Effect.addFinalizer(() =>
      Effect.sync(() => {
        abortar.abort();
        consulta.close();
      }),
    );

    const normalizar = criarNormalizadorClaude({ semFerramentas: config.semFerramentas === true, servidoresApp });
    // Interrompido, o turno do Claude termina com `error_during_execution` (medido com o SDK 0.3.321):
    // não é erro para a pessoa, e o fim do turno sai como interrupção.
    let interrompendo = false;
    const depoisDeInterromper = (evento: Evento): ReadonlyArray<Evento> => {
      if (!interrompendo) return [evento];
      if (evento._tag === "Erro" && evento.mensagem.includes("error_during_execution")) return [];
      if (evento._tag !== "FimTurno") return [evento];
      interrompendo = false;
      return [{ _tag: "FimTurno", motivo: "interrompido" }];
    };
    yield* Stream.fromAsyncIterable(consulta, Canal.falhaDe(PROVIDER, "ler mensagens")).pipe(
      Stream.runForEach((mensagem) => {
        gravar("entrada", mensagem);
        if (typeof mensagem.session_id === "string" && mensagem.session_id !== "") idNativo = mensagem.session_id;
        return Effect.forEach(normalizar(mensagem).flatMap(depoisDeInterromper), canal.emitir, { discard: true });
      }),
      // O stream só acaba sozinho se o processo do `claude` acabou: é queda. No encerramento da sessão,
      // o fiber é interrompido antes.
      Effect.exit,
      Effect.flatMap((saida) => {
        const erro = Exit.isFailure(saida) ? Cause.squash(saida.cause) : undefined;
        const falha = ehFalhaProvider(erro)
          ? erro
          : erro !== undefined
            ? Canal.falhaDe(PROVIDER, "sessão")(erro)
            : new FalhaProvider({ provider: PROVIDER, operacao: "sessão", tipo: "queda" });
        return Deferred.succeed(queda, falha).pipe(Effect.andThen(canal.morrer(falha)), Effect.uninterruptible);
      }),
      Effect.forkScoped,
    );

    return {
      get idNativo() {
        return idNativo;
      },
      queda: Deferred.await(queda),
      enviar: (texto) =>
        canal.turno(
          Effect.suspend(() => {
            const mensagem = mensagemDoUsuario(texto);
            gravar("saida", mensagem);
            return Queue.offer(entrada, mensagem);
          }),
        ),
      responder: canal.responder,
      interromper: Effect.tryPromise({
        try: () => {
          interrompendo = true;
          return consulta.interrupt();
        },
        catch: Canal.falhaDe(PROVIDER, "interromper"),
      }).pipe(Effect.asVoid),
    } satisfies Awaited<Effect.Success<ReturnType<Driver["iniciar"]>>>;
  });

  /**
   * A transcrição `<id>.jsonl` (e a pasta dos subagentes) em `~/.claude/projects/`, pelo `deleteSession`
   * do SDK, que procura no diretório do projeto (a pasta da conversa). Sem transcrição, nada a apagar.
   */
  const esquecer = Effect.fn("DriverClaude.esquecer")(function* (idNativo: string, pastaTrabalho: string) {
    return yield* Effect.tryPromise({
      try: () => deleteSession(idNativo, { dir: pastaTrabalho }),
      catch: (falha) => String(falha),
    }).pipe(
      Effect.as(true),
      Effect.catch((falha) =>
        /not found/i.test(falha)
          ? Effect.succeed(true)
          : Effect.logWarning(`Claude: não foi possível apagar a transcrição: ${falha}`).pipe(Effect.as(false)),
      ),
    );
  });

  return { detectar, iniciar, esquecer } satisfies Driver;
});
