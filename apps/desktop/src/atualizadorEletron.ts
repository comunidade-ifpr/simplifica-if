// @effect-diagnostics nodeBuiltinImport:off globalTimers:off -- processo principal do Electron, sem runtime Effect (ver README)
/**
 * O `electron-updater` por trás de `atualizacaoApp.ts`. O feed são links diretos, nunca a API do GitHub
 * (`packages/atualizacao/src/hospedagem.ts`), posto a cada procura, porque o canal muda na tela.
 *
 * Nos dois sistemas, a versão só se oferece com o anúncio assinado pela fábrica (`provedorAssinado.ts`), e o
 * arquivo tem de ter o sha512 que está nele: ao baixar e de novo ao instalar. No macOS, o Squirrel exige
 * ainda a mesma assinatura do app instalado; no Windows, sem `publisherName` no `app-update.yml` (o app ainda
 * não tem certificado), não há outra conferência.
 */
import * as NodeChildProcess from "node:child_process";
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeStreamPromises from "node:stream/promises";
import { app, autoUpdater as squirrel, type ClientRequest, type IncomingMessage } from "electron";
import { autoUpdater, type UpdateInfo } from "electron-updater";
import { lerChavePublica } from "@simplifica-if/atualizacao/minisign";
import type { Atualizador, CanalApp } from "./atualizacaoApp.ts";
import { feedAssinado } from "./provedorAssinado.ts";

/** O Squirrel do macOS copia, extrai e confere o app inteiro. */
const ESPERA_SQUIRREL_MS = 3 * 60_000;
/** Um pedido à rede que passa este tempo sem receber nada falha: a próxima procura tenta de novo. */
export const ESPERA_SEM_RESPOSTA_MS = 2 * 60_000;
/**
 * O instalador do Windows mostra a janela dele cerca de 1 s depois de iniciado, e só então espera o app
 * fechar (mais de 1 s, antes de forçar). Até lá o app fica à vista: a janela nasce por cima dele, com o foco.
 */
export const ESPERA_JANELA_INSTALADOR_MS = 1_500;

/** O Squirrel do macOS recebe o zip já baixado, confere a assinatura e o deixa pronto para trocar. */
function entregarAoSquirrel(): Promise<void> {
  return new Promise((resolver, rejeitar) => {
    const terminar = (acao: () => void) => {
      clearTimeout(prazo);
      squirrel.removeListener("update-downloaded", pronto);
      squirrel.removeListener("error", falhou);
      acao();
    };
    const pronto = () => terminar(resolver);
    const falhou = (erro: Error) => terminar(() => rejeitar(erro));
    const prazo = setTimeout(
      () => falhou(new Error("o macOS não terminou de conferir a atualização")),
      ESPERA_SQUIRREL_MS,
    );
    squirrel.on("update-downloaded", pronto);
    squirrel.on("error", falhou);
    squirrel.checkForUpdates();
  });
}

/**
 * Abre o instalador do Windows e só então fecha o app. O `quitAndInstall` agenda o fechamento antes de saber
 * se o instalador abriu, e em parte das falhas (arquivo que sumiu, bloqueio de um antivírus) nem avisa: o app
 * sumiria sem instalar nada. A janela "Instalando, por favor aguarde…" fica à vista (sem `/S`): a troca leva
 * perto de um minuto com o app fechado, e em silêncio uma falha no meio não apareceria.
 */
function instalarNoWindows(instalador: string, aoFalhar: (erro: unknown) => void): void {
  const processo = NodeChildProcess.spawn(instalador, ["--updated", "--force-run"], {
    // Fora da pasta do app, que o instalador troca.
    cwd: NodePath.dirname(instalador),
    detached: true,
    stdio: "ignore",
  });
  let saida: ReturnType<typeof setTimeout> | undefined;
  processo.once("error", aoFalhar);
  // Fechou com o app ainda aberto: não instalou nada.
  processo.once("exit", (codigo) => {
    clearTimeout(saida);
    aoFalhar(new Error(`o instalador fechou antes de começar (código ${codigo})`));
  });
  processo.once("spawn", () => {
    processo.unref();
    saida = setTimeout(() => app.quit(), ESPERA_JANELA_INSTALADOR_MS);
  });
}

/**
 * Confere o arquivo que vai ser instalado, e não só os bytes que chegaram da rede: entre o download e o
 * clique em "Reiniciar para atualizar" podem passar dias, e no Windows ninguém mais o confere.
 */
async function conferirNoDisco(arquivo: string, { files }: UpdateInfo): Promise<void> {
  const resumo = NodeCrypto.createHash("sha512");
  await NodeStreamPromises.pipeline(NodeFS.createReadStream(arquivo), resumo);
  const sha512 = resumo.digest("base64");
  if (!files.some((anunciado) => anunciado.sha512 === sha512))
    throw new Error("o arquivo baixado não é o que a fábrica assinou");
}

/** O `httpExecutor` do `electron-updater`: todo pedido dele nasce aqui. */
interface CriadorDePedidos {
  createRequest(opcoes: unknown, aoResponder: (resposta: IncomingMessage) => void): ClientRequest;
}

/**
 * Dá prazo a cada pedido. O do `electron-updater` depende do evento `socket`, que o `net` do Electron não
 * tem, e o cancelamento dele não alcança um download parcial parado: a promessa ficaria pendente para
 * sempre. O `abort` também não a rejeita, nem `closeAllConnections` solta o pedido; o evento `error`, sim.
 */
function vigiarPedidos(executor: CriadorDePedidos): void {
  const criar = executor.createRequest.bind(executor);
  executor.createRequest = (opcoes, aoResponder) => {
    let prazo: ReturnType<typeof setTimeout> | undefined;
    const parar = () => clearTimeout(prazo);
    const vigiar = () => {
      parar();
      prazo = setTimeout(() => {
        pedido.abort();
        pedido.emit("error", new Error("a rede parou de responder"));
      }, ESPERA_SEM_RESPOSTA_MS);
    };
    const pedido = criar(opcoes, (resposta) => {
      vigiar();
      aoResponder(resposta);
      resposta.on("data", vigiar);
      resposta.on("end", parar);
      resposta.on("error", parar);
      resposta.on("aborted", parar);
    });
    // O redirecionamento aborta este pedido e cria outro.
    pedido.on("abort", parar);
    pedido.on("error", parar);
    vigiar();
    return pedido;
  };
}

export function criarAtualizadorEletron(opcoes: {
  /** A pasta de um canal, com `https`, ou `http` nesta máquina (`feedDoApp`). */
  readonly feed: (canal: CanalApp) => string;
  /** A linha base64 de cada chave pública aceita. Lidas na procura: uma ilegível é falha dela, não do app. */
  readonly chaves: ReadonlyArray<string>;
  readonly registrar: (mensagem: string) => void;
}): Atualizador {
  const { registrar } = opcoes;
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = false;
  autoUpdater.allowDowngrade = false;
  autoUpdater.logger = {
    info: (mensagem?: unknown) => registrar(`electron-updater: ${String(mensagem)}`),
    warn: (mensagem?: unknown) => registrar(`electron-updater: aviso: ${String(mensagem)}`),
    error: (mensagem?: unknown) => registrar(`electron-updater: erro: ${String(mensagem)}`),
  };
  // O `electron-updater` manda em cada pedido um identificador fixo da instalação (para liberar uma versão
  // aos poucos, o que não usamos): aqui todas mandam o mesmo, e ninguém distingue uma da outra.
  autoUpdater.requestHeaders = { "x-user-staging-id": "0" };
  vigiarPedidos((autoUpdater as unknown as { readonly httpExecutor: CriadorDePedidos }).httpExecutor);
  // Sem ouvinte, o evento `error` derrubaria o processo; quem trata a falha é quem fez o pedido.
  autoUpdater.on("error", () => undefined);
  /** O anúncio, já conferido, da versão que a última procura achou. */
  let achada: UpdateInfo | undefined;
  let arquivoBaixado: string | undefined;
  /** A versão que o Squirrel recebeu por último e a que ele terminou de conferir (macOS). */
  let versaoEntregue: string | undefined;
  let versaoPreparada: string | undefined;
  // Pode chegar depois do prazo de `entregarAoSquirrel`: a tentativa seguinte já a encontra pronta. O aviso
  // não diz a versão: atrasado além da entrega de outra, instala a anterior, e a procura seguinte acha a nova.
  if (process.platform === "darwin") squirrel.on("update-downloaded", () => (versaoPreparada = versaoEntregue));

  return {
    procurar: async (canal) => {
      const chaves = opcoes.chaves.map(lerChavePublica);
      autoUpdater.setFeedURL(feedAssinado({ url: opcoes.feed(canal), canal, chaves }));
      const resultado = await autoUpdater.checkForUpdates();
      achada = resultado?.isUpdateAvailable === true ? resultado.updateInfo : undefined;
      return achada?.version;
    },
    baixar: async (aoAvancar) => {
      // Baixada de novo depois de não instalar, a mesma versão precisa de outra entrega.
      versaoPreparada = undefined;
      const progresso = ({ percent }: { readonly percent: number }) => aoAvancar(percent);
      autoUpdater.on("download-progress", progresso);
      try {
        [arquivoBaixado] = await autoUpdater.downloadUpdate();
      } finally {
        autoUpdater.removeListener("download-progress", progresso);
      }
    },
    baixada: () =>
      (versaoPreparada !== undefined && versaoPreparada === achada?.version) ||
      (arquivoBaixado !== undefined && NodeFS.existsSync(arquivoBaixado)),
    preparar: async () => {
      if (achada === undefined || arquivoBaixado === undefined) throw new Error("nenhuma versão foi baixada");
      if (versaoPreparada === achada.version) return;
      try {
        await conferirNoDisco(arquivoBaixado, achada);
      } catch (erro) {
        // Com ele no disco, o `electron-updater` o devolveria como já baixado, sem conferir de novo.
        await NodeFS.promises.rm(arquivoBaixado, { force: true }).catch(() => undefined);
        throw erro;
      }
      if (process.platform !== "darwin") return;
      versaoEntregue = achada.version;
      await entregarAoSquirrel();
    },
    instalar: (aoFalhar) => {
      if (process.platform !== "darwin") {
        if (arquivoBaixado === undefined) throw new Error("nenhum instalador foi baixado");
        instalarNoWindows(arquivoBaixado, aoFalhar);
        return;
      }
      autoUpdater.once("error", aoFalhar);
      autoUpdater.quitAndInstall();
    },
  };
}
