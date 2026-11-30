/**
 * Para onde leva uma conversa que nasceu de outra tela (`OrigemConversa`): à rota da origem, com o parâmetro
 * `conversa=<id>`, que pede à tela da origem que abra a conversa no painel. O núcleo não conhece a rota:
 * só acrescenta o parâmetro. Sem origem, com a origem que deixou de existir ou com uma rota que não é do app,
 * a conversa abre em `/conversa?id=…`. Funções puras.
 */
import type { OrigemConversa } from "@simplifica-if/contratos-app";

/** O parâmetro de busca com que a rota da origem recebe a conversa a abrir; dura só até a tela o ler. */
export const BUSCA_CONVERSA = "conversa";

/** Só para ler a rota relativa; nunca sai do resultado. */
const BASE = "http://simplifica.invalid";

/**
 * A rota da origem da conversa, pedindo que ela abra lá; `undefined` sem origem, sem rota ou com uma rota
 * que não é do app (vazia, externa, inválida).
 */
export function rotaDaOrigem(conversa: {
  readonly id: string;
  readonly origem?: OrigemConversa | undefined;
}): string | undefined {
  const rota = conversa.origem?.rota;
  if (rota == null || !rota.startsWith("/") || rota.startsWith("//")) return undefined;
  let url: URL;
  try {
    url = new URL(rota, BASE);
  } catch {
    return undefined;
  }
  if (url.origin !== BASE) return undefined;
  url.searchParams.set(BUSCA_CONVERSA, conversa.id);
  return `${url.pathname}${url.search}${url.hash}`;
}
