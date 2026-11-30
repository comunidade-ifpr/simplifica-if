/**
 * O título de uma conversa nascida de um cartão do catálogo, na lista "Seus trabalhos"
 * (`docs/plans/navegacao.md`, decisão 4). O servidor dá à conversa o título da primeira linha da primeira
 * mensagem (`derivarTitulo`, cortada em 80 caracteres com "…"), e na conversa de um cartão essa linha é o
 * pedido montado pelo formulário ("Confira a fundamentação normativa do documento edital.docx, que está na
 * pasta da tarefa."), igual para todas da mesma tarefa. Daqui sai a entrada principal (o que a pessoa pôs
 * no primeiro `{id}` da primeira linha do pedido do manifesto), lida pelo texto em volta dela. O pedido que
 * a pessoa editou antes de enviar, ou que o catálogo mudou depois, não casa: a lista mostra o título
 * gravado. Funções puras.
 */
import { RE_MARCADOR } from "@simplifica-if/contratos-app";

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
