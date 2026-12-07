/**
 * Temas da revisão de PPC, alinhados aos 12 `TEMAS_UI` do `kb` (11 temas locais por seção +
 * "Cruzamentos entre seções"), precedidos por "Antes de começar" na ordem 0 para a triagem.
 * A revisão prévia e a revisão com IA agrupam pelos mesmos temas.
 */
import { type EscopoFicha, TEMAS_UI, TEMAS_UI_LOCAIS, type TemaUi } from "@simplifica-if/kb/revisao-ppc/constantes";

export type TemaRevisao = {
  readonly id: "antes_de_comecar" | TemaUi;
  readonly titulo: string;
};

/** Ordem da triagem inicial ("Antes de começar"). */
export const ORDEM_ANTES_DE_COMECAR = 0;

/** Ordem do bloco de critérios transversais ("Cruzamentos entre seções"). */
export const ORDEM_CRUZAMENTOS = TEMAS_UI_LOCAIS.length + 1;

/**
 * Lista ordenada de temas da revisão:
 * - `0`: "Antes de começar" (triagem)
 * - `1..11`: os 11 temas locais de `TEMAS_UI_LOCAIS`
 * - `12`: "Cruzamentos entre seções" (`ORDEM_CRUZAMENTOS`)
 */
export const TEMAS: readonly TemaRevisao[] = [{ id: "antes_de_comecar", titulo: "Antes de começar" }, ...TEMAS_UI];

const ORDEM_POR_ID = new Map<string, number>(TEMAS.map((t, i) => [t.id, i]));

/** Ordem (índice em `TEMAS`, de 1 a 12) de um `tema_ui` (`TEMAS_UI`); desconhecido fica em cruzamentos (12). */
export function ordemDoTemaUi(temaUi: string): number {
  const ordem = ORDEM_POR_ID.get(temaUi);
  return ordem !== undefined && ordem > ORDEM_ANTES_DE_COMECAR ? ordem : ORDEM_CRUZAMENTOS;
}

/** Ordem (índice em `TEMAS`) de uma ficha a partir do seu `escopo`. */
export function ordemDoEscopo(escopo: EscopoFicha): number {
  return escopo.tipo === "transversal" ? ORDEM_CRUZAMENTOS : ordemDoTemaUi(escopo.tema_ui);
}

/** Título do tema pela ordem (índice em `TEMAS`); fora da faixa devolve "Cruzamentos entre seções". */
export function tituloDoTema(ordem: number): string {
  return TEMAS[ordem]?.titulo ?? TEMAS[ORDEM_CRUZAMENTOS]!.titulo;
}

/**
 * Ordem (índice em `TEMAS`) a partir de IDs de tópicos/temas da ficha (`topicos.json`). Ficha sem
 * tema conhecido fica em "Cruzamentos entre seções" (`ORDEM_CRUZAMENTOS`).
 */
export function ordemDoTema(topicos: readonly string[]): number {
  for (const t of topicos) {
    const ordem = ORDEM_POR_ID.get(t);
    if (ordem !== undefined && ordem > ORDEM_ANTES_DE_COMECAR) return ordem;
  }
  return ORDEM_CRUZAMENTOS;
}
