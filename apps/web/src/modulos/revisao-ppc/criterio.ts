/**
 * Os textos da ficha de um critério (`FichaCriterio`), em linguagem de quem revisa: a criticidade, o escopo,
 * o modo de execução traduzido, o estado do critério neste PPC e o texto que vai à conversa ao lado na ficha
 * da pendência.
 */
import {
  DESCRICAO_CRITICIDADE,
  DESCRICAO_MODO_EXECUCAO,
  DESCRICAO_SUBTIPO_TRANSVERSAL,
  ehCriticidadeCriterio,
  type EstadoCriterio,
  type FichaCriterio,
  type ModoExecucao,
} from "@simplifica-if/contratos-app/modulos/revisao-ppc";

/** A criticidade da ficha (`bloqueante`, `obrigatorio`, `recomendado`) por extenso. */
export const nomeCriticidade = (criticidade: string): string =>
  ehCriticidadeCriterio(criticidade) ? DESCRICAO_CRITICIDADE[criticidade].rotulo : criticidade;

const ESTADOS: Readonly<Record<EstadoCriterio, string>> = {
  nao_atende: "para corrigir",
  a_conferir: "para conferir",
  atende: "em ordem",
  nao_se_aplica: "não se aplica",
  nao_lido: "ainda não lido",
};

/** O estado de um critério na régua, por extenso ("para corrigir", "em ordem"). */
export const nomeEstadoCriterio = (estado: EstadoCriterio): string => ESTADOS[estado];

/** O rótulo do modo de execução ("Híbrido" ou "IA"). */
export const nomeModoExecucao = (modo: ModoExecucao): string => DESCRICAO_MODO_EXECUCAO[modo].rotulo;

/** O escopo do critério em linguagem humana ("Local", "Cruzamento entre seções (consistência)", etc.). */
export function nomeEscopoCriterio(ficha: Pick<FichaCriterio, "escopo" | "subtipoTransversal">): string {
  if (ficha.escopo === "local") return "Local";
  if (ficha.subtipoTransversal !== null) {
    return `Cruzamento entre seções (${DESCRICAO_SUBTIPO_TRANSVERSAL[ficha.subtipoTransversal].rotulo.toLowerCase()})`;
  }
  return "Cruzamento entre seções";
}

/** "a, b e c". */
function emLista(itens: ReadonlyArray<string>): string {
  return itens.length <= 1 ? (itens[0] ?? "") : `${itens.slice(0, -1).join(", ")} e ${itens.at(-1)}`;
}

/**
 * Como o critério é conferido, em linguagem de quem revisa: traduz `modo` (`hibrido` | `ia`), `escopo`
 * (`local` | `transversal`) e `secoes` sem expor vocabulário interno da curadoria.
 */
export function comoConfere(ficha: Pick<FichaCriterio, "modo" | "escopo" | "secoes">): string {
  if (ficha.modo === "hibrido") {
    return "O app confere primeiro sozinho; se não conseguir concluir, a IA lê o trecho.";
  }
  if (ficha.escopo === "transversal") {
    return ficha.secoes.length > 0
      ? `A IA cruza as seções de ${emLista(ficha.secoes)}; o app confere os trechos e as normas que ela cita.`
      : "A IA cruza duas ou mais seções do PPC; o app confere os trechos e as normas que ela cita.";
  }
  return ficha.secoes.length > 0
    ? `A IA lê as seções de ${emLista(ficha.secoes)}; o app confere o trecho e as normas que ela cita.`
    : "A IA lê as seções do escopo do critério; o app confere o trecho e as normas que ela cita.";
}

/**
 * O nome de uma referência do "Por que": a norma pelo nome curto do link (`nomeCurto`), ou pelo título da
 * base quando o nome curto é só "Norma"; o CNCT e a referência externa, pelo título.
 */
export function nomeDaReferencia(
  n: Pick<FichaCriterio["normas"][number], "norma" | "tipo" | "titulo">,
  nomeCurto: (link: string) => string,
): string {
  const curto = n.tipo === "norma" ? nomeCurto(`ifpr://norma/${n.norma}`) : null;
  return (curto === "Norma" ? null : curto) ?? n.titulo ?? n.norma.replace(/^(externo|cnct):/, "");
}

/** O critério como vai na ficha da pendência, na conversa ao lado: o que confere e o que conta. */
export function textoDoCriterio(ficha: FichaCriterio): string {
  return [
    `Critério da revisão: ${ficha.id} — ${ficha.titulo}${ficha.criticidade === null ? "" : ` (${nomeCriticidade(ficha.criticidade)})`}`,
    ficha.pergunta === null ? "" : `O que confere: ${ficha.pergunta}`,
    ficha.atendido === null ? "" : `Atendido: ${ficha.atendido}`,
    ficha.aConferir === null ? "" : `A conferir: ${ficha.aConferir}`,
    ficha.naoAtendido === null ? "" : `Não atendido: ${ficha.naoAtendido}`,
  ]
    .filter(Boolean)
    .join("\n");
}
