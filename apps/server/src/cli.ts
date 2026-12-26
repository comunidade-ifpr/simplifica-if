/**
 * A CLI do servidor local (`effect/cli`), carregada pelo `bin.ts` fora do caminho rápido da ponte MCP.
 *
 *   node apps/server/src/bin.ts --banco tmp/kb.sqlite [--porta 0] [--pasta-estado <dir>]
 *        [--origem app://simplifica]… [--canal dev|beta|estavel] [--pasta-skills <dir>] [--pasta-tarefas <dir>]
 *        [--tarefas-do-checkout] [--pasta-trabalhos <dir>]
 *        [--pasta-atualizacao <dir>] [--feed-atualizacao <url>] [--chave-atualizacao <base64>] [--versao-app 0.2.0]
 *        [--pasta-logs <dir>] [--traces completo|caixa-preta|desligado]
 *
 * Com `--pasta-atualizacao` (M1.10), antes de abrir a base, o servidor atende a troca pendente na pasta
 * (`prepararAbertura`) e abre a base mais nova entre a baixada e a do `--banco` (a empacotada); depois,
 * confere o feed da política na abertura e a cada 24 h.
 *
 * O token chega por `SIMPLIFICA_SERVIDOR_TOKEN` ou pelo envelope no stdin (`partida.ts`). Pronto o
 * servidor, a única linha do stdout é a `LinhaPartida` em JSON; os logs vão para o stderr, em logfmt.
 *
 * Com `--pasta-logs`, os spans e os logs vão também para `traces.jsonl` e `logs-otlp.jsonl` nessa pasta
 * (OTLP/JSON, `observabilidade/`), conforme `--traces`.
 *
 * Encerramento: SIGTERM ou SIGINT (o `NodeRuntime.runMain` interrompe o programa) ou, com o token pelo
 * stdin, o stdin fechado ou o processo pai trocado. Em todos os casos o escopo fecha: o RPC para, as
 * conversas se encerram (o processo de cada provider morre) e o servidor MCP fecha. Depois disso o
 * processo sai, mesmo que sobre algum handle aberto.
 */
import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import * as NodeServices from "@effect/platform-node/NodeServices";
import * as Cause from "effect/Cause";
import * as Config from "effect/Config";
import * as Console from "effect/Console";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as FontesNormativas from "@simplifica-if/kb/FontesNormativas";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Runtime from "effect/Runtime";
import * as Schema from "effect/Schema";
import * as Command from "effect/cli/Command";
import * as Flag from "effect/cli/Flag";
import { lerEstado, lerOrigemCatalogo, prepararAbertura } from "@simplifica-if/atualizacao/local";
import { layerHttp, opcoesDaPolitica } from "@simplifica-if/atualizacao/remoto";
import { LinhaPartida, VARIAVEL_TOKEN } from "@simplifica-if/contratos-app";
import { CANAIS } from "@simplifica-if/kb/canal";
import { POLITICA_FABRICA } from "@simplifica-if/motor/politica";
import * as Drivers from "@simplifica-if/motor/drivers";
import * as HostProcess from "@simplifica-if/motor/t3/HostProcess";
import { expandHomePath, fixPath } from "@simplifica-if/motor/t3/os-jank";
import { SUBCOMANDO_PONTE } from "./constantes.ts";
import * as Partida from "./partida.ts";
import { comandoPonte } from "./ponte.ts";
import * as Banco from "./persistencia/Banco.ts";
import * as Servidor from "./servidor.ts";
import * as Observabilidade from "./observabilidade/Observabilidade.ts";
import { awaitLauncherLoss } from "./t3/launcherWatch.ts";
import pacote from "../package.json" with { type: "json" };

const VERSAO = pacote.version;

const codificarLinha = Schema.encodeEffect(Schema.fromJsonString(LinhaPartida));

/** A pasta de estado padrão: a do app em cada sistema. Não pode ficar num repositório (guarda o login do Antigravity). */
const pastaEstadoPadrao = Effect.gen(function* () {
  const path = yield* Path.Path;
  const home = yield* HostProcess.HomeDirectory;
  return (yield* HostProcess.Platform) === "darwin"
    ? path.join(home, "Library", "Application Support", "simplifica-if")
    : path.join(home, ".simplifica-if");
});

/**
 * A pasta de skills quando `--pasta-skills` não a dá: no desenvolvimento
 * (este módulo rodando do código-fonte, `apps/server/src/cli.ts`), o `catalogo/skills` do checkout; no
 * bundle do app, nenhuma (o desktop passa `<Resources>/skills`).
 */
const pastaSkillsPadrao = Effect.gen(function* () {
  const path = yield* Path.Path;
  const fs = yield* FileSystem.FileSystem;
  const aqui = import.meta.filename;
  if (aqui === undefined || path.basename(aqui) !== "cli.ts") return undefined;
  const pasta = path.resolve(path.dirname(aqui), "..", "..", "..", "catalogo", "skills");
  return (yield* fs.exists(pasta).pipe(Effect.orElseSucceed(() => false))) ? pasta : undefined;
});

/**
 * A pasta dos manifestos de tarefa quando `--pasta-tarefas` não a dá: no desenvolvimento, o
 * `catalogo/tarefas` do checkout; no bundle do app, nenhuma (o desktop passa `<Resources>/tarefas`).
 */
const pastaTarefasPadrao = Effect.gen(function* () {
  const path = yield* Path.Path;
  const fs = yield* FileSystem.FileSystem;
  const aqui = import.meta.filename;
  if (aqui === undefined || path.basename(aqui) !== "cli.ts") return undefined;
  const pasta = path.resolve(path.dirname(aqui), "..", "..", "..", "catalogo", "tarefas");
  return (yield* fs.exists(pasta).pipe(Effect.orElseSucceed(() => false))) ? pasta : undefined;
});

/** A raiz das pastas de tarefa: `Documentos/Simplifica IF` (o desktop passa a do sistema). */
const pastaTrabalhosPadrao = Effect.gen(function* () {
  const path = yield* Path.Path;
  return path.join(yield* HostProcess.HomeDirectory, "Documents", "Simplifica IF");
});

const servidor = Command.make(
  "simplifica-servidor",
  {
    banco: Flag.String("banco").pipe(
      Flag.withDescription("kb.sqlite servido pelo MCP e pela leitura (ou SIMPLIFICA_KB)"),
      Flag.withFallbackConfig(Config.String("SIMPLIFICA_KB")),
    ),
    porta: Flag.Int("porta").pipe(Flag.withDescription("porta do RPC; 0 escolhe uma livre"), Flag.withDefault(0)),
    pastaEstado: Flag.String("pasta-estado").pipe(
      Flag.withDescription("pasta do app: conversas (conversas.sqlite), CLIs gerenciadas e perfil do Antigravity"),
      Flag.optional,
    ),
    origens: Flag.String("origem").pipe(
      Flag.withDescription("origem de navegador aceita no WebSocket (repetível)"),
      Flag.atLeast(0),
    ),
    canal: Flag.Literals("canal", CANAIS).pipe(
      Flag.withDescription("canal da base quando o banco não registra um"),
      Flag.withDefault("dev"),
    ),
    pastaSkills: Flag.String("pasta-skills").pipe(
      Flag.withDescription(
        "pasta das skills do app (as com bloco simplifica: no SKILL.md); padrão no desenvolvimento: catalogo/skills do checkout",
      ),
      Flag.optional,
    ),
    pastaTarefas: Flag.String("pasta-tarefas").pipe(
      Flag.withDescription(
        "pasta dos manifestos de tarefa (<id>.yaml), o catálogo do Início; padrão no desenvolvimento: catalogo/tarefas do checkout",
      ),
      Flag.optional,
    ),
    tarefasDoCheckout: Flag.Boolean("tarefas-do-checkout").pipe(
      Flag.withDescription(
        "a pasta de tarefas é a do checkout (desenvolvimento): o catálogo dela vence sempre o baixado; sem a flag, é a do instalador, ordenada pelo origem.json do build",
      ),
      Flag.withDefault(false),
    ),
    pastaTrabalhos: Flag.String("pasta-trabalhos").pipe(
      Flag.withDescription("raiz das pastas de tarefa; padrão: Documents/Simplifica IF na pasta pessoal"),
      Flag.optional,
    ),
    pastaAtualizacao: Flag.String("pasta-atualizacao").pipe(
      Flag.withDescription(
        "liga a atualização da base, das skills e do catálogo de tarefas, gravando nesta pasta (a do app); sem ela, a base é só a do --banco",
      ),
      Flag.optional,
    ),
    feedAtualizacao: Flag.String("feed-atualizacao").pipe(
      Flag.withDescription("feed no lugar do da política, com {canal} (ou SIMPLIFICA_ATUALIZACAO_FEED)"),
      Flag.withFallbackConfig(Config.String("SIMPLIFICA_ATUALIZACAO_FEED")),
      Flag.optional,
    ),
    chaveAtualizacao: Flag.String("chave-atualizacao").pipe(
      Flag.withDescription(
        "chave pública minisign no lugar das da política, a linha base64; várias, com vírgula (ou SIMPLIFICA_ATUALIZACAO_CHAVE)",
      ),
      Flag.withFallbackConfig(Config.String("SIMPLIFICA_ATUALIZACAO_CHAVE")),
      Flag.optional,
    ),
    versaoApp: Flag.String("versao-app").pipe(
      Flag.withDescription("versão do app, comparada ao app_minimo do manifesto da atualização e de cada tarefa"),
      Flag.withDefault(VERSAO),
    ),
    pastaLogs: Flag.String("pasta-logs").pipe(
      Flag.withDescription(
        "pasta de logs do app: grava nela traces.jsonl e logs-otlp.jsonl (OTLP/JSON); sem ela, nada vai a arquivo",
      ),
      Flag.optional,
    ),
    traces: Flag.Literals("traces", Observabilidade.MODOS).pipe(
      Flag.withDescription(
        "o que vai para traces.jsonl: completo (tudo), caixa-preta (só os traces com erro ou lentos) ou desligado",
      ),
      Flag.withDefault("completo"),
    ),
  },
  (opcoes) =>
    Effect.gen(function* () {
      const path = yield* Path.Path;
      const ambiente = yield* HostProcess.Environment;
      const viaAmbiente = (ambiente[VARIAVEL_TOKEN] ?? "") !== "";
      const cordao = viaAmbiente ? undefined : yield* Partida.abrirCordao(process.stdin);
      const partida = yield* Partida.lerPartida(ambiente, cordao ?? semCordao);
      // O token não passa aos processos dos providers, que herdam o ambiente.
      delete ambiente[VARIAVEL_TOKEN];

      // Como o servidor do T3 (`os-jank.ts`): um app aberto pelo Finder herda um PATH mínimo.
      yield* fixPath();
      const pastaEstado = yield* expandHomePath(
        Option.getOrUndefined(opcoes.pastaEstado) ?? (yield* pastaEstadoPadrao),
      );
      const bancoDado = path.resolve(yield* expandHomePath(opcoes.banco));
      const pastaTarefasDada = Option.getOrUndefined(opcoes.pastaTarefas);
      const pastaTarefas =
        pastaTarefasDada === undefined
          ? yield* pastaTarefasPadrao
          : path.resolve(yield* expandHomePath(pastaTarefasDada));
      const pastaAtualizacao = Option.getOrUndefined(opcoes.pastaAtualizacao);
      const atualizacao =
        pastaAtualizacao === undefined
          ? undefined
          : yield* montarAtualizacao({
              pasta: path.resolve(yield* expandHomePath(pastaAtualizacao)),
              bancoEmpacotado: bancoDado,
              pastaTarefas,
              // O padrão do desenvolvimento é o `catalogo/tarefas` do checkout; a pasta dada só é do checkout
              // quando quem sobe o servidor diz (o desktop em desenvolvimento).
              tarefasDoCheckout:
                opcoes.tarefasDoCheckout || (pastaTarefasDada === undefined && pastaTarefas !== undefined),
              feed: Option.getOrUndefined(opcoes.feedAtualizacao),
              chaves: Option.getOrUndefined(opcoes.chaveAtualizacao),
              versaoApp: opcoes.versaoApp,
            });
      if (atualizacao !== undefined) {
        for (const evento of atualizacao.abertura.eventos) {
          yield* (evento.startsWith("aviso:") ? Effect.logWarning : Effect.logInfo)(`atualização: ${evento}`);
        }
        if (atualizacao.desligada !== null) yield* Effect.logInfo(`atualização desligada: ${atualizacao.desligada}`);
      }
      const banco = atualizacao?.abertura.banco ?? bancoDado;
      const pastaSkillsDada = Option.getOrUndefined(opcoes.pastaSkills);
      const pastaSkills =
        pastaSkillsDada === undefined ? yield* pastaSkillsPadrao : path.resolve(yield* expandHomePath(pastaSkillsDada));
      const pastaTrabalhos = path.resolve(
        yield* expandHomePath(Option.getOrUndefined(opcoes.pastaTrabalhos) ?? (yield* pastaTrabalhosPadrao)),
      );
      const pastaLogsDada = Option.getOrUndefined(opcoes.pastaLogs);
      const pastaLogs = pastaLogsDada === undefined ? undefined : path.resolve(yield* expandHomePath(pastaLogsDada));
      const drivers = Drivers.layerNode({
        ambiente,
        pastaEstado,
        // A ponte do Antigravity é este mesmo executável, como o `acp-mcp-bridge` do T3: no app
        // empacotado, o Electron (como Node) e o bundle do servidor.
        ponteMcp: yield* comandoPonte(),
        // Respeita a proxy do ambiente (a que o desktop resolve e passa ao servidor).
        http: layerHttp(),
      });
      const contexto = yield* Layer.build(
        Servidor.layer({
          banco,
          token: partida.token,
          ...(partida.tokenDesktop === undefined ? {} : { tokenDesktop: partida.tokenDesktop }),
          porta: opcoes.porta,
          origens: [...opcoes.origens, ...partida.origens],
          // A base da fábrica não grava canal (o canal é do manifesto): com a atualização ligada, o
          // carimbo das respostas usa o canal escolhido em "Atualizações".
          canal:
            atualizacao === undefined || opcoes.canal !== "dev"
              ? opcoes.canal
              : ((yield* lerEstado(atualizacao.pasta)).canal ?? atualizacao.canalPadrao),
          bancoConversas: path.join(pastaEstado, Banco.ARQUIVO_BANCO),
          pastaTrabalhos,
          ...(pastaSkills === undefined ? {} : { pastaSkills }),
          ...(pastaTarefas === undefined ? {} : { pastaTarefas }),
          versaoApp: opcoes.versaoApp,
          ...(atualizacao === undefined ? {} : { atualizacao }),
          diagnostico: {
            ...(pastaLogs === undefined ? {} : { pastaLogs }),
            modoTraces: opcoes.traces,
          },
        }).pipe(
          Layer.provide(drivers),
          // no app, a vigência das consultas sem data é a do dia
          Layer.provide(FontesNormativas.layerVigenciaHoje),
        ),
      );
      const app = Context.get(contexto, Servidor.ServidorApp);
      const linha = yield* codificarLinha({
        servidor: "simplifica-if",
        pid: process.pid,
        porta: app.porta,
        rpc: app.urlRpc,
        mcp: app.urlMcp,
      });
      yield* Console.log(linha);
      yield* Effect.logInfo(`servidor pronto: RPC ${app.urlRpc}, MCP ${app.urlMcp}, estado em ${pastaEstado}`);

      if (cordao !== undefined) {
        yield* Effect.raceFirst(
          cordao.fim.pipe(Effect.andThen(Effect.logInfo("o stdin do processo pai fechou; encerrando"))),
          awaitLauncherLoss(),
        );
      } else {
        return yield* Effect.never;
      }
    }).pipe(
      Effect.scoped,
      // A falha fatal vai ao log aqui, ainda com a observabilidade montada: chega ao `logs-otlp.jsonl`
      // e ao stderr; o `executar` não a registra de novo.
      Effect.tapCause((causa) =>
        Cause.hasInterruptsOnly(causa)
          ? Effect.void
          : Effect.logError(causa).pipe(Effect.andThen(Effect.sync(() => falhasRegistradas.add(causa)))),
      ),
      Effect.provide(layerObservabilidade(opcoes)),
    ),
).pipe(
  Command.withDescription(`servidor local do Simplifica IF; \`${SUBCOMANDO_PONTE}\` roda a ponte MCP stdio → HTTP`),
);

/**
 * As opções da atualização: a troca pendente atendida agora (antes de abrir a base), o feed e as chaves da
 * política ou dos argumentos, e o motivo quando falta um deles.
 */
const montarAtualizacao = Effect.fn("cli.montarAtualizacao")(function* (entrada: {
  readonly pasta: string;
  readonly bancoEmpacotado: string;
  /** A pasta de tarefas do app: o `origem.json` do build diz de que commit saiu o catálogo dela. */
  readonly pastaTarefas: string | undefined;
  /** A pasta de tarefas é a do checkout: o catálogo dela vence sempre o baixado (`OrigemCatalogo`). */
  readonly tarefasDoCheckout: boolean;
  readonly feed: string | undefined;
  /** As chaves públicas aceitas no lugar das da política, separadas por vírgula. */
  readonly chaves: string | undefined;
  readonly versaoApp: string;
}) {
  const politica = POLITICA_FABRICA.atualizacao;
  const abertura = yield* prepararAbertura({
    pasta: entrada.pasta,
    bancoEmpacotado: entrada.bancoEmpacotado,
    catalogoEmpacotado: yield* lerOrigemCatalogo(entrada.pastaTarefas, { checkout: entrada.tarefasDoCheckout }),
  });
  const { desligada, feed, chaves } = opcoesDaPolitica({
    feed: entrada.feed ?? politica.feed,
    chaves: entrada.chaves?.split(",") ?? politica.chavesPublicas,
  });
  return {
    desligada,
    feed,
    chaves,
    canalPadrao: politica.canal,
    pasta: entrada.pasta,
    bancoEmpacotado: entrada.bancoEmpacotado,
    versaoApp: entrada.versaoApp,
    abertura,
  } satisfies Servidor.OpcoesAtualizacao;
});

/**
 * Os spans e os logs para a pasta de logs. Envolve o servidor inteiro: no fim, depois do escopo do
 * servidor, descarrega o que falta.
 */
const layerObservabilidade = (opcoes: {
  readonly pastaLogs: Option.Option<string>;
  readonly traces: Observabilidade.Modo;
  readonly versaoApp: string;
}) =>
  Layer.unwrap(
    Effect.gen(function* () {
      const path = yield* Path.Path;
      const pastaLogs = Option.getOrUndefined(opcoes.pastaLogs);
      return Observabilidade.layer({
        pastaLogs: pastaLogs === undefined ? undefined : path.resolve(yield* expandHomePath(pastaLogs)),
        modo: opcoes.traces,
        versao: opcoes.versaoApp,
      });
    }),
  );

/** As falhas do servidor já registradas dentro da observabilidade, que o `executar` não repete. */
const falhasRegistradas = new WeakSet<Cause.Cause<unknown>>();

/** Sem cordão (token pelo ambiente): não há envelope a ler nem fim a esperar. */
const semCordao: Partida.Cordao = { primeiraLinha: Effect.succeedNone, fim: Effect.never };

/**
 * Roda a CLI. Os erros vão para o stderr, como os logs: o stdout é só da `LinhaPartida`. Termina o
 * processo quando o programa termina, mesmo com algum handle aberto.
 */
export function executar(): void {
  Command.run(servidor, { version: VERSAO }).pipe(
    // O que falhou fora do servidor (os argumentos, a montagem da observabilidade) vai só ao stderr.
    Effect.tapCause((causa) =>
      Cause.hasInterruptsOnly(causa) || falhasRegistradas.has(causa) ? Effect.void : Effect.logError(causa),
    ),
    Effect.provide(Layer.mergeAll(NodeServices.layer, Observabilidade.layerLoggerStderr)),
    NodeRuntime.runMain({
      disableErrorReporting: true,
      teardown: (saida, aoSair) =>
        Runtime.defaultTeardown(saida, (codigo) => {
          aoSair(codigo);
          process.exit(codigo);
        }),
    }),
  );
}
