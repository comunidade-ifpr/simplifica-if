/**
 * O que a IA está fazendo no turno em andamento, para o fim da conversa (`AtividadeDaIa.tsx`). Funções
 * puras sobre o `EstadoConversa`, sem evento próprio do servidor.
 *
 * O turno aberto sempre tem uma atividade: "pensando" é o que sobra quando nada mais se vê, também entre uma
 * consulta e outra. Só não há atividade na interrupção (o botão da caixa a mostra) e depois do limite da
 * assinatura ou da queda da IA, que encerram o turno. Os outros erros não a escondem: a IA pode seguir depois
 * deles (o Codex avisa assim o servidor MCP que não iniciou). As chamadas da ferramenta `etapa` não contam, como em `blocos.ts`.
 */
import { itemAVista } from "./blocos.ts";
import { type EstadoConversa, type Item, rotuloFerramenta } from "./estado.ts";

export type AtividadeDaIa =
  | { readonly tipo: "pensando" }
  /** `consulta`: o nome da que está rodando; `feitas`: quantas o turno já terminou. */
  | { readonly tipo: "consultando"; readonly consulta: string; readonly feitas: number }
  | { readonly tipo: "escrevendo" }
  | { readonly tipo: "permissao" };

const doTurno = (estado: EstadoConversa): ReadonlyArray<Item> =>
  estado.itens.filter((item) => item.turno === estado.turno && itemAVista(item));

/** `undefined` sem turno em andamento. */
export function atividadeDaIa(estado: EstadoConversa): AtividadeDaIa | undefined {
  if (estado.fase !== "respondendo") return undefined;
  const itens = doTurno(estado);
  if (itens.some((item) => item.tipo === "limite" || (item.tipo === "aviso" && item.queda === true))) return undefined;
  if (itens.some((item) => item.tipo === "aprovacao" && item.situacao === "pendente")) return { tipo: "permissao" };
  // Alguns providers mandam só quebras de linha antes de uma consulta, e não fecham esse texto: não é resposta.
  const emCurso = itens.findLast(
    (item) =>
      (item.tipo === "ferramenta" && item.situacao === "andamento") ||
      (item.tipo === "resposta" && !item.final && item.texto.trim() !== ""),
  );
  if (emCurso?.tipo === "resposta") return { tipo: "escrevendo" };
  if (emCurso?.tipo !== "ferramenta") return { tipo: "pensando" };
  return {
    tipo: "consultando",
    consulta: rotuloFerramenta(emCurso),
    feitas: itens.filter((item) => item.tipo === "ferramenta" && item.situacao !== "andamento").length,
  };
}

/**
 * O turno corrente terminou com a resposta: a IA o concluiu, e o último item dele é o texto. O motivo conta
 * porque, no turno que falhou, o texto pela metade pode vir gravado depois do erro.
 */
export const terminouComResposta = (estado: EstadoConversa): boolean =>
  estado.fase === "pronta" &&
  estado.fim?.turno === estado.turno &&
  estado.fim.motivo === "concluido" &&
  doTurno(estado).at(-1)?.tipo === "resposta";

/** O texto da atividade à vista. */
export function textoDaAtividade(atividade: AtividadeDaIa): string {
  switch (atividade.tipo) {
    case "pensando":
      return "Pensando…";
    case "consultando": {
      const { consulta, feitas } = atividade;
      return `${consulta}…${feitas === 0 ? "" : ` · ${feitas === 1 ? "1 consulta feita" : `${feitas} consultas feitas`}`}`;
    }
    case "escrevendo":
      return "Escrevendo a resposta…";
    case "permissao":
      return "Esperando a sua permissão";
  }
}
