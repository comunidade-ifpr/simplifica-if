/**
 * A fábrica sem rede nem chave real: a árvore sai do commit (um repositório git temporário), os
 * comandos `gh` são montados por função pura e só mostrados sem `--executar`, e o par minisign é gerado
 * numa pasta temporária.
 */
import * as NodeServices from "@effect/platform-node/NodeServices";
import { describe, expect, it } from "@effect/vitest";
import * as Console from "effect/Console";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import type { PlatformError } from "effect/PlatformError";
import * as Sink from "effect/Sink";
import * as Stream from "effect/Stream";
import * as ChildProcess from "effect/process/ChildProcess";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";
import * as Command from "effect/cli/Command";
import type { Manifesto } from "@simplifica-if/atualizacao/manifesto";
import { assinarAnuncio, conferirAnuncio } from "@simplifica-if/atualizacao/anuncio-app";
import { feedGitHub, lerAnuncio } from "@simplifica-if/atualizacao/hospedagem";
import {
  escreverChavePublica,
  gerarChaves,
  idHex,
  lerChavePublica,
  lerChaveSecreta,
} from "@simplifica-if/atualizacao/minisign";
import { ATUALIZACAO_FABRICA } from "@simplifica-if/motor/politica-atualizacao";
import { sha512 } from "@simplifica-if/atualizacao/pesado";
import { servirPasta } from "@simplifica-if/atualizacao/testes/apoio";
import { type Cenario, cenario } from "@simplifica-if/atualizacao/testes/cenario";
import * as Option from "effect/Option";
import { criarCheckoutMinimo } from "@simplifica-if/kb/testes/checkout-minimo";
import { RAIZ_PROJETO } from "./config.ts";
import * as Configuracao from "./configuracao.ts";
import {
  arvoreDoCommit,
  comandoFabrica,
  type ContextoFabrica,
  comandosPublicacao,
  comandosPublicacaoApp,
  instaladorPublicavel,
  compilarBase,
  conferirDescendencia,
  ENTRADA_COMPILAR,
  gerarChave,
  proximaVersao,
  skillsDoApp,
  manifestoPublicado,
  registrosAnteriores,
  type ReleaseNoGitHub,
  retomarRelease,
  skillsRetiradas,
  tarefasDoCatalogo,
  TemTerminal,
  textoComando,
} from "./fabrica_atualizacao.ts";
import * as Git from "./git.ts";

const SENHA = "senha de teste";
/**
 * O scrypt barato, para a chave dos testes que só precisam de uma: cada comando da fábrica a decifra de novo, e com o
 * custo do minisign (1 GiB) são segundos por comando. O teste do `gerar-chave` fica com o custo de verdade.
 */
const CUSTO_DE_TESTE = { opslimit: 32_768, memlimit: 8 * 1024 * 1024 };
const servicos = Layer.mergeAll(
  Layer.succeed(TemTerminal, false),
  NodeServices.layer,
  Configuracao.layerAmbiente({ HOME: "/home/falso", SIMPLIFICA_MINISIGN_SENHA: SENHA }),
);

const pastaTemporaria = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  return yield* fs.makeTempDirectoryScoped({ prefix: "simplifica-fabrica-" });
});

/** Um manifesto de tarefa de teste. */
const contribuidoresYaml =
  "- id: pessoa-de-teste\n  nome: Pessoa de Teste\n  tipo: pessoa\n  descricao: Servidor de Teste\n  github: pessoa-de-teste\n";

const tarefaYaml = (id: string, abre: string) =>
  `id: ${id}\ntitulo: Tarefa ${id}\nresumo: Resumo.\narea: ensino\nsituacao: estavel\nmantenedor: pessoa-de-teste\nabre: ${abre}\n`;

/** A fábrica em `raiz`, sem chave na política nem canal, salvo o que `outros` der. */
const rodarFabrica = (raiz: string, outros: Partial<ContextoFabrica> = {}) =>
  Command.runWith(
    comandoFabrica({
      raiz,
      node: process.execPath,
      chavesPublicas: [],
      feed: () => "http://127.0.0.1:1/{canal}/",
      ...outros,
    }),
    { version: "teste" },
  );

/** Console que guarda o que o programa escreve no stdout. */
const capturarSaida = (saida: string[]) => {
  const ignorar = () => {};
  return Effect.provideService(Console.Console, {
    ...globalThis.console,
    error: ignorar,
    warn: ignorar,
    log: (...partes: ReadonlyArray<unknown>) => saida.push(partes.join(" ")),
  });
};

/** Põe em `tmp/fabrica/beta-<versao>/` de `raiz`, como o `canal`, os arquivos de uma versão que `c` gerou. */
const porNaSaida = Effect.fnUntraced(function* (
  raiz: string,
  c: Cenario,
  { gerado }: ReturnType<Cenario["publicar"]>,
  versao: string,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const saida = path.join(raiz, "tmp", "fabrica", `beta-${versao}`);
  yield* fs.makeDirectory(saida, { recursive: true });
  for (const nome of gerado.arquivos) {
    yield* fs.copyFile(path.join(c.raiz, "servido", "beta", nome), path.join(saida, nome));
  }
  return saida;
});

const cenarioAberto = Effect.acquireRelease(Effect.promise(cenario), (c) => Effect.promise(() => c.fechar()));

/** Um `gh` de mentira: só o release da versão existe, com `assets`; guarda os comandos. */
const ghFalso = (assets: ReleaseNoGitHub["assets"], rodados: string[]) =>
  Layer.succeed(
    ChildProcessSpawner.ChildProcessSpawner,
    ChildProcessSpawner.make((comando) =>
      Effect.sync(() => {
        const args = ChildProcess.isStandardCommand(comando) ? comando.args : [];
        rodados.push(args.slice(0, 3).join(" "));
        const existe = args[1] !== "create";
        const resposta = args[1] === "view" ? JSON.stringify({ isDraft: false, assets }) : "";
        return ChildProcessSpawner.makeHandle({
          pid: ChildProcessSpawner.ProcessId(1),
          exitCode: Effect.succeed(ChildProcessSpawner.ExitCode(existe ? 0 : 1)),
          isRunning: Effect.succeed(false),
          kill: () => Effect.void,
          unref: Effect.succeed(Effect.void),
          stdin: Sink.drain,
          stdout: Stream.encodeText(Stream.make(resposta)),
          stderr: Stream.empty,
          all: Stream.empty,
          getInputFd: () => Sink.drain,
          getOutputFd: () => Stream.empty,
        });
      }),
    ),
  );

describe("comandos gh da publicação", () => {
  it("base: release da versão, release do canal (pode já existir) e o manifesto trocado nele", () => {
    const comandos = comandosPublicacao({
      canal: "beta",
      versao: "2026.11.20",
      repositorio: "dono/repo",
      pacotes: ["/f/base.sqlite.zst", "/f/skills.tar.zst"],
      manifesto: ["/f/beta.json", "/f/beta.json.minisig"],
    });
    expect(comandos.map((comando) => textoComando(comando.args))).toEqual([
      '$ gh release create base-2026.11.20 /f/base.sqlite.zst /f/skills.tar.zst --repo dono/repo --title "Base 2026.11.20" --notes "Base de conhecimento 2026.11.20." --latest=false',
      '$ gh release create canal-beta --repo dono/repo --prerelease --latest=false --title "Canal beta" --notes "Manifesto do canal. Não apague: o app procura aqui."',
      "$ gh release upload canal-beta /f/beta.json /f/beta.json.minisig --clobber --repo dono/repo",
    ]);
    expect(comandos.map((comando) => comando.podeJaExistir === true)).toEqual([false, true, false]);
  });

  it("promoção (sem pacotes): não recria o release da versão", () => {
    const comandos = comandosPublicacao({
      canal: "estavel",
      versao: "2026.11.20",
      repositorio: "dono/repo",
      pacotes: [],
      manifesto: ["/f/estavel.json", "/f/estavel.json.minisig"],
    });
    expect(comandos.map((comando) => comando.args.slice(0, 4).join(" "))).toEqual([
      "gh release create canal-estavel",
      "gh release upload canal-estavel",
    ]);
  });

  it("app: só publica os instaladores da versão, nunca os de teste", () => {
    const nomes = [
      "Simplifica-IF-0.2.0-arm64.dmg",
      "Simplifica-IF-0.2.0-x64-instalador.exe",
      "Simplifica-IF-0.2.0-x64-instalador.exe.blockmap",
      "Simplifica-IF-teste-0.2.0-arm64.dmg",
      "Simplifica-IF-0.1.0-arm64.dmg",
      "builder-debug.yml",
    ];
    expect(nomes.filter((nome) => instaladorPublicavel(nome, "0.2.0"))).toEqual(nomes.slice(0, 3));
  });

  it("app: instaladores no release app-v<versao> e os anúncios assinados no release do canal", () => {
    const comandos = comandosPublicacaoApp({
      canal: "beta",
      versao: "0.2.0",
      repositorio: "dono/repo",
      instaladores: ["/p/Simplifica-IF-0.2.0-arm64.dmg"],
      anuncios: ["/s/latest-mac.yml", "/s/latest-mac.yml.minisig"],
    });
    expect(comandos.map((comando) => textoComando(comando.args))).toEqual([
      '$ gh release create app-v0.2.0 /p/Simplifica-IF-0.2.0-arm64.dmg --repo dono/repo --title "Simplifica IF 0.2.0" --notes "Instaladores do app." --latest=false',
      "$ gh release upload canal-beta /s/latest-mac.yml /s/latest-mac.yml.minisig --clobber --repo dono/repo",
    ]);
  });
});

describe("retomar uma publicação interrompida", () => {
  const release = { tag: "app-v0.2.0", repositorio: "dono/repo", arquivos: [] };
  const local = (nome: string, conteudo: string) => ({
    caminho: `/p/${nome}`,
    nome,
    tamanho: conteudo.length,
    sha256: conteudo.repeat(3),
  });
  const mac = local("mac.dmg", "aaaa");
  const win = local("win.exe", "bbbb");
  const noGitHub = (arquivo: typeof mac, digest: string | null = `sha256:${arquivo.sha256}`) => ({
    name: arquivo.nome,
    size: arquivo.tamanho,
    state: "uploaded",
    digest,
  });

  it("publicado: só envia o que falta, sem trocar nada; completo, não faz nada", () => {
    expect(retomarRelease(release, { isDraft: false, assets: [noGitHub(mac)] }, [mac, win])).toEqual({
      comandos: [["gh", "release", "upload", "app-v0.2.0", "/p/win.exe", "--repo", "dono/repo"]],
      diferentes: [],
    });
    expect(
      retomarRelease(release, { isDraft: false, assets: [noGitHub(mac), noGitHub(win, null)] }, [mac, win]),
    ).toEqual({ comandos: [], diferentes: [] });
  });

  it("publicado com outro conteúdo: recusa pelo hash ou, sem ele, pelo tamanho, e não envia nem o que falta", () => {
    const outroHash = { ...noGitHub(mac), digest: "sha256:outro" };
    const outroTamanho = { ...noGitHub(mac, null), size: 1 };
    for (const publicado of [outroHash, outroTamanho]) {
      expect(retomarRelease(release, { isDraft: false, assets: [publicado] }, [mac, win])).toEqual({
        comandos: [],
        diferentes: ["mac.dmg"],
      });
    }
  });

  it("publicado com um arquivo que chegou pela metade: refaz só ele e o que falta, mesmo com o tamanho certo", () => {
    const metade = { ...noGitHub(win, null), state: "starter" };
    expect(retomarRelease(release, { isDraft: false, assets: [noGitHub(mac), metade] }, [mac, win])).toEqual({
      comandos: [["gh", "release", "upload", "app-v0.2.0", "/p/win.exe", "--clobber", "--repo", "dono/repo"]],
      diferentes: [],
    });
  });

  it("rascunho (o envio parou no meio): envia tudo de novo e publica", () => {
    const { comandos, diferentes } = retomarRelease(
      release,
      { isDraft: true, assets: [{ name: "mac.dmg", size: 1, state: "starter" }] },
      [mac, win],
    );
    expect(diferentes).toEqual([]);
    expect(comandos.map(textoComando)).toEqual([
      "$ gh release upload app-v0.2.0 /p/mac.dmg /p/win.exe --clobber --repo dono/repo",
      "$ gh release edit app-v0.2.0 --draft=false --latest=false --repo dono/repo",
    ]);
  });

  it.live(
    "publicar --executar: repetido, chega ao manifesto; pacote trocado ou versão antiga, para antes do canal",
    () =>
      Effect.scoped(
        Effect.gen(function* () {
          const fs = yield* FileSystem.FileSystem;
          const path = yield* Path.Path;
          const raiz = yield* pastaTemporaria;
          const c = yield* cenarioAberto;
          const saida = yield* porNaSaida(raiz, c, c.publicar({ versao: "2026.11.20" }), "2026.11.20");
          const pacotes = (yield* fs.readDirectory(saida)).filter((nome) => !nome.startsWith("beta.json"));
          const assets = yield* Effect.forEach(pacotes, (name) =>
            Effect.map(fs.stat(path.join(saida, name)), ({ size }) => ({
              name,
              size: Number(size),
              state: "uploaded",
            })),
          );
          const publicar = (noGitHub: ReleaseNoGitHub["assets"], rodados: string[]) =>
            rodarFabrica(raiz, { chavesPublicas: [escreverChavePublica(c.chave)], feed: () => c.feed })([
              "publicar",
              "--versao",
              "2026.11.20",
              "--repositorio",
              "dono/repo",
              "--executar",
            ]).pipe(capturarSaida([]), Effect.provide(ghFalso(noGitHub, rodados)));
          // O canal já tem a própria 2026.11.20: repetir é inofensivo.
          const rodados: string[] = [];
          yield* publicar(assets, rodados);
          expect(rodados).toEqual([
            "release view base-2026.11.20",
            "release create canal-beta",
            "release upload canal-beta",
          ]);

          const trocado: string[] = [];
          expect(
            yield* Effect.flip(
              publicar(
                assets.map((asset) => ({ ...asset, size: 1 })),
                trocado,
              ),
            ),
          ).toMatchObject({ _tag: "ConferenciaRecusada", conferencia: "release", itens: pacotes });
          expect(trocado).toEqual(["release view base-2026.11.20"]);

          yield* Effect.sync(() => c.publicar({ versao: "2026.11.21" }));
          const antiga: string[] = [];
          const recusa = yield* Effect.flip(publicar(assets, antiga));
          expect(recusa).toMatchObject({ _tag: "ConferenciaRecusada", conferencia: "publicado" });
          expect(recusa.message).toContain("2026.11.21");
          expect(antiga).toEqual([]);

          // Também quando o manifesto mais novo é de um formato que este checkout não conhece.
          const noCanal = path.join(c.raiz, "servido", "beta", "beta.json");
          const { contribuidores: _, ...outroFormato } = JSON.parse(yield* fs.readFileString(noCanal)) as Manifesto;
          yield* fs.writeFileString(noCanal, JSON.stringify(outroFormato));
          expect(yield* Effect.flip(publicar(assets, antiga))).toMatchObject({
            _tag: "ConferenciaRecusada",
            conferencia: "publicado",
          });
          expect(antiga).toEqual([]);
        }),
      ).pipe(Effect.provide(servicos)),
  );

  it.live("publicar --executar: a troca do manifesto que caiu no meio se refaz com o mesmo comando", () =>
    Effect.scoped(
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const raiz = yield* pastaTemporaria;
        const c = yield* cenarioAberto;
        const noCanal = path.join(c.raiz, "servido", "beta", "beta.json");
        const guardar = Effect.all({
          manifesto: fs.readFileString(noCanal),
          assinatura: fs.readFileString(`${noCanal}.minisig`),
        });
        yield* Effect.sync(() => c.publicar({ versao: "2026.11.20" }));
        const velho = yield* guardar;
        yield* porNaSaida(raiz, c, c.publicar({ versao: "2026.11.21" }), "2026.11.21");
        const novo = yield* guardar;
        // O `gh release upload --clobber` apaga cada arquivo e o envia de novo: o canal pode ficar em
        // qualquer destes estados, e nenhum tem manifesto e assinatura que se confiram.
        const estados = {
          "o novo sem a assinatura": { manifesto: novo.manifesto },
          "o velho com a assinatura do novo": { manifesto: velho.manifesto, assinatura: novo.assinatura },
          "o velho sem a assinatura": { manifesto: velho.manifesto },
          "só a assinatura": { assinatura: velho.assinatura },
          "o manifesto pela metade": { manifesto: novo.manifesto.slice(0, 40), assinatura: velho.assinatura },
        };
        for (const [estado, { manifesto, assinatura }] of Object.entries<{ manifesto?: string; assinatura?: string }>(
          estados,
        )) {
          yield* fs.remove(noCanal, { force: true });
          yield* fs.remove(`${noCanal}.minisig`, { force: true });
          if (manifesto !== undefined) yield* fs.writeFileString(noCanal, manifesto);
          if (assinatura !== undefined) yield* fs.writeFileString(`${noCanal}.minisig`, assinatura);
          const rodados: string[] = [];
          const exit = yield* rodarFabrica(raiz, {
            chavesPublicas: [escreverChavePublica(c.chave)],
            feed: () => c.feed,
          })(["publicar", "--versao", "2026.11.21", "--repositorio", "dono/repo", "--executar"]).pipe(
            capturarSaida([]),
            Effect.provide(ghFalso([], rodados)),
            Effect.exit,
          );
          expect(Exit.isSuccess(exit), estado).toBe(true);
          expect(rodados.at(-1), estado).toBe("release upload canal-beta");
        }
      }),
    ).pipe(Effect.provide(servicos)),
  );
});

describe("anunciar-app e publicar-app", () => {
  const ZIP = "Simplifica-IF-0.2.0-arm64.zip";
  const EXE = "Simplifica-IF-0.2.0-x64-instalador.exe";

  /** Um checkout com o `dist` do macOS da 0.2.0, um canal vazio servido nesta máquina e a chave da política. */
  const montar = Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const raiz = yield* pastaTemporaria;
    const pacotes = path.join(raiz, "apps", "desktop", "dist", "pacotes");
    const saida = path.join(raiz, "tmp", "fabrica", "app-beta-0.2.0");
    const noCanal = path.join(yield* pastaTemporaria, "canal-beta");
    yield* fs.makeDirectory(pacotes, { recursive: true });
    yield* fs.makeDirectory(noCanal, { recursive: true });
    const servidor = yield* Effect.acquireRelease(
      Effect.promise(() => servirPasta(path.dirname(noCanal))),
      (aberto) => Effect.promise(() => aberto.fechar()),
    );
    const pastaChave = path.join(yield* pastaTemporaria, "chave");
    yield* gerarChave(pastaChave, raiz, CUSTO_DE_TESTE).pipe(capturarSaida([]));
    const doApp = yield* fs.readFileString(path.join(pastaChave, "simplifica-fabrica.pub"));

    /** O que o `dist` de um sistema deixa: o instalador, o blockmap e o `latest*.yml` com o sha512 dele. */
    const dist = Effect.fnUntraced(function* (instalador: string, conteudo: string, versao = "0.2.0") {
      const sha = yield* sha512(new TextEncoder().encode(conteudo));
      yield* fs.writeFileString(path.join(pacotes, instalador), conteudo);
      yield* fs.writeFileString(path.join(pacotes, `${instalador}.blockmap`), `blocos de ${conteudo}`);
      yield* fs.writeFileString(
        path.join(pacotes, instalador === EXE ? "latest.yml" : "latest-mac.yml"),
        `version: ${versao}\nfiles:\n  - url: ${instalador}\n    sha512: ${sha}\n    size: 10\npath: ${instalador}\nsha512: ${sha}\nreleaseDate: '2026-11-20T00:00:00.000Z'\n`,
      );
    });
    yield* dist(ZIP, "o app do macOS");

    const rodar = (args: ReadonlyArray<string>, chavesPublicas: ReadonlyArray<string>, mostrado: string[] = []) =>
      rodarFabrica(raiz, { chavesPublicas, feed: () => `${servidor.url}canal-{canal}/` })([
        ...args,
        ...(args.includes("--versao") ? [] : ["--versao", "0.2.0"]),
      ]).pipe(capturarSaida(mostrado));
    const comChave = Effect.provide(
      Configuracao.layerAmbiente({
        HOME: "/home/falso",
        SIMPLIFICA_MINISIGN_CHAVE: path.join(pastaChave, "simplifica-fabrica.key"),
        SIMPLIFICA_MINISIGN_SENHA: SENHA,
      }),
    );
    const paraPublicar = ["--repositorio", "dono/repo"];
    return {
      raiz,
      pacotes,
      saida,
      noCanal,
      dist,
      doApp,
      anunciar: (args: ReadonlyArray<string> = paraPublicar, chavesPublicas = [doApp]) =>
        rodar(["anunciar-app", ...args], chavesPublicas).pipe(comChave),
      /** Sem chave no ambiente: publicar não a pede. Devolve os comandos `gh` rodados. */
      publicar: Effect.fnUntraced(function* (
        args: ReadonlyArray<string> = [],
        assets: ReleaseNoGitHub["assets"] = [],
        rodados: string[] = [],
      ) {
        yield* rodar(["publicar-app", ...paraPublicar, "--executar", ...args], [doApp]).pipe(
          Effect.provide(ghFalso(assets, rodados)),
        );
        return rodados;
      }),
      mostrar: Effect.fnUntraced(function* () {
        const mostrado: string[] = [];
        yield* rodar(["publicar-app", ...paraPublicar], [doApp], mostrado);
        return mostrado;
      }),
    };
  });

  it.live("anunciar assina o yml com o canal dentro; publicar o confere e mostra os comandos, sem chave", () =>
    Effect.scoped(
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const m = yield* montar;
        yield* m.anunciar();
        const arquivo = "latest-mac.yml";
        expect((yield* fs.readDirectory(m.saida)).sort()).toEqual([arquivo, `${arquivo}.minisig`]);
        const lido = conferirAnuncio({
          texto: yield* fs.readFileString(path.join(m.saida, arquivo)),
          assinatura: yield* fs.readFileString(path.join(m.saida, `${arquivo}.minisig`)),
          chaves: [lerChavePublica(m.doApp)],
          canal: "beta",
          arquivo,
          interpretar: lerAnuncio,
        });
        expect(lido).toMatchObject({ versao: "0.2.0", instaladores: [{ nome: ZIP }] });
        const naPasta = (pasta: string, ...nomes: string[]) => nomes.map((nome) => path.join(pasta, nome)).join(" ");
        expect((yield* m.mostrar()).slice(0, 2)).toEqual([
          `$ gh release create app-v0.2.0 ${naPasta(m.pacotes, ZIP, `${ZIP}.blockmap`)} --repo dono/repo --title "Simplifica IF 0.2.0" --notes "Instaladores do app." --latest=false`,
          `$ gh release upload canal-beta ${naPasta(m.saida, arquivo, `${arquivo}.minisig`)} --clobber --repo dono/repo`,
        ]);
      }),
    ).pipe(Effect.provide(servicos)),
  );

  it.live(
    "anunciar recusa antes de mexer nos já assinados: yml de outra versão, instalador trocado, chave de fora",
    () =>
      Effect.scoped(
        Effect.gen(function* () {
          const fs = yield* FileSystem.FileSystem;
          const path = yield* Path.Path;
          const m = yield* montar;
          yield* m.anunciar();
          const ler = Effect.forEach(["latest-mac.yml", "latest-mac.yml.minisig"], (nome) =>
            fs.readFileString(path.join(m.saida, nome)),
          );
          const assinados = yield* ler;

          expect(yield* Effect.flip(m.anunciar(undefined, [escreverChavePublica(gerarChaves())]))).toMatchObject({
            _tag: "ChaveIndisponivel",
            motivo: "fora-da-politica",
          });
          yield* fs.writeFileString(path.join(m.pacotes, ZIP), "outro app");
          const trocado = yield* Effect.flip(m.anunciar());
          expect(trocado).toMatchObject({ _tag: "ConferenciaRecusada", conferencia: "anuncio" });
          expect(trocado.message).toContain("o sha512 é outro");
          yield* m.dist(ZIP, "o app do macOS", "0.1.0");
          expect(yield* Effect.flip(m.anunciar())).toMatchObject({
            _tag: "EtapaFalhou",
            etapa: "reescrever latest-mac.yml",
          });
          expect(yield* ler).toEqual(assinados);
        }),
      ).pipe(Effect.provide(servicos)),
  );

  it.live("a versão que não é X.Y.Z é recusada antes de ler ou apagar qualquer arquivo", () =>
    Effect.scoped(
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const m = yield* montar;
        yield* m.anunciar();
        for (const versao of ["0.2.1-rc.1", "0.2", "0.2.0/.."]) {
          for (const erro of [
            yield* Effect.flip(m.anunciar(["--repositorio", "dono/repo", "--versao", versao])),
            yield* Effect.flip(m.publicar(["--versao", versao])),
          ])
            expect(JSON.stringify(erro), versao).toContain("--versao no formato X.Y.Z");
        }
        expect((yield* fs.readDirectory(m.saida)).sort()).toEqual(["latest-mac.yml", "latest-mac.yml.minisig"]);
      }),
    ).pipe(Effect.provide(servicos)),
  );

  it.live("sem --repositorio, anunciar é ensaio: aceita qualquer chave, e o publicar não o vê", () =>
    Effect.scoped(
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const m = yield* montar;
        yield* m.anunciar([], []);
        const ensaio = path.join(m.raiz, "tmp", "fabrica", "ensaio", "app-beta-0.2.0");
        expect((yield* fs.readDirectory(ensaio)).sort()).toEqual(["latest-mac.yml", "latest-mac.yml.minisig"]);
        expect(yield* Effect.flip(m.publicar())).toMatchObject({ _tag: "PreRequisitoAusente" });
      }),
    ).pipe(Effect.provide(servicos)),
  );

  it.live("publicar recusa, sem rodar o gh, o anúncio que o app recusaria e o que não é o do disco", () =>
    Effect.scoped(
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const m = yield* montar;
        const yml = path.join(m.saida, "latest-mac.yml");
        const casos: Record<
          string,
          readonly [estragar: Effect.Effect<void, PlatformError>, args: string[], motivo: string]
        > = {
          "sem anúncio": [fs.remove(m.saida, { recursive: true }), [], "pnpm fabrica anunciar-app --canal beta"],
          "yml sem assinatura": [fs.remove(`${yml}.minisig`), [], "pnpm fabrica anunciar-app --canal beta"],
          adulterado: [
            Effect.flatMap(fs.readFileString(yml), (texto) =>
              fs.writeFileString(yml, texto.replaceAll(/sha512: .+/g, "sha512: abc")),
            ),
            [],
            "assinatura inválida",
          ],
          "de outra chave": [
            Effect.flatMap(fs.readFileString(yml), (texto) =>
              fs.writeFileString(
                `${yml}.minisig`,
                assinarAnuncio(texto, "0.2.0", { canal: "beta", arquivo: "latest-mac.yml" }, gerarChaves()),
              ),
            ),
            [],
            "outra chave",
          ],
          "de outro canal": [
            fs.copy(m.saida, path.join(m.raiz, "tmp", "fabrica", "app-estavel-0.2.0")),
            ["--canal", "estavel"],
            "é do canal beta, e o pedido foi estavel",
          ],
          "de outra versão": [
            fs.copy(m.saida, path.join(m.raiz, "tmp", "fabrica", "app-beta-0.3.0")),
            ["--versao", "0.3.0"],
            "é da versão 0.2.0, não da 0.3.0",
          ],
          "instalador trocado no disco": [
            fs.writeFileString(path.join(m.pacotes, ZIP), "outro app"),
            [],
            "o sha512 é outro",
          ],
          "instalador que sumiu": [fs.remove(path.join(m.pacotes, ZIP)), [], `${ZIP} não está em`],
          "instalador do outro sistema, sem anúncio": [m.dist(EXE, "o app do Windows"), [], "rode o anunciar-app"],
          "mais velho que o do canal": [
            fs.writeFileString(path.join(m.noCanal, "latest-mac.yml"), "version: 0.2.1\n"),
            [],
            "já é da 0.2.1",
          ],
        };
        for (const [caso, [estragar, args, motivo]] of Object.entries(casos)) {
          yield* fs.remove(m.pacotes, { recursive: true });
          yield* fs.makeDirectory(m.pacotes);
          yield* fs.remove(path.join(m.noCanal, "latest-mac.yml"), { force: true });
          yield* m.dist(ZIP, "o app do macOS");
          yield* m.anunciar();
          yield* estragar;
          const rodados: string[] = [];
          const erro = yield* Effect.flip(m.publicar(args, [], rodados));
          const causa = erro instanceof Error && erro.cause instanceof Error ? erro.cause.message : "";
          expect(`${String(erro)} ${causa}`, caso).toContain(motivo);
          expect(rodados, caso).toEqual([]);
        }
        // Também o `anunciar` olha o canal, antes de pedir a senha.
        expect(yield* Effect.flip(m.anunciar())).toMatchObject({ _tag: "ConferenciaRecusada", conferencia: "anuncio" });
      }),
    ).pipe(Effect.provide(servicos)),
  );

  it.live("a troca que caiu no meio se refaz com o mesmo comando, também sobre um anúncio de antes da assinatura", () =>
    Effect.scoped(
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const m = yield* montar;
        yield* m.anunciar();
        const noAr = path.join(m.noCanal, "latest-mac.yml");
        const novo = {
          yml: yield* fs.readFileString(path.join(m.saida, "latest-mac.yml")),
          assinatura: yield* fs.readFileString(path.join(m.saida, "latest-mac.yml.minisig")),
        };
        const velho = "version: 0.1.9\n";
        const estados: Record<string, { readonly yml?: string; readonly assinatura?: string }> = {
          "o canal sem o app": {},
          "o da mesma versão, sem assinatura": { yml: novo.yml },
          "o velho com a assinatura do novo": { yml: velho, assinatura: novo.assinatura },
          "só a assinatura": { assinatura: novo.assinatura },
          "o yml pela metade": { yml: "version: 0.2.0\nfiles:\n  - url: [" },
          "já publicado": novo,
        };
        for (const [estado, { yml, assinatura }] of Object.entries(estados)) {
          yield* fs.remove(noAr, { force: true });
          yield* fs.remove(`${noAr}.minisig`, { force: true });
          if (yml !== undefined) yield* fs.writeFileString(noAr, yml);
          if (assinatura !== undefined) yield* fs.writeFileString(`${noAr}.minisig`, assinatura);
          expect(yield* m.publicar(), estado).toEqual([
            "release view app-v0.2.0",
            "release upload app-v0.2.0",
            "release upload canal-beta",
          ]);
        }
      }),
    ).pipe(Effect.provide(servicos)),
  );

  it.live("o instalador do outro sistema entra depois na mesma versão, e o que já subiu não se envia de novo", () =>
    Effect.scoped(
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const m = yield* montar;
        yield* m.anunciar();
        yield* m.publicar();
        const assinaturaMac = path.join(m.saida, "latest-mac.yml.minisig");
        const antes = yield* fs.readFileString(assinaturaMac);
        const publicados = yield* Effect.forEach([ZIP, `${ZIP}.blockmap`], (name) =>
          Effect.map(fs.stat(path.join(m.pacotes, name)), ({ size }) => ({
            name,
            size: Number(size),
            state: "uploaded",
          })),
        );
        yield* m.dist(EXE, "o app do Windows");
        yield* m.anunciar();
        expect((yield* fs.readDirectory(m.saida)).sort()).toEqual([
          "latest-mac.yml",
          "latest-mac.yml.minisig",
          "latest.yml",
          "latest.yml.minisig",
        ]);
        // O mesmo anúncio dá a mesma assinatura: o do macOS, no ar, não muda.
        expect(yield* fs.readFileString(assinaturaMac)).toBe(antes);
        expect(yield* m.publicar([], publicados)).toEqual([
          "release view app-v0.2.0",
          "release upload app-v0.2.0",
          "release upload canal-beta",
        ]);
      }),
    ).pipe(Effect.provide(servicos)),
  );
});

describe("a política da atualização do app", () => {
  it("o feed é o dos releases do repositório, e as chaves, a principal e a reserva, se leem e são distintas", () => {
    const { feed, chavesPublicas, canal, canaisPublicados } = ATUALIZACAO_FABRICA;
    const ids = chavesPublicas.map((chave) => idHex(lerChavePublica(chave).id));
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBeGreaterThanOrEqual(2);
    expect(feed).toBe(feedGitHub("comunidade-ifpr/simplifica-if"));
    expect(canaisPublicados).toContain(canal);
  });
});

describe("registros das versões geradas", () => {
  it("em ordem de versão, só os anteriores à que se gera; o último é a versão imediatamente antes", () => {
    const registro = (versao: string) => ({ versao, commit: `c-${versao}` });
    const registros = ["2026.11.20.json", "2026.11.20.2.json", "2026.11.19", "2026.11.21", "2026.11.20.10"].map(
      (nome) => registro(nome.replace(/\.json$/, "")),
    );
    expect(registrosAnteriores(registros, "2026.11.21").map((r) => r.versao)).toEqual([
      "2026.11.19",
      "2026.11.20",
      "2026.11.20.2",
      "2026.11.20.10",
    ]);
    expect(registrosAnteriores(registros, "2026.11.20.2").at(-1)?.commit).toBe("c-2026.11.20");
  });
});

describe("versão nova do canal", () => {
  it("a data de hoje; com versão no mesmo dia, o .N seguinte", () => {
    expect(proximaVersao("2026-11-24", [])).toBe("2026.11.24");
    expect(proximaVersao("2026-11-24", ["2026.11.20", "2026.11.24"])).toBe("2026.11.24.2");
    expect(proximaVersao("2026-11-24", ["2026.11.24", "2026.11.24.3", "2026.11.24.2"])).toBe("2026.11.24.4");
    expect(proximaVersao("2026-11-24", ["2026.11.24.x", "2026.11.240"])).toBe("2026.11.24");
    // A publicada é de um dia posterior ao local (outro fuso, relógio adiantado): a nova passa dela.
    expect(proximaVersao("2026-11-24", ["2026.11.25"])).toBe("2026.11.25.2");
    expect(proximaVersao("2026-11-24", ["2026.11.20", "2026.11.25.3"])).toBe("2026.11.25.4");
  });
});

// processo filho e arquivos reais: `it.live`, sem o TestClock
describe("fábrica da atualização", () => {
  it.live("a árvore sai do commit: sem não rastreados, ignorados e mudanças fora do commit", () =>
    Effect.scoped(
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const repo = yield* pastaTemporaria;
        const git = (...args: string[]) =>
          Git.executar(["-c", "user.name=t", "-c", "user.email=t@t", ...args], { cwd: repo });
        yield* git("init", "-q");
        for (const pasta of ["base-conhecimento", "packages/kb", "catalogo/skills", "catalogo/tarefas"]) {
          yield* fs.makeDirectory(path.join(repo, pasta), { recursive: true });
          yield* fs.writeFileString(path.join(repo, pasta, "LEIAME"), "x\n");
        }
        yield* fs.writeFileString(path.join(repo, "base-conhecimento", "norma.md"), "texto do commit\n");
        yield* fs.writeFileString(path.join(repo, ".gitignore"), "base-conhecimento/ignorado.md\n");
        yield* git("add", ".");
        yield* git("commit", "-q", "-m", "x");
        yield* fs.writeFileString(path.join(repo, "base-conhecimento", "norma.md"), "editado no disco\n");
        yield* fs.writeFileString(path.join(repo, "base-conhecimento", "novo.md"), "não rastreado\n");
        yield* fs.writeFileString(path.join(repo, "base-conhecimento", "ignorado.md"), "ignorado\n");

        const arvore = yield* arvoreDoCommit("HEAD", path.join(yield* pastaTemporaria, "arvore"), repo);

        expect((yield* fs.readDirectory(path.join(arvore, "base-conhecimento"))).sort()).toEqual([
          "LEIAME",
          "norma.md",
        ]);
        expect(yield* fs.readFileString(path.join(arvore, "base-conhecimento", "norma.md"))).toBe("texto do commit\n");
        // O catálogo (tarefas e skills) vai na árvore do commit.
        expect((yield* fs.readDirectory(path.join(arvore, "catalogo"))).sort()).toEqual(["skills", "tarefas"]);
      }),
    ).pipe(Effect.provide(servicos)),
  );

  const skillMd = (nome: string, bloco: boolean) =>
    `---\nname: ${nome}\ndescription: x\n${bloco ? "simplifica:\n  versao: 1.2.0\n  ferramentas: []\n  arquivos: [ref.md]\n" : ""}---\nCorpo.\n`;

  /** Uma árvore de commit de mentira, com os arquivos dados (caminho relativo → texto). */
  const arvoreCom = Effect.fn("teste.arvoreCom")(function* (arquivos: Readonly<Record<string, string>>) {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const arvore = yield* pastaTemporaria;
    for (const [caminho, texto] of Object.entries(arquivos)) {
      const alvo = path.join(arvore, ...caminho.split("/"));
      yield* fs.makeDirectory(path.dirname(alvo), { recursive: true });
      yield* fs.writeFileString(alvo, texto);
    }
    return arvore;
  });

  it.live("compila de verdade, com o kb do commit, pelo ponto de entrada que a fábrica roda", () =>
    Effect.scoped(
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const repo = yield* pastaTemporaria;
        const git = (...args: string[]) =>
          Git.executar(["-c", "user.name=t", "-c", "user.email=t@t", ...args], { cwd: repo });
        // Uma base mínima e o `packages/kb` deste checkout, num commit; os `node_modules` do checkout
        // ficam ao lado, fora do commit, como num clone com `pnpm install`.
        yield* criarCheckoutMinimo(repo);
        const kb = path.join(RAIZ_PROJETO, "packages", "kb");
        yield* fs.copy(path.join(kb, "src"), path.join(repo, "packages", "kb", "src"));
        yield* fs.copyFile(path.join(kb, "package.json"), path.join(repo, "packages", "kb", "package.json"));
        yield* fs.symlink(path.join(RAIZ_PROJETO, "node_modules"), path.join(repo, "node_modules"));
        yield* fs.symlink(path.join(kb, "node_modules"), path.join(repo, "packages", "kb", "node_modules"));
        yield* fs.writeFileString(path.join(repo, ".gitignore"), "node_modules\n");
        yield* fs.makeDirectory(path.join(repo, "catalogo"));
        yield* fs.writeFileString(path.join(repo, "catalogo", "LEIAME"), "x\n");
        yield* git("init", "-q");
        yield* git("add", ".");
        yield* git("commit", "-q", "-m", "x");

        const arvore = yield* arvoreDoCommit("HEAD", path.join(yield* pastaTemporaria, "arvore"), repo);
        const destino = path.join(yield* pastaTemporaria, "kb.sqlite");
        const info = yield* compilarBase({
          node: process.execPath,
          arvore,
          destino,
          versao: "2026.11.20",
          commit: "0123abcd",
        });
        expect(info).toMatchObject({ versao: "2026.11.20", commit: "0123abcd", dataReferencia: "2026-11-13" });
        expect(info.fontesSha256).toMatch(/^[0-9a-f]{64}$/);
      }),
    ).pipe(Effect.provide(servicos)),
  );

  it.live("compilar: sem o ponto de entrada no commit, ou sem o banco depois dele, falha na hora", () =>
    Effect.scoped(
      Effect.gen(function* () {
        const path = yield* Path.Path;
        const destino = path.join(yield* pastaTemporaria, "kb.sqlite");
        const opcoes = { node: process.execPath, destino, versao: "2026.11.20", commit: "0123abcd" };
        // A árvore de um commit antigo: só o `compilar.ts`, que exporta o comando e não roda nada.
        const antiga = yield* arvoreCom({ "packages/kb/src/cli/compilar.ts": "export const compilar = 1;\n" });
        expect(yield* Effect.flip(compilarBase({ ...opcoes, arvore: antiga }))).toMatchObject({
          _tag: "CompilacaoSemBanco",
          motivo: "sem-entrada",
        });
        // Um ponto de entrada que sai com 0 sem gravar o banco.
        const muda = yield* arvoreCom({ [ENTRADA_COMPILAR]: "process.exitCode = 0;\n" });
        const semBanco = yield* Effect.flip(compilarBase({ ...opcoes, arvore: muda }));
        expect(semBanco).toMatchObject({ _tag: "CompilacaoSemBanco", motivo: "sem-banco" });
        expect(semBanco.message).toContain(destino);
      }),
    ).pipe(Effect.provide(servicos)),
  );

  it.live("catálogo do commit: as skills com os arquivos do pacote e as tarefas juntas, em ordem de id", () =>
    Effect.scoped(
      Effect.gen(function* () {
        const arvore = yield* arvoreCom({
          "catalogo/skills/conferir/SKILL.md": skillMd("conferir", true),
          "catalogo/skills/conferir/ref.md": "referência\n",
          "catalogo/skills/conferir/scripts/nao-vai.ts": "// fica no repositório\n",
          "catalogo/skills/retiradas.yaml": "retiradas: []\n",
          "catalogo/contribuidores.yaml": contribuidoresYaml,
          "catalogo/tarefas/revisar.yaml": tarefaYaml("revisar", "{ modulo: revisao-ppc }"),
          "catalogo/tarefas/conferir.yaml": tarefaYaml(
            "conferir",
            '{ conversa: { skill: conferir, pedido: "Confira." } }',
          ),
        });
        const skills = yield* skillsDoApp(arvore);
        expect(skills.map((skill) => [skill.nome, skill.versao, skill.arquivos.map((a) => a.caminho)])).toEqual([
          ["conferir", "1.2.0", ["SKILL.md", "ref.md"]],
        ]);
        const { tarefas, contribuidores } = yield* tarefasDoCatalogo(arvore, [
          { nome: "conferir", appMinimo: "0.1.0" },
        ]);
        expect(tarefas.map((tarefa) => tarefa["id"])).toEqual(["conferir", "revisar"]);
        expect(contribuidores.map((item) => item["id"])).toEqual(["pessoa-de-teste"]);
        expect(tarefas[0]).toMatchObject({ abre: { conversa: { skill: "conferir", pedido: "Confira." } } });
        // Sem a skill publicada, a tarefa que a cita não sai; a árvore sem catálogo dá um catálogo vazio.
        expect(yield* Effect.flip(tarefasDoCatalogo(arvore, []))).toMatchObject({
          _tag: "ConferenciaRecusada",
          conferencia: "tarefas",
          itens: ["tarefa conferir: cita skill que não existe: conferir"],
        });
        const vazia = yield* arvoreCom({ "base-conhecimento/LEIAME": "x\n" });
        expect(yield* skillsDoApp(vazia)).toEqual([]);
        expect(yield* tarefasDoCatalogo(vazia, [])).toEqual({ tarefas: [], contribuidores: [] });
        expect(yield* skillsRetiradas(vazia, vazia, [])).toEqual([]);
      }),
    ).pipe(Effect.provide(servicos)),
  );

  it.live("catálogo do commit: recusa skill sem o bloco, tarefa inválida e campo desconhecido", () =>
    Effect.scoped(
      Effect.gen(function* () {
        const arvore = yield* arvoreCom({
          "catalogo/contribuidores.yaml": contribuidoresYaml,
          "catalogo/skills/esquecida/SKILL.md": skillMd("esquecida", false),
          "catalogo/tarefas/a-mais.yaml": `${tarefaYaml("a-mais", "{ modulo: revisao-ppc }")}versao: 1.0.0\n`,
          "catalogo/tarefas/sem-modulo.yaml": tarefaYaml("sem-modulo", "{ modulo: calendario }"),
        });
        expect(yield* Effect.flip(skillsDoApp(arvore))).toMatchObject({
          _tag: "ConferenciaRecusada",
          conferencia: "skills",
          itens: ["skill esquecida: sem o bloco simplifica: no SKILL.md"],
        });
        const recusa = yield* Effect.flip(tarefasDoCatalogo(arvore, []));
        expect(recusa).toMatchObject({ _tag: "ConferenciaRecusada", conferencia: "tarefas" });
        expect(recusa.message).toContain("tarefa a-mais.yaml: manifesto inválido");
        expect(recusa.message).toContain("tarefa sem-modulo: cita modulo que não existe: calendario");
      }),
    ).pipe(Effect.provide(servicos)),
  );

  it.live("tarefa de app_minimo menor que o da skill que ela cita não se publica", () =>
    Effect.scoped(
      Effect.gen(function* () {
        const arvore = yield* arvoreCom({
          "catalogo/contribuidores.yaml": contribuidoresYaml,
          "catalogo/tarefas/conferir.yaml": tarefaYaml(
            "conferir",
            '{ conversa: { skill: conferir, pedido: "Confira." } }',
          ),
        });
        expect(yield* Effect.flip(tarefasDoCatalogo(arvore, [{ nome: "conferir", appMinimo: "0.2.0" }]))).toMatchObject(
          {
            _tag: "ConferenciaRecusada",
            conferencia: "tarefas",
            itens: [
              "tarefa conferir: app_minimo ausente (0.1.0) é menor que o 0.2.0 da skill conferir; declare app_minimo: 0.2.0 ou maior na tarefa",
            ],
          },
        );
      }),
    ).pipe(Effect.provide(servicos)),
  );

  it.live("skills retiradas: os nomes do commit; recusa entrada apagada desde cada commit anterior", () =>
    Effect.scoped(
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const repo = yield* pastaTemporaria;
        const git = (...args: string[]) =>
          Git.executar(["-c", "user.name=t", "-c", "user.email=t@t", ...args], { cwd: repo });
        const arquivo = path.join(repo, "catalogo", "skills", "retiradas.yaml");
        const entrada = (skill: string) => `  - { skill: ${skill}, data: 2026-11-26, motivo: Erro grave. }\n`;
        yield* git("init", "-q");
        yield* fs.makeDirectory(path.dirname(arquivo), { recursive: true });
        yield* fs.writeFileString(arquivo, `retiradas:\n${entrada("velha")}`);
        yield* git("add", ".");
        yield* git("commit", "-q", "-m", "retira a velha");
        const primeiro = (yield* git("rev-parse", "HEAD")).trim();

        // Só acréscimo desde o commit da última versão: passa, com os nomes em ordem. Um commit que o git
        // não tem (o do manifesto publicado num clone raso) não tem o que conferir.
        yield* fs.writeFileString(arquivo, `retiradas:\n${entrada("velha")}${entrada("antiga")}`);
        expect(yield* skillsRetiradas(repo, repo, [primeiro, "0000000"])).toEqual(["antiga", "velha"]);
        // Apagar uma entrada (a skill "voltaria" só para quem não atualizou) é recusado.
        yield* fs.writeFileString(arquivo, `retiradas:\n${entrada("antiga")}`);
        expect(yield* Effect.flip(skillsRetiradas(repo, repo, [primeiro]))).toMatchObject({
          _tag: "ConferenciaRecusada",
          itens: ["a retirada da skill velha foi alterada"],
        });
      }),
    ).pipe(Effect.provide(servicos)),
  );

  it.live("publicar sem --executar só mostra os comandos gh, com os pacotes da saída do canal", () =>
    Effect.scoped(
      Effect.gen(function* () {
        const path = yield* Path.Path;
        const raiz = yield* pastaTemporaria;
        const c = yield* cenarioAberto;
        const gerada = c.publicar({ versao: "2026.11.20" });
        const saidaCanal = yield* porNaSaida(raiz, c, gerada, "2026.11.20");
        const pacote = gerada.gerado.arquivos.find((nome) => nome.endsWith(".zst"))!;
        const saida: string[] = [];
        const aceita = [escreverChavePublica(c.chave)];
        const executar = (argv: ReadonlyArray<string>, chavesPublicas = aceita) =>
          rodarFabrica(raiz, { chavesPublicas })(argv).pipe(capturarSaida(saida), Effect.exit);

        const exit = yield* executar(["publicar", "--versao", "2026.11.20", "--repositorio", "dono/repo"]);

        expect(Exit.isSuccess(exit)).toBe(true);
        expect(saida).toEqual([
          `$ gh release create base-2026.11.20 ${path.join(saidaCanal, pacote)} --repo dono/repo --title "Base 2026.11.20" --notes "Base de conhecimento 2026.11.20." --latest=false`,
          '$ gh release create canal-beta --repo dono/repo --prerelease --latest=false --title "Canal beta" --notes "Manifesto do canal. Não apague: o app procura aqui."',
          `$ gh release upload canal-beta ${path.join(saidaCanal, "beta.json")} ${path.join(saidaCanal, "beta.json.minisig")} --clobber --repo dono/repo`,
          "\n(só mostrei os comandos; rode de novo com --executar para publicar)",
        ]);

        // Recusados antes de qualquer comando: repositório inválido, versão sem saída, manifesto de outra
        // versão na pasta e chave que o app não aceita (ou nenhuma aceita).
        saida.length = 0;
        yield* porNaSaida(raiz, c, gerada, "2026.11.22");
        const publicar = (versao: string, repositorio = "dono/repo") => [
          "publicar",
          "--versao",
          versao,
          "--repositorio",
          repositorio,
        ];
        for (const recusado of [
          executar(publicar("2026.11.20", "x")),
          executar(publicar("2000.01.01")),
          executar(publicar("2026.11.22")),
          executar(publicar("2026.11.20"), [escreverChavePublica(gerarChaves())]),
          executar(publicar("2026.11.20"), []),
        ]) {
          expect(Exit.isFailure(yield* recusado)).toBe(true);
        }
        expect(saida.filter((linha) => linha.startsWith("$ gh"))).toEqual([]);
      }),
    ).pipe(Effect.provide(servicos)),
  );

  it.live("gerar-chave grava o par fora do repositório e não sobrescreve uma chave existente", () =>
    Effect.scoped(
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const raiz = yield* pastaTemporaria;
        const pasta = path.join(yield* pastaTemporaria, "chave");
        const saida: string[] = [];

        yield* gerarChave(pasta, raiz).pipe(capturarSaida(saida));

        const secreta = path.join(pasta, "simplifica-fabrica.key");
        expect(((yield* fs.stat(secreta)).mode & 0o777).toString(8)).toBe("600");
        const texto = yield* fs.readFileString(secreta);
        expect(lerChaveSecreta(texto, SENHA).chave).toHaveLength(32);
        expect(() => lerChaveSecreta(texto)).toThrow("falta a senha");
        // O custo do scrypt gravado no arquivo é o do minisign (1 GiB): um menor deixaria a chave da fábrica fraca.
        const gravada = Buffer.from(texto.split("\n")[1]!, "base64");
        expect([gravada.readBigUInt64LE(38), gravada.readBigUInt64LE(46)]).toEqual([33_554_432n, 1_073_741_824n]);
        expect(saida[0]).toBe(`chave secreta: ${secreta} (cifrada com a senha)`);
        expect(saida[2]).toBe((yield* fs.readFileString(path.join(pasta, "simplifica-fabrica.pub"))).split("\n")[1]);

        // Sem senha e sem terminal para pedi-la: recusa, sem deixar nada na pasta.
        const semSenha = path.join(yield* pastaTemporaria, "sem-senha");
        expect(
          yield* Effect.flip(
            gerarChave(semSenha, raiz).pipe(Effect.provide(Configuracao.layerAmbiente({ HOME: "/home/falso" }))),
          ),
        ).toMatchObject({ _tag: "ChaveIndisponivel", motivo: "sem-senha" });
        expect(yield* fs.exists(semSenha)).toBe(false);

        expect(yield* Effect.flip(gerarChave(pasta, raiz))).toMatchObject({
          _tag: "ChaveIndisponivel",
          motivo: "ja-existe",
        });
        expect(yield* Effect.flip(gerarChave(path.join(raiz, "chave"), raiz))).toMatchObject({
          _tag: "ChaveIndisponivel",
          motivo: "dentro-do-repositorio",
        });
      }),
    ).pipe(Effect.provide(servicos)),
  );
});

describe("fábrica contra o manifesto publicado do canal", () => {
  it.live("lê do arquivo ou baixa do canal, com a assinatura; sem fonte ou com o canal vazio, recusa", () =>
    Effect.scoped(
      Effect.gen(function* () {
        const path = yield* Path.Path;
        const c = yield* Effect.promise(cenario);
        yield* Effect.addFinalizer(() => Effect.promise(() => c.fechar()));
        c.publicar({ versao: "2026.11.13", skillsRetiradas: ["velha"] });
        const arquivo = path.join(c.raiz, "servido", "beta", "beta.json");
        const base = {
          arquivo: Option.none<string>(),
          url: Option.none<string>(),
          primeiraPublicacao: false,
          chaves: [c.chave],
          canal: "beta" as const,
        };
        const doArquivo = yield* manifestoPublicado({ ...base, arquivo: Option.some(arquivo) });
        expect(Option.getOrThrow(doArquivo).skills_retiradas).toEqual(["velha"]);
        const baixado = yield* manifestoPublicado({ ...base, url: Option.some(`${c.servidor.url}beta/beta.json`) });
        expect(Option.getOrThrow(baixado).versao).toBe("2026.11.13");
        expect(yield* Effect.flip(manifestoPublicado(base))).toMatchObject({
          _tag: "SemManifestoPublicado",
          motivo: "sem-fonte",
        });
        const vazio = yield* Effect.flip(
          manifestoPublicado({ ...base, canal: "estavel", url: Option.some(`${c.servidor.url}estavel/estavel.json`) }),
        );
        expect(vazio).toMatchObject({ _tag: "SemManifestoPublicado", motivo: "canal-vazio" });
        expect(vazio.message).toContain("--primeira-publicacao");
        expect(yield* manifestoPublicado({ ...base, primeiraPublicacao: true })).toEqual(Option.none());
        // A reserva assume: o publicado, da principal, ainda se confere, porque a política tem as duas.
        const comReserva = { ...base, arquivo: Option.some(arquivo), chaves: [gerarChaves(), c.chave] };
        expect(Option.isSome(yield* manifestoPublicado(comReserva))).toBe(true);
        // Assinado por outra chave: recusado.
        expect(
          yield* Effect.flip(manifestoPublicado({ ...base, arquivo: Option.some(arquivo), chaves: [gerarChaves()] })),
        ).toMatchObject({ _tag: "EtapaFalhou", etapa: "ler o manifesto publicado" });
      }),
    ).pipe(Effect.provide(servicos)),
  );

  /** Um compilador de mentira na árvore do commit: grava um banco só com o `meta`, como o `kb compilar`. */
  const COMPILAR = [
    'import { DatabaseSync } from "node:sqlite";',
    'import { parseArgs } from "node:util";',
    'const { values } = parseArgs({ options: { destino: { type: "string" }, versao: { type: "string" }, commit: { type: "string" } } });',
    "const db = new DatabaseSync(values.destino);",
    'db.exec("CREATE TABLE meta (chave TEXT PRIMARY KEY, valor TEXT)");',
    'const meta = db.prepare("INSERT INTO meta VALUES (?, ?)");',
    'for (const [chave, valor] of [["versao_esquema", "1"], ["data_referencia", "2026-11-20"], ["versao", values.versao], ["commit", values.commit], ["fontes_sha256", "f".repeat(64)]]) meta.run(chave, valor);',
    "db.close();",
    "",
  ].join("\n");

  it.live("canal: o banco só vai para bases/ com o registro, no fim; uma recusa não deixa banco órfão", () =>
    Effect.scoped(
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const repo = yield* pastaTemporaria;
        const pastaChave = path.join(yield* pastaTemporaria, "chave");
        yield* gerarChave(pastaChave, repo, CUSTO_DE_TESTE).pipe(capturarSaida([]));
        const git = (...args: string[]) =>
          Git.executar(["-c", "user.name=t", "-c", "user.email=t@t", ...args], { cwd: repo });
        const escrever = Effect.fn(function* (caminho: string, texto: string) {
          yield* fs.makeDirectory(path.dirname(path.join(repo, caminho)), { recursive: true });
          yield* fs.writeFileString(path.join(repo, caminho), texto);
        });
        yield* git("init", "-q");
        yield* escrever("base-conhecimento/novidades.yaml", "versoes: []\n");
        yield* escrever(ENTRADA_COMPILAR, COMPILAR);
        // A tarefa cita uma skill que não existe: a fábrica recusa depois de compilar.
        yield* escrever("catalogo/contribuidores.yaml", contribuidoresYaml);
        yield* escrever(
          "catalogo/tarefas/conferir.yaml",
          tarefaYaml("conferir", '{ conversa: { skill: nao-existe, pedido: "Confira." } }'),
        );
        yield* git("add", ".");
        yield* git("commit", "-q", "-m", "x");
        const ambiente = Configuracao.layerAmbiente({
          HOME: "/home/falso",
          SIMPLIFICA_MINISIGN_CHAVE: path.join(pastaChave, "simplifica-fabrica.key"),
          SIMPLIFICA_MINISIGN_SENHA: SENHA,
        });
        const canal = (...args: string[]) =>
          rodarFabrica(repo)(["canal", "--versao", "2026.11.20", ...args]).pipe(
            capturarSaida([]),
            Effect.provide(ambiente),
            Effect.flip,
          );
        const fabrica = path.join(repo, "tmp", "fabrica", "ensaio");
        const bases = path.join(fabrica, "bases");
        const listar = (pasta: string) =>
          Effect.map(fs.exists(pasta), (existe) => existe).pipe(
            Effect.flatMap((existe) => (existe ? fs.readDirectory(pasta) : Effect.succeed([]))),
          );

        // Sem o manifesto publicado nem --primeira-publicacao: recusa antes de compilar.
        expect(yield* canal()).toMatchObject({ _tag: "SemManifestoPublicado", motivo: "sem-fonte" });
        expect(yield* listar(bases)).toEqual([]);

        expect(yield* canal("--primeira-publicacao")).toMatchObject({
          _tag: "ConferenciaRecusada",
          conferencia: "tarefas",
        });
        expect(yield* listar(bases)).toEqual([]);
        expect(yield* listar(path.join(fabrica, "compilando"))).toEqual([]);
        expect(yield* fs.exists(path.join(fabrica, "beta-2026.11.20"))).toBe(false);

        yield* escrever("catalogo/tarefas/conferir.yaml", tarefaYaml("conferir", "{ modulo: revisao-ppc }"));
        yield* git("commit", "-q", "-am", "y");
        const saida: string[] = [];
        const exit = yield* rodarFabrica(repo)(["canal", "--versao", "2026.11.20", "--primeira-publicacao"]).pipe(
          capturarSaida(saida),
          Effect.provide(ambiente),
          Effect.exit,
        );
        expect(Exit.isSuccess(exit)).toBe(true);
        expect((yield* listar(bases)).sort()).toEqual(["2026.11.20.json", "2026.11.20.sqlite"]);
        expect(yield* fs.exists(path.join(fabrica, "compilando"))).toBe(false);
        const manifesto = JSON.parse(yield* fs.readFileString(path.join(fabrica, "beta-2026.11.20", "beta.json"))) as {
          data_commit: string;
        };
        expect(Date.parse(manifesto.data_commit)).not.toBeNaN();
      }),
    ).pipe(Effect.provide(servicos)),
  );

  it.live(
    "canal contra o publicado: versão maior, commit que descende, data não no futuro, primeira publicação só sem nada",
    () =>
      Effect.scoped(
        Effect.gen(function* () {
          const fs = yield* FileSystem.FileSystem;
          const path = yield* Path.Path;
          const repo = yield* pastaTemporaria;
          const pastaChave = path.join(yield* pastaTemporaria, "chave");
          yield* gerarChave(pastaChave, repo, CUSTO_DE_TESTE).pipe(capturarSaida([]));
          const git = (...args: string[]) =>
            Git.executar(["-c", "user.name=t", "-c", "user.email=t@t", ...args], { cwd: repo });
          const escrever = Effect.fn(function* (caminho: string, texto: string) {
            yield* fs.makeDirectory(path.dirname(path.join(repo, caminho)), { recursive: true });
            yield* fs.writeFileString(path.join(repo, caminho), texto);
          });
          yield* git("init", "-q");
          yield* escrever("base-conhecimento/novidades.yaml", "versoes: []\n");
          yield* escrever(ENTRADA_COMPILAR, COMPILAR);
          yield* escrever("catalogo/contribuidores.yaml", contribuidoresYaml);
          yield* escrever("catalogo/tarefas/conferir.yaml", tarefaYaml("conferir", "{ modulo: revisao-ppc }"));
          yield* git("add", ".");
          yield* git("commit", "-q", "-m", "x");
          const ambiente = Configuracao.layerAmbiente({
            HOME: "/home/falso",
            SIMPLIFICA_MINISIGN_CHAVE: path.join(pastaChave, "simplifica-fabrica.key"),
            SIMPLIFICA_MINISIGN_SENHA: SENHA,
          });
          const rodar = (...args: string[]) =>
            rodarFabrica(repo)(args).pipe(capturarSaida([]), Effect.provide(ambiente));
          const canal = (...args: string[]) => rodar("canal", ...args).pipe(Effect.flip);
          const ensaio = path.join(repo, "tmp", "fabrica", "ensaio");
          const bases = path.join(ensaio, "bases");

          yield* rodar("canal", "--versao", "2026.11.20", "--primeira-publicacao");
          // O publicado: o manifesto que saiu, com a assinatura, fora da pasta da fábrica.
          const publicado = path.join(yield* pastaTemporaria, "beta.json");
          yield* fs.copyFile(path.join(ensaio, "beta-2026.11.20", "beta.json"), publicado);
          yield* fs.copyFile(path.join(ensaio, "beta-2026.11.20", "beta.json.minisig"), `${publicado}.minisig`);

          // --primeira-publicacao não vai com o manifesto publicado.
          expect(
            yield* canal("--versao", "2026.11.21", "--primeira-publicacao", "--manifesto-publicado", publicado),
          ).toMatchObject({ _tag: "PrimeiraPublicacaoRecusada", motivo: "com-manifesto-publicado" });

          // A versão nova é estritamente maior que a publicada.
          const igual = yield* canal("--versao", "2026.11.20", "--manifesto-publicado", publicado, "--mesmas-fontes");
          expect(igual).toMatchObject({ _tag: "ConferenciaRecusada", conferencia: "publicado" });
          expect(igual.message).toContain("não é maior que a 2026.11.20");

          // Um registro local malformado (versão fora do padrão) é recusado, dizendo o arquivo.
          yield* fs.writeFileString(
            path.join(bases, "2026.11.19.json"),
            JSON.stringify({ versao: "lixo", commit: "abc", skills: [] }),
          );
          const malformado = yield* canal(
            "--versao",
            "2026.11.21",
            "--manifesto-publicado",
            publicado,
            "--mesmas-fontes",
          );
          expect(malformado).toMatchObject({ _tag: "EtapaFalhou" });
          expect(malformado.message).toContain("tmp/fabrica/ensaio/bases/2026.11.19.json");
          yield* fs.remove(path.join(bases, "2026.11.19.json"));

          // Um commit que não descende do publicado (o histórico reescrito) é recusado.
          yield* git("commit", "-q", "--amend", "-m", "reescrito");
          const fora = yield* canal("--versao", "2026.11.21", "--manifesto-publicado", publicado, "--mesmas-fontes");
          expect(fora).toMatchObject({ _tag: "ConferenciaRecusada", conferencia: "publicado" });
          expect(fora.message).toContain("não descende");

          // A data do commit no futuro (relógio adiantado) é recusada antes de tudo.
          yield* Git.executar(
            ["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "--allow-empty", "-m", "futuro"],
            {
              cwd: repo,
              env: { GIT_COMMITTER_DATE: "2099-01-01T00:00:00Z" },
            },
          );
          const futuro = yield* canal("--versao", "2026.11.21", "--manifesto-publicado", publicado, "--mesmas-fontes");
          expect(futuro).toMatchObject({ _tag: "ConferenciaRecusada", conferencia: "data" });
          expect(futuro.message).toContain("está no futuro");

          // O commit publicado que não está no clone: mensagem clara, sem pular a conferência.
          const manifesto = JSON.parse(yield* fs.readFileString(publicado)) as Manifesto;
          expect(
            yield* Effect.flip(conferirDescendencia({ ...manifesto, commit: "0123456789abcdef" }, "HEAD", repo)),
          ).toMatchObject({ _tag: "CommitPublicadoAusente", commit: "0123456789abcdef" });
        }),
      ).pipe(Effect.provide(servicos)),
  );

  it.live("--repositorio: baixa sempre; a primeira publicação só com o canal vazio; o arquivo dado é o publicado", () =>
    Effect.scoped(
      Effect.gen(function* () {
        const path = yield* Path.Path;
        const c = yield* Effect.promise(cenario);
        yield* Effect.addFinalizer(() => Effect.promise(() => c.fechar()));
        c.publicar({ versao: "2026.11.13" });
        const arquivo = path.join(c.raiz, "servido", "beta", "beta.json");
        const base = {
          arquivo: Option.none<string>(),
          url: Option.some(`${c.servidor.url}beta/beta.json`),
          primeiraPublicacao: false,
          chaves: [c.chave],
          canal: "beta" as const,
        };
        expect(yield* Effect.flip(manifestoPublicado({ ...base, primeiraPublicacao: true }))).toMatchObject({
          _tag: "PrimeiraPublicacaoRecusada",
          motivo: "canal-publicado",
          detalhe: "2026.11.13",
        });
        const vazio = { ...base, canal: "estavel" as const, url: Option.some(`${c.servidor.url}estavel/estavel.json`) };
        expect(yield* manifestoPublicado({ ...vazio, primeiraPublicacao: true })).toEqual(Option.none());
        // O arquivo dado e o baixado: o mesmo passa; outro, ou com o canal vazio, não.
        expect(Option.getOrThrow(yield* manifestoPublicado({ ...base, arquivo: Option.some(arquivo) })).versao).toBe(
          "2026.11.13",
        );
        // Outro manifesto do beta, bem assinado, fora do lugar publicado.
        yield* Effect.sync(() => c.publicar({ versao: "2026.11.14", pastaCanal: "estavel" }));
        expect(
          yield* Effect.flip(
            manifestoPublicado({ ...base, arquivo: Option.some(path.join(c.raiz, "servido", "estavel", "beta.json")) }),
          ),
        ).toMatchObject({ _tag: "ManifestoPublicadoDiferente", motivo: "outro", versaoPublicada: "2026.11.13" });
        expect(
          yield* Effect.flip(
            manifestoPublicado({
              ...base,
              url: Option.some(`${c.servidor.url}vazio/beta.json`),
              arquivo: Option.some(arquivo),
            }),
          ),
        ).toMatchObject({ _tag: "ManifestoPublicadoDiferente", motivo: "canal-vazio" });
        // O manifesto no ar sem a assinatura (404 só do .minisig) não é canal vazio: é erro.
        yield* (yield* FileSystem.FileSystem).remove(path.join(c.raiz, "servido", "beta", "beta.json.minisig"));
        expect(yield* Effect.flip(manifestoPublicado({ ...base, primeiraPublicacao: true }))).toMatchObject({
          _tag: "EtapaFalhou",
          etapa: "baixar o manifesto publicado e a assinatura dele",
        });
      }),
    ).pipe(Effect.provide(servicos)),
  );

  it.live("para publicar: só da origin/main e com chave do app; o ensaio não interfere; a promoção segue o canal", () =>
    Effect.scoped(
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const repo = yield* pastaTemporaria;
        const pastaChave = path.join(yield* pastaTemporaria, "chave");
        yield* gerarChave(pastaChave, repo, CUSTO_DE_TESTE).pipe(capturarSaida([]));
        const arquivoChave = path.join(pastaChave, "simplifica-fabrica.key");
        const doApp = yield* fs.readFileString(path.join(pastaChave, "simplifica-fabrica.pub"));
        const c = yield* cenarioAberto;
        const git = (...args: string[]) =>
          Git.executar(["-c", "user.name=t", "-c", "user.email=t@t", ...args], { cwd: repo });
        yield* git("init", "-q");
        const fontes = {
          "base-conhecimento/novidades.yaml": "versoes: []\n",
          [ENTRADA_COMPILAR]: COMPILAR,
          "catalogo/contribuidores.yaml": contribuidoresYaml,
          "catalogo/tarefas/conferir.yaml": tarefaYaml("conferir", "{ modulo: revisao-ppc }"),
        };
        for (const [caminho, texto] of Object.entries(fontes)) {
          yield* fs.makeDirectory(path.dirname(path.join(repo, caminho)), { recursive: true });
          yield* fs.writeFileString(path.join(repo, caminho), texto);
        }
        yield* git("add", ".");
        yield* git("commit", "-q", "-m", "na main");
        const rodar = (chavesPublicas: ReadonlyArray<string>, args: ReadonlyArray<string>, chave = arquivoChave) =>
          rodarFabrica(repo, { chavesPublicas, feed: () => c.feed })(args).pipe(
            capturarSaida([]),
            Effect.provide(
              Configuracao.layerAmbiente({
                HOME: "/home/falso",
                SIMPLIFICA_MINISIGN_CHAVE: chave,
                SIMPLIFICA_MINISIGN_SENHA: SENHA,
              }),
            ),
          );
        const paraPublicar = ["--repositorio", "dono/repo"];
        const canal = (chavesPublicas: ReadonlyArray<string>, args: ReadonlyArray<string>, chave = arquivoChave) =>
          rodar(chavesPublicas, ["canal", "--versao", "2026.11.20", "--primeira-publicacao", ...args], chave);

        const semMain = yield* Effect.flip(canal([doApp], paraPublicar));
        expect(semMain).toMatchObject({ _tag: "ConferenciaRecusada", conferencia: "main" });
        expect(semMain.message).toContain("git fetch");

        yield* git("update-ref", "refs/remotes/origin/main", "HEAD");
        yield* git("commit", "-q", "--allow-empty", "-m", "só na branch");
        const naBranch = yield* Effect.flip(canal([doApp], paraPublicar));
        expect(naBranch).toMatchObject({ _tag: "ConferenciaRecusada", conferencia: "main" });
        expect(naBranch.message).toContain("não está na origin/main");

        // O commit na main, mesmo com a origin/main já à frente: passa. A chave de fora da política, não.
        yield* git("update-ref", "refs/remotes/origin/main", "HEAD");
        yield* git("reset", "-q", "--hard", "HEAD~1");
        for (const politica of [[], [escreverChavePublica(gerarChaves())]]) {
          expect(yield* Effect.flip(canal(politica, paraPublicar))).toMatchObject({
            _tag: "ChaveIndisponivel",
            motivo: "fora-da-politica",
          });
        }
        // Um arquivo de chave ilegível é erro com a etapa, não defeito.
        const vazia = path.join(pastaChave, "vazia.key");
        yield* fs.writeFileString(vazia, "");
        expect(yield* Effect.flip(canal([doApp], [], vazia))).toMatchObject({
          _tag: "EtapaFalhou",
          etapa: "ler a chave secreta",
        });

        // Um ensaio das mesmas fontes fica à parte: o publicar não o acha, e a primeira publicação sai igual.
        yield* canal([], []);
        const publicar = rodarFabrica(repo, { chavesPublicas: [doApp] })([
          "publicar",
          "--versao",
          "2026.11.20",
          ...paraPublicar,
        ]).pipe(capturarSaida([]));
        expect(yield* Effect.flip(publicar)).toMatchObject({ _tag: "PreRequisitoAusente" });
        yield* canal([doApp], paraPublicar);
        yield* publicar;
        const saida = yield* fs.readDirectory(path.join(repo, "tmp", "fabrica", "beta-2026.11.20"));
        expect(saida.filter((nome) => nome.includes("patch"))).toEqual([]);

        // A promoção pede o repositório e se confere contra o canal de destino, que aqui começa vazio.
        const promover = ["promover", "--de", "beta", "--para", "estavel", "--versao", "2026.11.20"];
        expect(Exit.isFailure(yield* Effect.exit(rodar([doApp], [...promover, "--primeira-publicacao"])))).toBe(true);
        expect(yield* Effect.flip(rodar([doApp], [...promover, ...paraPublicar]))).toMatchObject({
          _tag: "SemManifestoPublicado",
        });
        yield* rodar([doApp], [...promover, ...paraPublicar, "--primeira-publicacao"]);
        const promovido = path.join(repo, "tmp", "fabrica", "estavel-2026.11.20");
        expect((yield* fs.readDirectory(promovido)).sort()).toEqual(["estavel.json", "estavel.json.minisig"]);
        yield* fs.copy(promovido, path.join(c.raiz, "servido", "estavel"));
        expect(yield* Effect.flip(rodar([doApp], [...promover, ...paraPublicar]))).toMatchObject({
          _tag: "EtapaFalhou",
          cause: { message: expect.stringContaining("não é maior que a 2026.11.20") },
        });

        // O estável só se publica depois da promoção, e a mensagem diz o comando certo.
        const semPromocao = yield* Effect.flip(
          rodar([doApp], ["publicar", "--canal", "estavel", "--versao", "2026.11.21", ...paraPublicar]),
        );
        expect(semPromocao.message).toContain("pnpm fabrica promover --de beta --para estavel --versao 2026.11.21");
      }),
    ).pipe(Effect.provide(servicos)),
  );
});
