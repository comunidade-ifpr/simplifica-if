/**
 * Os textos da ficha de um critério (`FichaCriterio`), em linguagem de quem revisa: a criticidade, como o
 * critério é conferido (o modo traduzido), o estado do critério neste PPC e o texto que vai à conversa ao lado na
 * ficha da pendência.
 */
import {
  DESCRICAO_CRITICIDADE,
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

/** "a, b e c". */
function emLista(itens: ReadonlyArray<string>): string {
  return itens.length <= 1 ? (itens[0] ?? "") : `${itens.slice(0, -1).join(", ")} e ${itens.at(-1)}`;
}

/**
 * Como o critério é conferido, em linguagem de quem revisa: o modo da ficha sem o nome técnico (`hibrido`,
 * `focal`…), que é vocabulário da curadoria (`DESCRICAO_MODO_EXECUCAO`, no `kb`), não da pessoa.
 */
const COMO_CONFERE: Readonly<Record<ModoExecucao, string>> = {
  hibrido: "O app confere primeiro sozinho; se não conseguir concluir, a IA lê o trecho.",
  focal: "O app acha no PPC os trechos que tratam disso, e a IA confirma o que eles dizem.",
  tematico: "A IA lê as seções inteiras do tema; o app confere o trecho e as normas que ela cita.",
  transversal: "No fim da revisão, a IA compara os temas entre si, para ver se as seções combinam.",
};

/** Como o critério é conferido; no temático com seções, quais a IA lê. */
export function comoConfere(ficha: Pick<FichaCriterio, "modo" | "secoes">): string {
  if (ficha.modo === "tematico" && ficha.secoes.length > 0) {
    return `A IA lê as seções de ${emLista(ficha.secoes)}; o app confere o trecho e as normas que ela cita.`;
  }
  return COMO_CONFERE[ficha.modo];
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
    ficha.atendido === null ? "" : `Conta como atendido: ${ficha.atendido}`,
    ficha.naoAtendido === null ? "" : `Não atendido: ${ficha.naoAtendido}`,
    ficha.aConferir === null ? "" : `Fica “a conferir” quando: ${ficha.aConferir}`,
  ]
    .filter(Boolean)
    .join("\n");
}
