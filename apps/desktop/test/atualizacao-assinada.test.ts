// @effect-diagnostics nodeBuiltinImport:off -- teste do processo principal, sem runtime Effect
/**
 * O adaptador sobre o `electron-updater` de verdade (o `NsisUpdater`, do Windows, que roda fora do Electron
 * com um `AppAdapter` e o `http` do Node), contra um canal servido nesta máquina e assinado com uma chave
 * descartável, pelas mesmas funções da fábrica. O que ele prova é o que o app pede à rede, oferece e deixa no
 * disco, e não só a função que confere.
 */
import * as NodeCrypto from "node:crypto";
import * as NodeEvents from "node:events";
import * as NodeFS from "node:fs";
import * as NodeHttp from "node:http";
import type * as NodeNet from "node:net";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeZlib from "node:zlib";
import { assinarAnuncio } from "@simplifica-if/atualizacao/anuncio-app";
import { reescreverLatestYml } from "@simplifica-if/atualizacao/hospedagem";
import { type ChaveSecreta, escreverChavePublica, gerarChaves } from "@simplifica-if/atualizacao/minisign";
import type { AppUpdater } from "electron-updater";
import { ElectronHttpExecutor } from "electron-updater/out/electronHttpExecutor.js";
import { NsisUpdater } from "electron-updater/out/NsisUpdater.js";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { criarAtualizadorEletron } from "../src/atualizadorEletron.ts";

const atual = vi.hoisted(() => ({ updater: undefined as unknown }));
vi.mock("electron", () => ({ app: { quit: () => {} }, autoUpdater: new NodeEvents.EventEmitter() }));
vi.mock("electron-updater", () => ({
  get autoUpdater() {
    return atual.updater;
  },
}));

/** Os pedidos pelo `http` do Node, no lugar do `net` do Electron. */
class ExecutorNode extends ElectronHttpExecutor {
  override createRequest(opcoes: unknown, aoResponder: (resposta: unknown) => void) {
    return NodeHttp.request(opcoes as NodeHttp.RequestOptions, aoResponder) as never;
  }
}

const plataforma = Object.getOwnPropertyDescriptor(process, "platform")!;
const comoSistema = (nome: NodeJS.Platform) => Object.defineProperty(process, "platform", { value: nome });

const INSTALADA = "0.2.0";
const NOVA = "0.2.1";
const exe = (versao: string) => `Simplifica-IF-${versao}-x64-instalador.exe`;
/** O instalador em blocos de 1 000 bytes: da `INSTALADA` para a `NOVA`, mudam dois, separados. */
const blocos = (versao: string) =>
  [versao, "igual", `${versao}!`, "igual também"].map((texto) => Buffer.alloc(1000, texto));
const instalador = (versao: string) => Buffer.concat(blocos(versao));
const blockmap = (versao: string) =>
  NodeZlib.gzipSync(
    JSON.stringify({
      version: "2",
      files: [
        {
          name: "file",
          offset: 0,
          checksums: blocos(versao).map((bloco) => NodeCrypto.hash("sha256", bloco)),
          sizes: blocos(versao).map((bloco) => bloco.length),
        },
      ],
    }),
  );

const chave = gerarChaves();
let raiz: string;
let servidor: NodeHttp.Server;
/** Os pedidos que chegaram: o caminho e, se houver, o intervalo. */
let pedidos: Array<string>;

const servido = (...partes: ReadonlyArray<string>) => NodePath.join(raiz, "servido", ...partes);
const servir = (caminho: string, dados: string | Buffer) => {
  NodeFS.mkdirSync(NodePath.dirname(servido(caminho)), { recursive: true });
  NodeFS.writeFileSync(servido(caminho), dados);
};

/** Como o GitHub Releases: aceita um intervalo por pedido e recusa vários. */
const responder: NodeHttp.RequestListener = (pedido, resposta) => {
  const caminho = new URL(pedido.url!, "http://x").pathname.slice(1);
  const intervalo = pedido.headers.range;
  pedidos.push(intervalo === undefined ? caminho : `${caminho} ${intervalo}`);
  if (!NodeFS.existsSync(servido(caminho))) return void resposta.writeHead(404).end();
  const dados = NodeFS.readFileSync(servido(caminho));
  if (intervalo === undefined) return void resposta.writeHead(200, { "content-length": dados.length }).end(dados);
  const partes = /^bytes=(\d+)-(\d+)$/.exec(intervalo);
  if (partes === null) return void resposta.writeHead(501).end();
  resposta.writeHead(206).end(dados.subarray(Number(partes[1]), Number(partes[2]) + 1));
};

/** O anúncio de uma versão, assinado como a fábrica assina. */
function anunciar(
  opcoes: {
    readonly versao?: string;
    readonly canal?: string;
    readonly arquivo?: string;
    readonly chave?: ChaveSecreta;
  } = {},
) {
  const { versao = NOVA, canal = "beta", arquivo = "latest.yml" } = opcoes;
  const nome = exe(versao);
  const sha512 = NodeCrypto.hash("sha512", instalador(versao), "base64");
  const original = `version: ${versao}\nfiles:\n  - url: ${nome}\n    sha512: ${sha512}\n    size: 4000\npath: ${nome}\nsha512: ${sha512}\n`;
  const texto = reescreverLatestYml(original, { versao, canal, arquivo, instaladores: [nome] });
  return { texto, assinatura: assinarAnuncio(texto, versao, { canal, arquivo }, opcoes.chave ?? chave) };
}

const publicar = ({ texto, assinatura }: ReturnType<typeof anunciar>, arquivo = "latest.yml") => {
  servir(`canal-beta/${arquivo}`, texto);
  servir(`canal-beta/${arquivo}.minisig`, assinatura);
};

const endereco = () => `http://127.0.0.1:${(servidor.address() as NodeNet.AddressInfo).port}`;

function updaterNovo(): AppUpdater {
  const configuracao = NodePath.join(raiz, "app-update.yml");
  NodeFS.writeFileSync(configuracao, "provider: generic\nurl: http://x/\nupdaterCacheDirName: simplifica\n");
  const updater = new NsisUpdater(null, {
    version: INSTALADA,
    name: "Simplifica IF",
    isPackaged: true,
    appUpdateConfigPath: configuracao,
    userDataPath: NodePath.join(raiz, "app"),
    baseCachePath: NodePath.join(raiz, "cache"),
    whenReady: () => Promise.resolve(),
    relaunch: () => {},
    quit: () => {},
    onQuit: () => {},
  });
  (updater as unknown as { httpExecutor: unknown }).httpExecutor = new ExecutorNode();
  return updater;
}

function criar(chaves: ReadonlyArray<string> = [escreverChavePublica(chave)]) {
  atual.updater = updaterNovo();
  const registros: Array<string> = [];
  const atualizador = criarAtualizadorEletron({
    feed: (canal) => `${endereco()}/canal-${canal}/`,
    chaves,
    registrar: (mensagem) => registros.push(mensagem),
  });
  return { atualizador, registros };
}

/** O instalador da `NOVA` no disco, onde o `electron-updater` o deixa. */
const baixado = () => NodePath.join(raiz, "cache", "simplifica", "pending", exe(NOVA));

beforeEach(async () => {
  comoSistema("win32");
  raiz = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "simplifica-assinada-"));
  pedidos = [];
  servidor = NodeHttp.createServer(responder);
  await new Promise<void>((pronto) => servidor.listen(0, "127.0.0.1", pronto));
  for (const versao of [INSTALADA, NOVA]) {
    servir(`app-v${versao}/${exe(versao)}`, instalador(versao));
    servir(`app-v${versao}/${exe(versao)}.blockmap`, blockmap(versao));
  }
});
afterEach(async () => {
  Object.defineProperty(process, "platform", plataforma);
  servidor.closeAllConnections();
  await new Promise((fim) => servidor.close(fim));
  NodeFS.rmSync(raiz, { recursive: true, force: true });
});

test("com o anúncio assinado, oferece a versão e baixa o instalador que ele diz", async () => {
  publicar(anunciar());
  const { atualizador } = criar();
  expect(await atualizador.procurar("beta")).toBe(NOVA);
  expect(pedidos).toEqual(["canal-beta/latest.yml", "canal-beta/latest.yml.minisig"]);
  await atualizador.baixar(() => {});
  expect(atualizador.baixada()).toBe(true);
  expect(NodeFS.readFileSync(baixado())).toEqual(instalador(NOVA));
  await atualizador.preparar();
});

test("basta a assinatura de uma das chaves aceitas (a reserva)", async () => {
  const reserva = gerarChaves();
  publicar(anunciar({ chave: reserva }));
  const { atualizador } = criar([chave, reserva].map(escreverChavePublica));
  expect(await atualizador.procurar("beta")).toBe(NOVA);
});

const bom = anunciar();
test.each<[string, () => void, string]>([
  [
    "adulterado (o sha512 de outro instalador)",
    () => {
      const falso = NodeCrypto.hash("sha512", "um app qualquer", "base64");
      publicar({ ...bom, texto: bom.texto.replaceAll(/sha512: .+/g, `sha512: ${falso}`) });
    },
    "assinatura inválida",
  ],
  ["sem assinatura", () => servir("canal-beta/latest.yml", bom.texto), "sem assinatura"],
  ["com a assinatura vazia", () => publicar({ ...bom, assinatura: "" }), "formato desconhecido"],
  ["de outra chave", () => publicar(anunciar({ chave: gerarChaves() })), "outra chave"],
  ["de outro canal", () => publicar(anunciar({ canal: "estavel" })), "é do canal estavel, e o pedido foi beta"],
  [
    "do outro sistema",
    () => publicar(anunciar({ arquivo: "latest-mac.yml" })),
    "o texto assinado é o do latest-mac.yml",
  ],
])("um anúncio %s não oferece a versão nem baixa nada", async (_caso, servirAnuncio, motivo) => {
  servirAnuncio();
  const { atualizador, registros } = criar();
  await expect(atualizador.procurar("beta")).rejects.toThrow(motivo);
  await expect(atualizador.baixar(() => {})).rejects.toThrow();
  expect(atualizador.baixada()).toBe(false);
  expect(pedidos.filter((pedido) => !pedido.startsWith("canal-beta/"))).toEqual([]);
  expect(registros.join("\n")).toContain(motivo);
});

test("um anúncio antigo e bem assinado, servido de novo, não volta a versão", async () => {
  publicar(anunciar({ versao: "0.1.9" }));
  const { atualizador } = criar();
  expect(await atualizador.procurar("beta")).toBeUndefined();
});

test("o instalador trocado no release, com o anúncio intacto, não fica no disco", async () => {
  publicar(anunciar());
  servir(`app-v${NOVA}/${exe(NOVA)}`, Buffer.alloc(4000, "falso"));
  const { atualizador } = criar();
  await atualizador.procurar("beta");
  await expect(atualizador.baixar(() => {})).rejects.toThrow("sha512 checksum mismatch");
  expect(atualizador.baixada()).toBe(false);
  expect(NodeFS.existsSync(baixado())).toBe(false);
});

test("o instalador trocado no disco depois de baixado não se instala, e a procura seguinte o baixa de novo", async () => {
  publicar(anunciar());
  const { atualizador } = criar();
  await atualizador.procurar("beta");
  await atualizador.baixar(() => {});
  NodeFS.writeFileSync(baixado(), Buffer.alloc(4000, "falso"));
  await expect(atualizador.preparar()).rejects.toThrow("não é o que a fábrica assinou");
  expect(atualizador.baixada()).toBe(false);

  await atualizador.procurar("beta");
  await atualizador.baixar(() => {});
  await atualizador.preparar();
  expect(NodeFS.readFileSync(baixado())).toEqual(instalador(NOVA));
});

test("o download parcial pede um intervalo por vez e só o que mudou", async () => {
  publicar(anunciar());
  const cache = NodePath.join(raiz, "cache", "simplifica");
  NodeFS.mkdirSync(cache, { recursive: true });
  NodeFS.writeFileSync(NodePath.join(cache, "installer.exe"), instalador(INSTALADA));
  const { atualizador } = criar();
  await atualizador.procurar("beta");
  pedidos = [];
  await atualizador.baixar(() => {});
  expect(pedidos.toSorted()).toEqual([
    `app-v${INSTALADA}/${exe(INSTALADA)}.blockmap`,
    `app-v${NOVA}/${exe(NOVA)} bytes=0-999`,
    `app-v${NOVA}/${exe(NOVA)} bytes=2000-2999`,
    `app-v${NOVA}/${exe(NOVA)}.blockmap`,
  ]);
  expect(NodeFS.readFileSync(baixado())).toEqual(instalador(NOVA));
});

test("cada sistema lê o anúncio dele: no macOS, o latest-mac.yml", async () => {
  comoSistema("darwin");
  publicar(anunciar({ arquivo: "latest-mac.yml" }), "latest-mac.yml");
  const { atualizador } = criar();
  expect(await atualizador.procurar("beta")).toBe(NOVA);
  expect(pedidos).toEqual(["canal-beta/latest-mac.yml", "canal-beta/latest-mac.yml.minisig"]);
});

test("um app de antes da assinatura (o provider generic, até a 0.2.0) lê o mesmo anúncio", async () => {
  publicar(anunciar());
  const updater = updaterNovo();
  updater.autoDownload = false;
  updater.setFeedURL({ provider: "generic", url: `${endereco()}/canal-beta/`, channel: "latest" });
  const resultado = await updater.checkForUpdates();
  expect(resultado).toMatchObject({ isUpdateAvailable: true, updateInfo: { version: NOVA } });
});
