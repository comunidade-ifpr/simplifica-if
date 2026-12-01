/**
 * Os itens da conversa em blocos para a tela (`VistaConversa`). Função pura.
 *
 * - As chamadas de ferramenta de um turno viram um bloco só, os "Detalhes técnicos", no lugar da última
 *   delas: enquanto a IA trabalha, o bloco desce com ela; no fim, fica antes do texto que veio depois.
 * - As chamadas da ferramenta `etapa` não aparecem nem contam: só dizem ao app o andamento da tarefa, que o
 *   indicador de etapas mostra. O turno que só as teve fica sem "Detalhes técnicos".
 * - Depois da última resposta de cada turno fechado vem a avaliação.
 *
 * O turno é o do item (o do servidor).
 */
import type { Item } from "./estado.ts";
import { ehFerramentaEtapa } from "./etapas.ts";

type Ferramenta = Extract<Item, { tipo: "ferramenta" }>;

export type Bloco =
  | { readonly tipo: "item"; readonly item: Item; readonly turno: number }
  | { readonly tipo: "ferramentas"; readonly chave: string; readonly itens: ReadonlyArray<Ferramenta> }
  | { readonly tipo: "avaliacao"; readonly chave: string; readonly turno: number };

/** O item à vista na conversa: tudo, menos as chamadas da ferramenta `etapa`. */
export const itemAVista = (item: Item): boolean => item.tipo !== "ferramenta" || !ehFerramentaEtapa(item.nome);

export function emBlocos(itens: ReadonlyArray<Item>, turnoAberto: number | undefined): ReadonlyArray<Bloco> {
  const ultimaResposta = new Map<number, string>();
  const consultas = new Map<number, Array<Ferramenta>>();
  for (const item of itens) {
    if (item.tipo === "resposta") ultimaResposta.set(item.turno, item.chave);
    if (item.tipo === "ferramenta" && itemAVista(item)) {
      const doTurno = consultas.get(item.turno);
      if (doTurno === undefined) consultas.set(item.turno, [item]);
      else doTurno.push(item);
    }
  }
  const blocos: Array<Bloco> = [];
  for (const item of itens) {
    const { turno } = item;
    if (item.tipo === "ferramenta") {
      const doTurno = consultas.get(turno);
      // A chave é a do turno: o bloco que desce com a última chamada continua o mesmo (aberto, se estava).
      if (doTurno?.at(-1) === item) blocos.push({ tipo: "ferramentas", chave: `consultas-${turno}`, itens: doTurno });
      continue;
    }
    blocos.push({ tipo: "item", item, turno });
    if (item.tipo === "resposta" && ultimaResposta.get(turno) === item.chave && turno !== turnoAberto) {
      blocos.push({ tipo: "avaliacao", chave: `avaliacao-${turno}`, turno });
    }
  }
  return blocos;
}
