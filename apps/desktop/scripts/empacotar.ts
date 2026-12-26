// @effect-diagnostics nodeBuiltinImport:off -- script de empacotamento, sem runtime Effect
/**
 * O instalador local do app, com o electron-builder (a configuração segue o `createBuildConfig` do
 * `scripts/build-desktop-artifact.ts` do T3, reduzida): constrói os bundles (`construir.ts`), copia a
 * base e empacota. Sem `--assinar`, o pacote sai sem assinatura.
 *
 *   node scripts/empacotar.ts                 # a plataforma desta máquina (macOS: dmg e zip; Windows: NSIS)
 *   node scripts/empacotar.ts --dir           # só o app desempacotado (dist/pacotes/mac-arm64/Simplifica IF.app)
 *   node scripts/empacotar.ts --win           # Windows (NSIS por usuário), a partir de outra máquina
 *   node scripts/empacotar.ts --sem-web       # não constrói o apps/web (usa o build que houver)
 *   node scripts/empacotar.ts --base-dev      # build local: aceita a base de desenvolvimento (dev-<hash>)
 *   node scripts/empacotar.ts --assinar       # macOS: assina com o Developer ID e notariza na Apple
 *
 * A base empacotada é o `kb.sqlite` de `SIMPLIFICA_KB` ou do `tmp/kb.sqlite` (`pnpm kb:compilar`). Ela
 * precisa ter versão publicada (`AAAA.MM.DD`, a da fábrica): a de desenvolvimento perde para qualquer
 * baixada e não faz patch, e só entra com `--base-dev`, num instalador que não se distribui: o nome dele
 * leva `teste`, e a fábrica não o publica. Com a base da fábrica, o instalador do macOS exige `--assinar`.
 *
 * `--assinar` pede o certificado "Developer ID Application" nas Chaves e o acesso à notarização guardado
 * por `xcrun notarytool store-credentials simplifica-if` (outro nome: `APPLE_KEYCHAIN_PROFILE`).
 */
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeModule from "node:module";
import * as NodePath from "node:path";
import * as NodeUtil from "node:util";
import { lerInfoBanco } from "@simplifica-if/atualizacao/local";
import { ehVersaoDev } from "@simplifica-if/atualizacao/manifesto";
import { ATUALIZACAO_FABRICA } from "@simplifica-if/motor/politica-atualizacao";
import { build, type Configuration, Platform } from "electron-builder";
import { ID_DO_APP } from "../src/avisos.ts";
import { construir, DIST, DIST_RECURSOS, PACOTE, RAIZ } from "./construir.ts";

export const NOME_PRODUTO = "Simplifica IF";

/** O perfil do `notarytool` nas Chaves, se `APPLE_KEYCHAIN_PROFILE` não disser outro. */
const PERFIL_NOTARIZACAO = "simplifica-if";

/** As exceções do app ao hardened runtime. Absoluto: o `codesign` roda na pasta de quem chamou o script. */
const PERMISSOES_MAC = NodePath.join(PACOTE, "recursos", "entitlements.mac.plist");

const versaoElectron = (): string => {
  const requerer = NodeModule.createRequire(NodePath.join(PACOTE, "package.json"));
  return (JSON.parse(NodeFS.readFileSync(requerer.resolve("electron/package.json"), "utf-8")) as { version: string })
    .version;
};

/**
 * A configuração do electron-builder (a publicação é da fábrica). `assinar` só vale para o macOS, e
 * `aoAssinar` recebe o `.app` já assinado e notarizado, antes de ele entrar no dmg e no zip.
 */
export function configuracaoBuilder(opcoes: {
  readonly dir: boolean;
  readonly assinar: boolean;
  readonly baseDev: boolean;
  readonly aoAssinar?: (app: string) => void;
}): Configuration {
  // A fábrica publica pelo nome (`instaladorPublicavel`, em `scripts/fabrica_atualizacao.ts`).
  const nomeArquivo = opcoes.baseDev ? "Simplifica-IF-teste" : "Simplifica-IF";
  return {
    appId: ID_DO_APP,
    productName: NOME_PRODUTO,
    artifactName: `${nomeArquivo}-\${version}-\${arch}.\${ext}`,
    electronVersion: versaoElectron(),
    // Como o T3 (`DESKTOP_ELECTRON_LANGUAGES`), só as línguas usadas: o pt-BR e o en-US, que o Chromium
    // exige como reserva. O app só fala português (M1.14): `main.ts` põe o Chromium em pt-BR, e o
    // `afterPack` deixa o pacote do macOS declarar só o pt-BR.
    electronLanguages: ["pt-BR", "en-US"],
    directories: { app: "dist/app", output: "dist/pacotes", buildResources: "recursos" },
    files: ["**/*", "!**/*.map"],
    asar: true,
    // O servidor roda fora do asar (o Electron como Node, com módulos ES e o `node_modules/undici`
    // ao lado), e a base precisa ser um arquivo de verdade para o SQLite.
    extraResources: [
      // O `node_modules` (o `undici`) o electron-builder não copia aqui: vai no `afterPack`.
      { from: "dist/recursos/servidor", to: "servidor", filter: ["**/*", "!**/*.map"] },
      { from: "dist/recursos/base", to: "base", filter: ["kb.sqlite"] },
      // Só o que o build copiou (`skills.ts`): as skills do app e os arquivos listados no manifesto.
      { from: "dist/recursos/skills", to: "skills" },
      // Os manifestos de tarefa que o build copiou (`tarefas.ts`): o catálogo do Início.
      { from: "dist/recursos/tarefas", to: "tarefas" },
      // A licença do app e a dos pacotes de terceiros dentro dos bundles (`licencas.ts`).
      { from: "dist/recursos/LICENCAS.md", to: "LICENCAS.md" },
    ],
    afterPack: async (contexto) => {
      if (contexto.electronPlatformName === "darwin") {
        deixarSoPortugues(
          NodePath.join(
            contexto.appOutDir,
            `${contexto.packager.appInfo.productFilename}.app`,
            "Contents",
            "Resources",
          ),
        );
      }
      const recursos =
        contexto.electronPlatformName === "darwin"
          ? NodePath.join(
              contexto.appOutDir,
              `${contexto.packager.appInfo.productFilename}.app`,
              "Contents",
              "Resources",
            )
          : NodePath.join(contexto.appOutDir, "resources");
      NodeFS.cpSync(
        NodePath.join(DIST_RECURSOS, "servidor", "node_modules"),
        NodePath.join(recursos, "servidor", "node_modules"),
        { recursive: true },
      );
    },
    afterSign: (contexto) => {
      opcoes.aoAssinar?.(NodePath.join(contexto.appOutDir, `${contexto.packager.appInfo.productFilename}.app`));
    },
    // Faz o build gerar o `latest.yml` e o `latest-mac.yml`, que a fábrica publica, e o `app-update.yml`, de
    // que o `electron-updater` tira a pasta de downloads. O endereço em uso é o que o app põe em cada
    // procura (`src/atualizadorEletron.ts`), e o electron-builder não publica nada (`generic`).
    publish: {
      provider: "generic",
      url: (ATUALIZACAO_FABRICA.feed ?? "https://sem-feed.invalid/").replaceAll("{canal}", ATUALIZACAO_FABRICA.canal),
      channel: "latest",
    },
    // Tudo vai nos bundles: nada a instalar nem a recompilar.
    npmRebuild: false,
    nodeGypRebuild: false,
    mac: {
      target: opcoes.dir ? ["dir"] : ["dmg", "zip"],
      icon: "icone.icns",
      category: "public.app-category.education",
      // Sem `identity`, o electron-builder procura o Developer ID nas Chaves; `null` desliga a assinatura.
      ...(opcoes.assinar ? { forceCodeSigning: true } : { identity: null }),
      // A notarização exige o hardened runtime. Os processos auxiliares levam as mesmas permissões: sem
      // `entitlementsInherit`, o electron-builder usa as do modelo dele, mais largas.
      hardenedRuntime: opcoes.assinar,
      entitlements: PERMISSOES_MAC,
      entitlementsInherit: PERMISSOES_MAC,
      notarize: opcoes.assinar,
      // A língua do pacote (M1.14): com ela e só o `pt_BR.lproj`, o macOS mostra em português o que é
      // dele (Cancelar e Abrir nos diálogos, Ditado e Emoji no menu Editar, "Versão" no painel Sobre).
      extendInfo: { CFBundleDevelopmentRegion: "pt-BR" },
    },
    dmg: {
      title: "${productName} ${version}",
      contents: [
        { x: 166, y: 214, type: "file" },
        { x: 474, y: 214, type: "link", path: "/Applications" },
      ],
    },
    win: {
      // x64, a máquina comum dos servidores (o arm64 do Windows fica para depois).
      target: [{ target: opcoes.dir ? "dir" : "nsis", arch: ["x64"] }],
      icon: "icone.ico",
    },
    nsis: {
      // Por usuário, sem pedir administrador.
      oneClick: true,
      perMachine: false,
      shortcutName: NOME_PRODUTO,
      uninstallDisplayName: NOME_PRODUTO,
      artifactName: `${nomeArquivo}-\${version}-\${arch}-instalador.\${ext}`,
      // O instalador e o desinstalador em português (M1.14), sem a escolha de língua: com
      // `multiLanguageInstaller: false`, o electron-builder ignora a lista e usa só o inglês.
      language: "1046",
      installerLanguages: ["pt_BR"],
      multiLanguageInstaller: true,
    },
  };
}

/**
 * Tira do pacote do macOS as pastas `*.lproj` vazias que só declaram línguas (as do Electron, em
 * `Contents/Resources`), menos a do pt-BR. Os `locale.pak` do Chromium ficam no framework, que o
 * `electronLanguages` já filtra; aqui é só a declaração que o macOS lê para escolher a língua dos
 * textos do sistema. Pasta com arquivo dentro fica.
 */
export function deixarSoPortugues(recursos: string): ReadonlyArray<string> {
  const retiradas: Array<string> = [];
  for (const nome of NodeFS.readdirSync(recursos)) {
    if (!nome.endsWith(".lproj") || nome === "pt_BR.lproj") continue;
    const pasta = NodePath.join(recursos, nome);
    if (NodeFS.readdirSync(pasta).length > 0) continue;
    NodeFS.rmdirSync(pasta);
    retiradas.push(nome);
  }
  if (!NodeFS.existsSync(NodePath.join(recursos, "pt_BR.lproj")))
    NodeFS.mkdirSync(NodePath.join(recursos, "pt_BR.lproj"));
  return retiradas;
}

/**
 * O problema da base que vai no instalador, ou `undefined`: sem versão legível, ou de desenvolvimento
 * (`dev-<hash>`) sem `baseDev` (o build local, que não se distribui).
 */
export function problemaBaseEmpacotada(origem: string, baseDev: boolean): string | undefined {
  const versao = lerInfoBanco(origem)?.versao;
  if (versao === undefined) return `a base ${origem} não tem versão legível no meta`;
  if (ehVersaoDev(versao) && !baseDev) {
    return (
      `a base ${origem} é de desenvolvimento (${versao}): o instalador distribuído leva uma base da fábrica ` +
      "(SIMPLIFICA_KB=tmp/fabrica/bases/<versao>.sqlite); para um build local, --base-dev"
    );
  }
  return undefined;
}

/**
 * O problema das opções, ou `undefined`. O instalador do macOS com a base da fábrica é o que se
 * distribui, e sem assinatura o macOS o bloqueia em quem baixa.
 */
export function problemaOpcoes(opcoes: {
  readonly mac: boolean;
  readonly win: boolean;
  readonly dir: boolean;
  readonly baseDev: boolean;
  readonly assinar: boolean;
  /** O feed da política de fábrica. */
  readonly feed: string | null;
}): string | undefined {
  if (!opcoes.dir && !opcoes.baseDev && opcoes.feed === null) {
    return "sem o feed na política (packages/motor/src/politica-atualizacao.ts), quem instalar nunca recebe outra versão";
  }
  if (opcoes.assinar && (!opcoes.mac || opcoes.win)) {
    return "--assinar só vale para o pacote do macOS (o do Windows ainda sai sem assinatura)";
  }
  if (opcoes.mac && opcoes.win && !opcoes.dir && !opcoes.baseDev) {
    return "com a base da fábrica, empacote um sistema por vez: --mac --assinar e, depois, --win";
  }
  if (opcoes.mac && !opcoes.dir && !opcoes.baseDev && !opcoes.assinar) {
    return "o instalador do macOS com a base da fábrica se distribui assinado: use --assinar (ou --dir, só o app)";
  }
  return undefined;
}

/**
 * Apaga de `pasta` os instaladores e o `latest*.yml` de builds anteriores dos sistemas pedidos: a
 * fábrica publica pelo nome, e um build que falhasse deixaria os antigos no lugar dos novos. Os do outro
 * sistema ficam, porque os dois se publicam juntos.
 */
export function apagarInstaladoresAntigos(
  pasta: string,
  sistemas: { readonly mac: boolean; readonly win: boolean },
): void {
  if (!NodeFS.existsSync(pasta)) return;
  for (const nome of NodeFS.readdirSync(pasta)) {
    const doMac = /^Simplifica-IF-.+\.(dmg|zip)(\.blockmap)?$/.test(nome) || nome === "latest-mac.yml";
    const doWindows = /^Simplifica-IF-.+\.exe(\.blockmap)?$/.test(nome) || nome === "latest.yml";
    if ((sistemas.mac && doMac) || (sistemas.win && doWindows)) NodeFS.rmSync(NodePath.join(pasta, nome));
  }
}

/** Roda uma ferramenta do sistema; devolve se deu certo e o que ela escreveu. */
function rodar(comando: string, argumentos: ReadonlyArray<string>): { readonly ok: boolean; readonly saida: string } {
  const r = NodeChildProcess.spawnSync(comando, argumentos, { encoding: "utf-8" });
  return { ok: r.status === 0, saida: `${r.stdout ?? ""}${r.stderr ?? ""}${r.error?.message ?? ""}`.trim() };
}

/** O que faria o electron-builder usar outra conta ou outro certificado que não os conferidos aqui. */
const VARIAVEIS_DE_ASSINATURA = [
  "APPLE_ID",
  "APPLE_APP_SPECIFIC_PASSWORD",
  "APPLE_TEAM_ID",
  "APPLE_API_KEY",
  "APPLE_API_KEY_ID",
  "APPLE_API_ISSUER",
  "APPLE_KEYCHAIN",
  "CSC_LINK",
  "CSC_NAME",
  "CSC_KEYCHAIN",
  "CSC_IDENTITY_AUTO_DISCOVERY",
];

/**
 * Prepara a assinatura e a notarização, antes do build demorado. O electron-builder só avisa quando
 * falta o acesso à notarização, e entregaria um app que o macOS bloqueia: aqui a falta é erro.
 */
function prepararAssinatura(): void {
  const identidades = rodar("security", ["find-identity", "-v", "-p", "codesigning"]);
  if (!identidades.saida.includes('"Developer ID Application: ')) {
    throw new Error('--assinar: não há certificado "Developer ID Application" válido nas Chaves');
  }
  const perfil = process.env.APPLE_KEYCHAIN_PROFILE?.trim() || PERFIL_NOTARIZACAO;
  const acesso = rodar("xcrun", ["notarytool", "history", "--keychain-profile", perfil]);
  if (!acesso.ok) {
    throw new Error(
      `--assinar: o perfil de notarização "${perfil}" não funcionou ` +
        `(crie com \`xcrun notarytool store-credentials ${perfil}\`):\n${acesso.saida}`,
    );
  }
  for (const variavel of VARIAVEIS_DE_ASSINATURA) delete process.env[variavel];
  process.env.APPLE_KEYCHAIN_PROFILE = perfil;
  // Num ambiente que parece de PR, o electron-builder pularia a assinatura com só um aviso.
  process.env.CSC_FOR_PULL_REQUEST = "true";
}

/** Confere o app como o macOS de quem baixa: a assinatura inteira, o tíquete da Apple e o Gatekeeper. */
function conferirAssinatura(app: string): void {
  const conferencias: ReadonlyArray<readonly [string, ReadonlyArray<string>]> = [
    ["codesign", ["--verify", "--deep", "--strict", app]],
    ["xcrun", ["stapler", "validate", app]],
    ["spctl", ["--assess", "--type", "execute", "--verbose", app]],
  ];
  for (const [comando, argumentos] of conferencias) {
    const r = rodar(comando, argumentos);
    if (!r.ok) throw new Error(`o app assinado não passou em \`${comando} ${argumentos[0]}\`:\n${r.saida}`);
  }
}

/**
 * O caminho da base: `SIMPLIFICA_KB`, relativo à pasta de quem chamou o pnpm (`INIT_CWD`; o `--filter` roda
 * o script em `apps/desktop`), ou o `tmp/kb.sqlite` do checkout.
 */
export function caminhoDaBase(ambiente: Readonly<Record<string, string | undefined>>): string {
  const pedida = ambiente.SIMPLIFICA_KB?.trim();
  if (!pedida) return NodePath.join(RAIZ, "tmp", "kb.sqlite");
  return NodePath.resolve(ambiente.INIT_CWD ?? process.cwd(), pedida);
}

/** A base que vai no instalador, conferida (`problemaBaseEmpacotada`). */
function baseConferida(baseDev: boolean): string {
  const origem = caminhoDaBase(process.env);
  if (!NodeFS.existsSync(origem)) {
    throw new Error(`sem a base em ${origem}: rode \`pnpm kb:compilar\` ou passe SIMPLIFICA_KB`);
  }
  const problema = problemaBaseEmpacotada(origem, baseDev);
  if (problema !== undefined) throw new Error(problema);
  return origem;
}

function copiarBase(origem: string): void {
  const destino = NodePath.join(DIST_RECURSOS, "base", "kb.sqlite");
  NodeFS.mkdirSync(NodePath.dirname(destino), { recursive: true });
  NodeFS.copyFileSync(origem, destino);
}

if (import.meta.main) {
  const { values } = NodeUtil.parseArgs({
    options: {
      dir: { type: "boolean" },
      mac: { type: "boolean" },
      win: { type: "boolean" },
      "sem-web": { type: "boolean" },
      "base-dev": { type: "boolean" },
      assinar: { type: "boolean" },
    },
  });
  const assinar = values.assinar === true;
  const baseDev = values["base-dev"] === true;
  const dir = values.dir === true;
  const win = values.win === true;
  const mac = values.mac === true || (!win && process.platform === "darwin");
  // Antes do build demorado: opções e base recusadas param logo.
  const problema = problemaOpcoes({ mac, win, dir, baseDev, assinar, feed: ATUALIZACAO_FABRICA.feed });
  if (problema !== undefined) throw new Error(problema);
  const base = baseConferida(baseDev);
  if (assinar) prepararAssinatura();
  apagarInstaladoresAntigos(NodePath.join(DIST, "pacotes"), { mac, win: win || process.platform === "win32" });
  await construir({ soProcessoPrincipal: false, web: values["sem-web"] !== true });
  copiarBase(base);
  const plataformas = [...(values.mac ? [Platform.MAC] : []), ...(values.win ? [Platform.WINDOWS] : [])];
  const alvos = (plataformas.length > 0 ? plataformas : [Platform.current()]).map((plataforma) =>
    plataforma.createTarget(),
  );
  const artefatos = [];
  let conferido = false;
  const aoAssinar = (app: string) => {
    conferirAssinatura(app);
    conferido = true;
  };
  for (const alvo of alvos) {
    artefatos.push(
      ...(await build({
        projectDir: PACOTE,
        targets: alvo,
        config: configuracaoBuilder({ dir, assinar, baseDev, ...(assinar ? { aoAssinar } : {}) }),
      })),
    );
  }
  if (assinar) {
    if (!conferido) throw new Error("--assinar: o electron-builder não assinou o app");
    process.stderr.write("app assinado, notarizado e aceito pelo Gatekeeper\n");
  }
  process.stderr.write(
    `pacotes em ${NodePath.relative(RAIZ, NodePath.join(DIST, "pacotes"))}\n${artefatos.map((a) => `  ${a}`).join("\n")}\n`,
  );
}
