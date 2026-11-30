/**
 * As revisões de PPC na lista "Seus trabalhos" (`docs/plans/navegacao.md`, decisão 10): o resumo leve de
 * cada lista guardada (`revisaoPpc.resumos`), com o título do PPC, o arquivo de subtítulo quando o título é o
 * curso e a rota que a origem das conversas ao lado grava (o núcleo põe as conversas sob a revisão pela rota
 * igual). A composição (`inicializar.ts`) a passa ao núcleo.
 */
import type { ResumoRevisaoPpc } from "@simplifica-if/contratos-app/modulos/revisao-ppc";
import type { Api } from "../../conexao/api.ts";
import type { TrabalhoDeModulo } from "../../trabalhos/itens.ts";

/** Uma revisão como trabalho: o arquivo vai de subtítulo quando o título é o curso (sem ele, o título já é o arquivo). */
export const trabalhoDaRevisao = (resumo: ResumoRevisaoPpc): TrabalhoDeModulo => ({
  id: `revisao-ppc:${resumo.id}`,
  tipo: "documento",
  titulo: resumo.titulo,
  subtitulo: resumo.curso === null ? undefined : resumo.arquivo,
  rota: resumo.rota,
  usadoEm: resumo.atualizadaEm,
});

/** As revisões guardadas, como trabalhos. */
export async function trabalhosDaRevisao(api: Api): Promise<ReadonlyArray<TrabalhoDeModulo>> {
  const resumos = await api.chamar((cliente) => cliente["revisaoPpc.resumos"]({}));
  return resumos.map(trabalhoDaRevisao);
}
