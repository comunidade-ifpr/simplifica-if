/**
 * O anúncio de uma versão do app: o `latest-mac.yml` ou o `latest.yml` do canal, assinado pela fábrica com a
 * mesma chave do manifesto da base (`latest.yml.minisig`, ao lado). O app só procura, baixa e instala o que
 * um anúncio assinado diz: o sha512 de cada instalador está no texto que a assinatura cobre.
 *
 * O texto diz também de que `canal` e de que `arquivo` ele é. Sem isso, um anúncio de verdade serviria no
 * lugar de outro: o do beta no estável, ou o do macOS no Windows. O `electron-updater` ignora os dois campos,
 * e um app de antes da assinatura (até a 0.2.0) lê o mesmo arquivo sem ela.
 *
 * O processo principal do desktop importa este módulo: aqui não entram o Effect nem um leitor de YAML.
 */
import { assinar, type ChavePublica, type ChaveSecreta, verificar } from "./minisign.ts";

/** Os anúncios que um canal pode ter, um por sistema: os nomes que o `electron-updater` procura. */
export const ARQUIVOS_ANUNCIO = ["latest-mac.yml", "latest.yml"] as const;

/** De que canal e de que arquivo é um anúncio. */
export interface LugarDoAnuncio {
  readonly canal: string;
  /** Um de `ARQUIVOS_ANUNCIO`. */
  readonly arquivo: string;
}

/** O texto do `.minisig` de um anúncio (`reescreverLatestYml`, de `hospedagem.ts`). */
export const assinarAnuncio = (texto: string, versao: string, lugar: LugarDoAnuncio, chave: ChaveSecreta): string =>
  assinar(Buffer.from(texto, "utf8"), chave, `app ${versao} canal ${lugar.canal} ${lugar.arquivo}`);

/**
 * Confere a assinatura e, só depois, interpreta o texto e confere de onde ele é. Devolve o que
 * `interpretar` leu do texto conferido: quem chama não precisa (nem deve) ler o arquivo outra vez. Lança
 * `Error` com o motivo.
 */
export function conferirAnuncio<Lido>(
  opcoes: LugarDoAnuncio & {
    readonly texto: string;
    readonly assinatura: string;
    readonly chaves: ReadonlyArray<ChavePublica>;
    /** O leitor de YAML de quem chama. */
    readonly interpretar: (texto: string) => Lido;
  },
): Lido {
  const { arquivo, canal } = opcoes;
  try {
    verificar(Buffer.from(opcoes.texto, "utf8"), opcoes.assinatura, opcoes.chaves);
  } catch (causa) {
    throw new Error(`${arquivo} recusado: ${(causa as Error).message}`, { cause: causa });
  }
  const lido = opcoes.interpretar(opcoes.texto);
  const lugar = (lido ?? {}) as { readonly canal?: unknown; readonly arquivo?: unknown };
  if (lugar.canal !== canal) {
    throw new Error(`${arquivo} recusado: é do canal ${String(lugar.canal)}, e o pedido foi ${canal}`);
  }
  if (lugar.arquivo !== arquivo) {
    throw new Error(`${arquivo} recusado: o texto assinado é o do ${String(lugar.arquivo)}`);
  }
  return lido;
}
