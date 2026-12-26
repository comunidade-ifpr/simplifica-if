/**
 * Hospedagem (decidida em 16/11/2026): **GitHub Releases do próprio repositório**, que é
 * público. O app só usa links diretos de download, nunca a API do GitHub: a API sem login tem limite
 * de 60 consultas por hora por IP, e num campus muitos computadores saem pelo mesmo IP. Os links
 * `releases/download/...` redirecionam para o CDN e não contam nesse limite.
 *
 * Layout dos releases:
 *
 * | Release (tag) | Conteúdo | Muda |
 * |---|---|---|
 * | `canal-beta`, `canal-estavel` | `beta.json`, `latest-mac.yml` e `latest.yml`, cada um com o `.minisig` | a cada publicação (`--clobber`) |
 * | `base-<versao>` | `base-<versao>.sqlite.zst`, os patches, `skill-<nome>-<versao>.zst` | nunca (imutável) |
 * | `app-v<versao>` | os instaladores (`.dmg`, `.zip`, `.exe`, `.blockmap`) | nunca (imutável) |
 *
 * **Por que um release fixo por canal, e não `latest/download/`:** `latest` é um só para o repositório
 * (o último release não marcado como pré-lançamento), e há dois canais e três ritmos. Com a tag fixa,
 * a URL do manifesto de cada canal é estável e não depende de qual release foi criado por último; o
 * manifesto aponta para os pacotes no release imutável da versão por URL relativa
 * (`../base-2026.11.13/<arquivo>`), e o mesmo vale para o `latest-mac.yml` do `electron-updater`
 * (provider `generic`, não o `github`, que escolhe a versão pelas tags do repositório, onde as da base e as
 * dos canais se misturam às do app).
 */
import { parse, stringify } from "yaml";
import type { LugarDoAnuncio } from "./anuncio-app.ts";

export const TAG_CANAL = (canal: string) => `canal-${canal}`;
export const TAG_BASE = (versao: string) => `base-${versao}`;
export const TAG_APP = (versao: string) => `app-v${versao}`;

/** `dono/repo` do GitHub. */
export function validarRepositorio(repositorio: string): { dono: string; repo: string } {
  const partes = /^([A-Za-z0-9-]+)\/([A-Za-z0-9._-]+)$/.exec(repositorio.trim());
  if (partes === null) throw new Error(`repositório do GitHub inválido (esperava dono/repo): ${repositorio}`);
  return { dono: partes[1]!, repo: partes[2]! };
}

/** A base dos links diretos de download de um repositório. */
export const downloadsGitHub = (repositorio: string) => {
  const { dono, repo } = validarRepositorio(repositorio);
  return `https://github.com/${dono}/${repo}/releases/download/`;
};

/** O feed da política para um repositório: `https://github.com/<dono>/<repo>/releases/download/canal-{canal}/`. */
export const feedGitHub = (repositorio: string) => `${downloadsGitHub(repositorio)}${TAG_CANAL("{canal}")}/`;

/** `url` de um pacote da base no manifesto (relativa ao manifesto, no release do canal). */
export const urlPacoteBase = (versao: string) => (arquivo: string) => `../${TAG_BASE(versao)}/${arquivo}`;

/** `url` de um instalador no `latest-mac.yml` (relativa ao release do canal). */
export const urlInstalador = (versao: string, arquivo: string) => `../${TAG_APP(versao)}/${arquivo}`;

/**
 * O `latest-mac.yml` / `latest.yml` do electron-builder com os arquivos apontando para o release
 * imutável da versão (`../app-v<versao>/<arquivo>`), para ir ao release fixo do canal, e com o canal e o nome
 * do arquivo dentro, que a assinatura cobre (`anuncio-app.ts`). O `electron-updater` resolve a URL relativa ao
 * feed (`canal-beta/`), e o `sha512` continua o do arquivo: um instalador trocado no caminho é recusado por
 * ele. Só aceita arquivo que está em `instaladores` (os nomes que vão ao release): outro daria um link
 * quebrado a quem atualiza.
 */
export function reescreverLatestYml(
  texto: string,
  opcoes: LugarDoAnuncio & { readonly versao: string; readonly instaladores: ReadonlyArray<string> },
): string {
  const { versao, instaladores, canal, arquivo } = opcoes;
  const lido = parse(texto) as { version?: unknown; path?: unknown; files?: Array<{ url?: unknown }> };
  if (lido.version !== versao) throw new Error(`o yml é da versão ${String(lido.version)}, e a publicação, ${versao}`);
  const relativo = (nome: unknown) => {
    if (typeof nome !== "string" || nome.includes("/")) throw new Error(`arquivo inesperado no yml: ${String(nome)}`);
    if (!instaladores.includes(nome))
      throw new Error(`o yml cita ${nome}, que não está entre os instaladores a publicar: refaça o dist`);
    return urlInstalador(versao, nome);
  };
  return stringify({
    ...lido,
    canal,
    arquivo,
    files: (lido.files ?? []).map((item) => ({ ...item, url: relativo(item.url) })),
    ...(lido.path === undefined ? {} : { path: relativo(lido.path) }),
  });
}

/** Um anúncio já reescrito: de onde é, a versão e os instaladores que cita, com o sha512 (base64) de cada um. */
export interface AnuncioLido extends LugarDoAnuncio {
  readonly versao: string;
  readonly instaladores: ReadonlyArray<{ readonly nome: string; readonly sha512: string }>;
}

/** Lê um anúncio reescrito por `reescreverLatestYml`; recusa o que cita arquivo fora do release da versão dele. */
export function lerAnuncio(texto: string): AnuncioLido {
  const lido = (parse(texto) ?? {}) as Record<"version" | "canal" | "arquivo", unknown> & {
    readonly files?: ReadonlyArray<{ readonly url?: unknown; readonly sha512?: unknown }>;
  };
  const versao = String(lido.version);
  const instaladores = (lido.files ?? []).map(({ url, sha512 }) => {
    const nome = String(url).split("/").at(-1)!;
    if (url !== urlInstalador(versao, nome)) throw new Error(`arquivo inesperado no yml: ${String(url)}`);
    if (typeof sha512 !== "string") throw new Error(`o yml não traz o sha512 de ${nome}`);
    return { nome, sha512 };
  });
  if (instaladores.length === 0) throw new Error("o yml não cita nenhum instalador");
  return { versao, instaladores, canal: String(lido.canal), arquivo: String(lido.arquivo) };
}

/** Só a versão do anúncio que está no canal, de qualquer formato; `undefined` se não se lê (o envio pela metade). */
export function versaoAnunciada(texto: string): string | undefined {
  try {
    const { version } = parse(texto) as { readonly version?: unknown };
    return typeof version === "string" && /^\d+\.\d+\.\d+$/.test(version) ? version : undefined;
  } catch {
    return undefined;
  }
}
