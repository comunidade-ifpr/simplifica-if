/**
 * Os grupos por data da lista "Seus trabalhos" (`docs/plans/navegacao.md`, decisão 7): Hoje, Esta semana
 * (os seis dias antes de hoje) e Antes, pelo dia no fuso local. Hoje e Esta semana aparecem inteiros; Antes
 * mostra `ANTES_INICIAL` itens, e "Mostrar mais" acrescenta `ANTES_A_MAIS`. Funções puras.
 */

export type GrupoData = "hoje" | "semana" | "antes";

export const ROTULOS_GRUPO: Readonly<Record<GrupoData, string>> = {
  hoje: "Hoje",
  semana: "Esta semana",
  antes: "Antes",
};

/** Quantos itens de Antes aparecem de início. */
export const ANTES_INICIAL = 10;

/** Quantos itens de Antes cada "Mostrar mais" acrescenta. */
export const ANTES_A_MAIS = 20;

const DIA_MS = 24 * 60 * 60 * 1000;

/** Quantos dias do calendário local há entre a data e hoje (0 hoje, 1 ontem; negativo no futuro). */
function diasAte(data: Date, agora: Date): number {
  const dia = new Date(data.getFullYear(), data.getMonth(), data.getDate());
  const hoje = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate());
  // Arredondado: a troca do horário de verão faz um dia de 23 ou 25 horas.
  return Math.round((hoje.getTime() - dia.getTime()) / DIA_MS);
}

/** O grupo de uma data (ISO 8601); a data que não se lê vai para Antes, e a do futuro, para Hoje. */
export function grupoDaData(iso: string, agora: Date): GrupoData {
  const data = new Date(iso);
  if (Number.isNaN(data.getTime())) return "antes";
  const dias = diasAte(data, agora);
  return dias <= 0 ? "hoje" : dias < 7 ? "semana" : "antes";
}

export interface Grupo<T> {
  readonly grupo: GrupoData;
  readonly itens: ReadonlyArray<T>;
  /** Quantos ficaram de fora (só em Antes, pelo `limiteAntes`). */
  readonly ocultos: number;
}

/**
 * Os itens nos grupos, do uso mais recente ao mais antigo, sem os grupos vazios. Antes mostra só os
 * `limiteAntes` primeiros.
 */
export function agruparPorData<T>(
  itens: ReadonlyArray<T>,
  data: (item: T) => string,
  agora: Date,
  limiteAntes: number = ANTES_INICIAL,
): ReadonlyArray<Grupo<T>> {
  const tempo = (item: T) => {
    const t = new Date(data(item)).getTime();
    return Number.isNaN(t) ? Number.NEGATIVE_INFINITY : t;
  };
  const ordenados = [...itens].sort((a, b) => tempo(b) - tempo(a));
  const porGrupo: Record<GrupoData, Array<T>> = { hoje: [], semana: [], antes: [] };
  for (const item of ordenados) porGrupo[grupoDaData(data(item), agora)].push(item);
  return (["hoje", "semana", "antes"] as const).flatMap((grupo) => {
    const todos = porGrupo[grupo];
    if (todos.length === 0) return [];
    const limite = grupo === "antes" ? Math.max(0, limiteAntes) : todos.length;
    return [{ grupo, itens: todos.slice(0, limite), ocultos: Math.max(0, todos.length - limite) }];
  });
}
