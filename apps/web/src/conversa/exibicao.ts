/**
 * O que a `AtividadeDaIa` deixa à vista. A base responde em milissegundos, e o que a IA faz (`atividadeDaIa`)
 * troca mais rápido do que dá para ler: mostrado na hora, o nome da consulta piscava, e a figura recomeçava o
 * movimento a cada troca. Por isso cada passo fica preso um tempo mínimo, que o componente conta (`soltar`), e a
 * consulta que chega nesse meio espera a vez, mesmo que já tenha terminado. O pedido de permissão, o fim do
 * turno e a interrupção não esperam.
 */
import { type AtividadeDaIa, atividadeDaIa, consultaDoTurno, totalDeConsultas, ultimaConsulta } from "./atividade.ts";
import type { EstadoConversa } from "./estado.ts";

/** O tipo da atividade ou, na consulta, a chave dela: uma consulta nova é outro passo. */
type Passo = Exclude<AtividadeDaIa["tipo"], "consultando"> | { readonly consulta: string };

export interface Exibicao {
  /** `undefined`: nada à vista. */
  readonly passo?: Passo;
  /** O tempo mínimo de `passo` ainda não acabou. */
  readonly preso: boolean;
  /** A consulta que espera a vez; só a mais recente. */
  readonly espera?: string;
  /** Quantas consultas da conversa já se viram: uma a mais é consulta nova. */
  readonly consultas: number;
}

const passoDe = (atividade: AtividadeDaIa): Passo =>
  atividade.tipo === "consultando" ? { consulta: atividade.chave } : atividade.tipo;

const chaveDe = (passo: Passo | undefined): string | undefined =>
  typeof passo === "object" ? passo.consulta : undefined;

const mesmoPasso = (a: Passo | undefined, b: Passo | undefined): boolean =>
  typeof a === "object" && typeof b === "object" ? a.consulta === b.consulta : a === b;

/** O que se vê ao montar: as consultas que a conversa já tinha não são novas. */
export const exibicaoInicial = (estado: EstadoConversa): Exibicao =>
  exibir({ preso: false, consultas: totalDeConsultas(estado) }, estado);

/** A exibição depois de `estado`; a mesma referência quando nada muda. */
export function exibir(antes: Exibicao, estado: EstadoConversa): Exibicao {
  const depois = seguinte(antes, estado);
  return mesmoPasso(antes.passo, depois.passo) &&
    antes.preso === depois.preso &&
    antes.espera === depois.espera &&
    antes.consultas === depois.consultas
    ? antes
    : depois;
}

function seguinte(antes: Exibicao, estado: EstadoConversa): Exibicao {
  const consultas = totalDeConsultas(estado);
  const agora = atividadeDaIa(estado);
  if (agora === undefined) return { preso: false, consultas };
  if (agora.tipo === "permissao") return { passo: agora.tipo, preso: false, consultas };

  // A consulta à vista de um turno que já passou não prende o seguinte.
  const chave = chaveDe(antes.passo);
  const preso = antes.preso && (chave === undefined || consultaDoTurno(estado, chave) !== undefined);
  const nova = consultas > antes.consultas ? ultimaConsulta(estado) : antes.espera;
  const espera =
    nova === undefined || nova === chave || consultaDoTurno(estado, nova) === undefined ? {} : { espera: nova };
  if (preso) return { ...(antes.passo === undefined ? {} : { passo: antes.passo }), preso, consultas, ...espera };

  const passo = espera.espera === undefined ? passoDe(agora) : { consulta: espera.espera };
  return { passo, preso: !mesmoPasso(passo, antes.passo), consultas };
}

/** O tempo mínimo do passo à vista acabou. */
export const soltar = (exibicao: Exibicao): Exibicao => ({ ...exibicao, preso: false });

/** A atividade à vista, com a contagem de agora. */
export function atividadeAVista(exibicao: Exibicao, estado: EstadoConversa): AtividadeDaIa | undefined {
  const { passo } = exibicao;
  if (passo === undefined) return undefined;
  return typeof passo === "object" ? consultaDoTurno(estado, passo.consulta) : { tipo: passo };
}
