/**
 * O título de uma conversa nascida de um cartão do catálogo, na lista "Seus trabalhos"
 * (`docs/plans/navegacao.md`, decisão 4). O servidor dá à conversa o título da primeira linha da primeira
 * mensagem (`derivarTitulo`, cortada em 80 caracteres com "…"), e na conversa de um cartão essa linha é o
 * pedido montado pelo formulário ("Confira a fundamentação normativa do documento edital.docx, que está na
 * pasta da tarefa."), igual para todas da mesma tarefa. Daqui sai a entrada principal (o que a pessoa pôs
 * no primeiro `{id}` da primeira linha do pedido do manifesto), lida pelo texto em volta dela. O pedido que
 * a pessoa editou antes de enviar, ou que o catálogo mudou depois, não casa: a lista mostra o título
 * gravado. O nome da conversa (`nomeDaConversa`), o objeto no título e a tarefa embaixo, é um só na lista e
 * no cabeçalho da conversa. Funções puras.
 */
import { RE_MARCADOR } from "@simplifica-if/contratos-app";
import { type Catalogo, tituloDaTarefa, tituloDaTarefaDoModulo } from "../tarefas/catalogo.ts";
import type { ItemTrabalhos } from "./itens.ts";

/** A primeira linha, com os espaços juntados, como o servidor a usa no título. */
const primeiraLinha = (texto: string) => (texto.trim().split(/\r?\n/, 1)[0] ?? "").replace(/\s+/g, " ").trim();

const CORTE = "…";

/** O tamanho do título cortado pelo servidor: 79 caracteres e o "…". */
const TAMANHO_CORTADO = 80;

/** Quantos caracteres do texto depois da entrada precisam sobrar no título cortado para tirá-los com segurança. */
const MINIMO_DO_SUFIXO = 3;

/**
 * A entrada principal tirada do título da conversa, pelo `pedido` do manifesto da tarefa; `undefined`, para a
 * lista mostrar o título gravado, se o título não segue o pedido ou se há dúvida (mais vale o título longo
 * que uma entrada errada). Só a primeira linha com uma entrada só: o título é o texto antes dela, a entrada e
 * o texto depois. No título cortado, o texto depois da entrada sai se sobrou um pedaço dele que se reconhece
 * (`MINIMO_DO_SUFIXO`); sem pedaço nenhum, o corte caiu na entrada, que fica com "…"; com um pedaço curto
 * demais, há dúvida.
 */
export function entradaDoTitulo(titulo: string, pedido: string): string | undefined {
  const modelo = primeiraLinha(pedido);
  const marcadores = [...modelo.matchAll(RE_MARCADOR)];
  const marcador = marcadores[0];
  if (marcador === undefined || marcadores.length > 1) return undefined;
  const prefixo = modelo.slice(0, marcador.index);
  const sufixo = modelo.slice(marcador.index + marcador[0].length);
  const cortado = titulo.length === TAMANHO_CORTADO && titulo.endsWith(CORTE);
  let entrada: string | undefined;
  if (!cortado) {
    const cabe = titulo.length >= prefixo.length + sufixo.length;
    entrada =
      cabe && titulo.startsWith(prefixo) && titulo.endsWith(sufixo)
        ? titulo.slice(prefixo.length, titulo.length - sufixo.length)
        : undefined;
  } else {
    const comeco = titulo.slice(0, -CORTE.length);
    if (!comeco.startsWith(prefixo) || comeco.length === prefixo.length) return undefined;
    const resto = comeco.slice(prefixo.length);
    let pedaco = Math.min(sufixo.length, resto.length);
    while (pedaco > 0 && !resto.endsWith(sufixo.slice(0, pedaco))) pedaco -= 1;
    if (pedaco === 0) entrada = `${resto.trimEnd()}${CORTE}`;
    else if (pedaco >= MINIMO_DO_SUFIXO) entrada = resto.slice(0, -pedaco);
    else return undefined;
  }
  const limpa = entrada?.trim();
  return limpa === undefined || limpa === "" || limpa === CORTE ? undefined : limpa;
}

/** O título como o servidor o grava (`derivarTitulo`, `apps/server/src/Conversas.ts`): a primeira linha, até 80 caracteres. */
export function tituloGravado(texto: string): string {
  const linha = primeiraLinha(texto);
  return linha.length <= TAMANHO_CORTADO ? linha : `${linha.slice(0, TAMANHO_CORTADO - 1)}${CORTE}`;
}

export interface NomeDaConversa {
  /** A entrada principal ou o título gravado; a conversa sem mensagem não tem. É texto da pessoa, não do app. */
  readonly titulo?: string;
  /** O nome da tarefa da conversa aberta por um cartão (a do catálogo ou, fora dele, a que o servidor guarda). */
  readonly tarefa?: string;
}

/**
 * O nome de uma conversa: da aberta por um cartão, a tarefa e, no título, a entrada principal, se o título
 * ainda é o pedido do manifesto; da livre, o título. O título da conversa que esta tela acabou de começar é
 * a mensagem inteira (`conversa/estado.ts`), e entra aqui como o servidor o grava.
 */
export function nomeDaConversa(
  conversa: { readonly titulo?: string | undefined; readonly tarefa?: string | undefined },
  catalogo: Catalogo,
): NomeDaConversa {
  const titulo = tituloGravado(conversa.titulo ?? "");
  const gravado = titulo === "" ? {} : { titulo };
  if (conversa.tarefa === undefined || catalogo.fase !== "pronto") return gravado;
  const tarefa = tituloDaTarefa(catalogo, conversa.tarefa);
  if (tarefa === undefined) return gravado;
  const abre = catalogo.tarefas.find((candidata) => candidata.id === conversa.tarefa)?.abre;
  const entrada = abre?.tipo === "conversa" ? entradaDoTitulo(titulo, abre.pedido) : undefined;
  return { ...gravado, ...(entrada === undefined ? {} : { titulo: entrada }), tarefa };
}

/**
 * O nome da tarefa de um item de "Seus trabalhos", o subtítulo da linha (e a busca da lista e da paleta o
 * contam): da conversa aberta por um cartão, a tarefa dela; do trabalho de um módulo, a tarefa que abre o
 * módulo; da conversa livre, nada.
 */
export function tarefaDoItem(item: ItemTrabalhos, catalogo: Catalogo): string | undefined {
  if (item.tipo === "conversa") return nomeDaConversa(item.conversa, catalogo).tarefa;
  return catalogo.fase === "pronto" ? tituloDaTarefaDoModulo(catalogo, item.trabalho.modulo) : undefined;
}
