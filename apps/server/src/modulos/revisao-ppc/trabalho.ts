/**
 * O trabalho do Worker da revisão prévia (`trabalhador.ts`), sem a porta: recebe um pedido, roda
 * `revisarDocx` (conversão para Markdown, identificação no CNCT e pré-conferência) e devolve a resposta.
 *
 * Aqui só se distingue o erro esperado (`ErroDocx`: arquivo protegido, corrompido, grande demais, sem
 * texto), que volta como o motivo e os atributos (`DadosErroDocx`; quem criou o Worker monta a frase), do
 * defeito.
 */
import { type DadosErroDocx, ErroDocx } from "@simplifica-if/docx/erro";
import {
  type BaseRevisaoPrevia,
  type EntradaIa,
  type EtapaRevisaoPrevia,
  revisarDocx,
  type RevisaoPrevia,
} from "@simplifica-if/ppc/revisao-previa";

export type PedidoTrabalhador = {
  bytes: Uint8Array;
  nome: string;
  base: BaseRevisaoPrevia;
  cnct?: string | undefined;
  forma?: string | undefined;
  /** Os resultados conferidos da revisão com IA (etapa 4), quando mesclados na revisão. */
  ia?: EntradaIa | undefined;
};

/** O aviso de andamento que o Worker manda antes da resposta (`WorkerLimitado.AvisoAndamento`). */
export type AndamentoTrabalhador = EtapaRevisaoPrevia;

export type RespostaTrabalhador =
  | { ok: true; revisao: RevisaoPrevia }
  | { ok: false; arquivoInvalido: DadosErroDocx }
  | { ok: false; defeito: string };

/** A resposta ao pedido. */
export function atender(
  pedido: PedidoTrabalhador,
  aoEtapa: (etapa: AndamentoTrabalhador) => void,
): { readonly resposta: RespostaTrabalhador } {
  try {
    const revisao = revisarDocx(pedido.bytes, pedido.nome, pedido.base, {
      cnct: pedido.cnct,
      forma: pedido.forma,
      ia: pedido.ia,
      aoEtapa,
    });
    return { resposta: { ok: true, revisao } };
  } catch (erro) {
    const resposta: RespostaTrabalhador =
      erro instanceof ErroDocx
        ? { ok: false, arquivoInvalido: erro.dados }
        : { ok: false, defeito: erro instanceof Error ? erro.message : String(erro) };
    return { resposta };
  }
}
