// @effect-diagnostics nodeBuiltinImport:off -- teste do processo principal, sem runtime Effect
/**
 * O adaptador, com o Electron, o `electron-updater` e a abertura de processos de mentira: o que
 * ele faz quando o instalador não abre só aparece ali, e não há como provocar isso no instalador de verdade.
 */
import * as NodeCrypto from "node:crypto";
import * as NodeEvents from "node:events";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import { afterAll, afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import {
  criarAtualizadorEletron,
  ESPERA_JANELA_INSTALADOR_MS,
  ESPERA_SEM_RESPOSTA_MS,
} from "../src/atualizadorEletron.ts";

const falsos = vi.hoisted(() => ({
  quit: vi.fn(),
  spawn: vi.fn(),
  downloadUpdate: vi.fn(),
  createRequest: vi.fn(),
  checkForUpdates: vi.fn(),
  entregar: vi.fn(),
  squirrel: undefined as unknown,
  updater: undefined as unknown,
}));

vi.mock("electron", async () => {
  const { EventEmitter } = await import("node:events");
  falsos.squirrel = Object.assign(new EventEmitter(), { checkForUpdates: falsos.entregar });
  return { app: { quit: falsos.quit }, autoUpdater: falsos.squirrel };
});
vi.mock("node:child_process", () => ({ spawn: falsos.spawn }));
vi.mock("electron-updater", async () => {
  const { EventEmitter } = await import("node:events");
  falsos.updater = Object.assign(new EventEmitter(), {
    setFeedURL: () => {},
    checkForUpdates: falsos.checkForUpdates,
    downloadUpdate: falsos.downloadUpdate,
    httpExecutor: {},
  });
  return { autoUpdater: falsos.updater };
});

const pasta = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "simplifica-atualizador-"));
/** Um arquivo que existe, no lugar do instalador. */
const INSTALADOR = NodePath.join(pasta, "instalador.exe");
NodeFS.writeFileSync(INSTALADOR, "instalador");
afterAll(() => NodeFS.rmSync(pasta, { recursive: true, force: true }));
const plataforma = Object.getOwnPropertyDescriptor(process, "platform")!;

beforeEach(() => {
  vi.useFakeTimers();
  vi.resetAllMocks();
  falsos.downloadUpdate.mockResolvedValue([INSTALADOR]);
  (falsos.updater as { httpExecutor: unknown }).httpExecutor = { createRequest: falsos.createRequest };
  Object.defineProperty(process, "platform", { value: "win32" });
});
afterEach(() => {
  vi.useRealTimers();
  Object.defineProperty(process, "platform", plataforma);
});

const criar = () => criarAtualizadorEletron({ feed: () => "https://exemplo.org/", chaves: [], registrar: () => {} });

/** Baixa e manda instalar; devolve o processo do instalador, que ainda não abriu nem falhou. */
async function instalar() {
  const processo = Object.assign(new NodeEvents.EventEmitter(), { unref: vi.fn() });
  falsos.spawn.mockReturnValue(processo);
  const aoFalhar = vi.fn();
  const atualizador = criar();
  await atualizador.baixar(() => {});
  atualizador.instalar(aoFalhar);
  return { processo, aoFalhar };
}

test("o app só fecha depois de o instalador abrir e mostrar a janela dele", async () => {
  const { processo, aoFalhar } = await instalar();
  expect(falsos.spawn.mock.calls[0]!.slice(0, 2)).toEqual([INSTALADOR, ["--updated", "--force-run"]]);
  expect(falsos.quit).not.toHaveBeenCalled();
  processo.emit("spawn");
  vi.advanceTimersByTime(ESPERA_JANELA_INSTALADOR_MS - 1);
  expect(falsos.quit).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1);
  expect(falsos.quit).toHaveBeenCalledOnce();
  expect(aoFalhar).not.toHaveBeenCalled();
});

test("o instalador que fecha logo depois de abrir não fecha o app", async () => {
  const { processo, aoFalhar } = await instalar();
  processo.emit("spawn");
  processo.emit("exit", 2);
  vi.runAllTimers();
  expect(aoFalhar).toHaveBeenCalledOnce();
  expect(falsos.quit).not.toHaveBeenCalled();
});

test("o instalador que não abre não fecha o app, seja qual for o erro", async () => {
  for (const codigo of ["EPERM", "EACCES", "UNKNOWN", "ENOENT"]) {
    const { processo, aoFalhar } = await instalar();
    processo.emit("error", new Error(`spawn ${codigo}`));
    vi.runAllTimers();
    expect(aoFalhar, codigo).toHaveBeenCalledOnce();
    expect(falsos.quit, codigo).not.toHaveBeenCalled();
  }
});

test("a versão baixada só vale enquanto o arquivo está no disco", async () => {
  const atualizador = criar();
  expect(atualizador.baixada()).toBe(false);
  await atualizador.baixar(() => {});
  expect(atualizador.baixada()).toBe(true);
  falsos.downloadUpdate.mockResolvedValue([`${INSTALADOR}.sumiu`]);
  await atualizador.baixar(() => {});
  expect(atualizador.baixada()).toBe(false);
});

test("no macOS, a versão conferida não se entrega duas vezes; baixada de novo, sim", async () => {
  Object.defineProperty(process, "platform", { value: "darwin" });
  falsos.checkForUpdates.mockResolvedValue({
    isUpdateAvailable: true,
    updateInfo: {
      version: "0.2.1",
      files: [{ sha512: NodeCrypto.hash("sha512", "instalador", "base64") }],
    },
  });
  falsos.entregar.mockImplementation(() => (falsos.squirrel as NodeEvents.EventEmitter).emit("update-downloaded"));
  const atualizador = criar();
  await atualizador.procurar("beta");
  await atualizador.baixar(() => {});
  await atualizador.preparar();
  await atualizador.preparar();
  expect(falsos.entregar).toHaveBeenCalledOnce();
  // A instalação falhou, e a procura seguinte baixou a mesma versão.
  await atualizador.baixar(() => {});
  await atualizador.preparar();
  expect(falsos.entregar).toHaveBeenCalledTimes(2);
});

test("o pedido sem resposta, ou que para no meio, falha no prazo; o que terminou não", () => {
  const { httpExecutor } = falsos.updater as {
    httpExecutor: { createRequest: (opcoes: unknown, aoResponder: () => void) => NodeEvents.EventEmitter };
  };
  criar();
  /** Um pedido como o do `net`: o `abort` avisa, mas não é erro. */
  const pedir = () => {
    const pedido = Object.assign(new NodeEvents.EventEmitter(), { abort: () => void pedido.emit("abort") });
    falsos.createRequest.mockReturnValueOnce(pedido);
    const falhou = vi.fn();
    httpExecutor.createRequest({}, () => {}).on("error", falhou);
    const responder = falsos.createRequest.mock.lastCall![1] as (resposta: NodeEvents.EventEmitter) => void;
    return { pedido, falhou, responder };
  };

  const mudo = pedir();
  vi.advanceTimersByTime(ESPERA_SEM_RESPOSTA_MS);
  expect(mudo.falhou).toHaveBeenCalledOnce();

  const [parado, completo, redirecionado] = [pedir(), pedir(), pedir()];
  const [respostaParada, respostaCompleta] = [new NodeEvents.EventEmitter(), new NodeEvents.EventEmitter()];
  parado.responder(respostaParada);
  completo.responder(respostaCompleta);
  redirecionado.pedido.abort();
  vi.advanceTimersByTime(ESPERA_SEM_RESPOSTA_MS - 1);
  respostaParada.emit("data");
  respostaCompleta.emit("end");
  vi.advanceTimersByTime(ESPERA_SEM_RESPOSTA_MS - 1);
  expect(parado.falhou).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1);
  expect(parado.falhou).toHaveBeenCalledOnce();
  vi.runAllTimers();
  expect(completo.falhou).not.toHaveBeenCalled();
  expect(redirecionado.falhou).not.toHaveBeenCalled();
});
