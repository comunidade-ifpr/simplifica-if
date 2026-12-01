/**
 * As revisões de PPC na lista "Seus trabalhos" (`docs/plans/navegacao.md`, decisão 10): o resumo leve de
 * cada lista guardada (`revisaoPpc.resumos`), com o título do PPC, o arquivo na dica quando o título é o
 * curso, o módulo (a lista põe de subtítulo o nome da tarefa que o abre, do catálogo), a rota que a origem das conversas ao lado grava (o núcleo põe as conversas sob a revisão pela rota
 * igual) e as ações de arquivar e apagar, sem o núcleo importar do módulo. A composição (`inicializar.ts`) a
 * passa ao núcleo.
 */
import type { ResumoRevisaoPpc } from "@simplifica-if/contratos-app/modulos/revisao-ppc";
import { notaDepoisDeApagar } from "../../apagar/textos.ts";
import type { ContextoApp } from "../../contexto.tsx";
import type { MemoriaLeitor } from "../../leitor/carga.ts";
import { nomeDoArquivo } from "../../lib/texto.ts";
import { ponteDesktop } from "../../ponte-desktop.ts";
import type { ApagamentoDeTrabalho, TrabalhoDeModulo } from "../../trabalhos/itens.ts";
import { REVISAO, textosApagarRevisao } from "./apagar.ts";
import { depoisDeApagarRevisao } from "./apagarRevisao.ts";
import type { ControleRevisao } from "./ControleRevisao.ts";

export interface DependenciasTrabalhosRevisao {
  readonly app: Pick<ContextoApp, "api" | "conversas" | "painel" | "recargaConversas">;
  readonly revisao: ControleRevisao;
  readonly memoria: MemoriaLeitor;
}

/** O nome deste módulo, o mesmo do `abre.modulo` da tarefa do catálogo (`catalogo/tarefas/revisar-ppc.yaml`). */
const MODULO = "revisao-ppc";

/** Uma revisão como trabalho: o arquivo vai na dica quando o título é o curso (sem ele, o título já é o arquivo). */
export const trabalhoDaRevisao = (resumo: ResumoRevisaoPpc, deps?: DependenciasTrabalhosRevisao): TrabalhoDeModulo => ({
  id: `revisao-ppc:${resumo.id}`,
  modulo: MODULO,
  titulo: resumo.titulo,
  arquivo: resumo.curso === null ? undefined : resumo.arquivo,
  rota: resumo.rota,
  usadoEm: resumo.atualizadaEm,
  ...(resumo.arquivadaEm === undefined ? {} : { arquivadaEm: resumo.arquivadaEm }),
  ...(deps === undefined
    ? {}
    : {
        arquivar: async (arquivar: boolean) => {
          await deps.app.api.chamar((cliente) => cliente["revisaoPpc.arquivarLista"]({ lista: resumo.id, arquivar }));
        },
        prepararApagar: async (): Promise<ApagamentoDeTrabalho> => {
          const [lista, leituras] = await Promise.all([
            deps.app.api.chamar((cliente) => cliente["revisaoPpc.lista"]({ lista: resumo.id })),
            deps.app.api.chamar((cliente) => cliente["revisaoPpc.listarIa"]({})),
          ]);
          const lendo = leituras.some((e) => e.lista === lista.id && e.situacao === "em_andamento");
          const ponte = ponteDesktop();
          return {
            textos: textosApagarRevisao(lista, lendo, ponte !== undefined),
            confirmar: async (pastaParaLixeira: boolean, aoApagadoNoServidor?: () => void) => {
              if (deps.revisao.obter().listaId === lista.id) await deps.revisao.apagarLista();
              else await deps.app.api.chamar((cliente) => cliente["revisaoPpc.apagarLista"]({ lista: lista.id }));
              aoApagadoNoServidor?.();
              const ficou = await depoisDeApagarRevisao(deps.app, deps.memoria, lista, {
                ponte,
                pasta: pastaParaLixeira,
              });
              return ficou === undefined
                ? null
                : notaDepoisDeApagar([{ titulo: nomeDoArquivo(lista.arquivoOriginal), pastasFicaram: ficou }], REVISAO);
            },
            aoApagar: () => {
              if (deps.revisao.obter().listaId === lista.id) deps.revisao.sair();
            },
          };
        },
      }),
});

/** As revisões guardadas, como trabalhos. */
export async function trabalhosDaRevisao(deps: DependenciasTrabalhosRevisao): Promise<ReadonlyArray<TrabalhoDeModulo>> {
  const resumos = await deps.app.api.chamar((cliente) => cliente["revisaoPpc.resumos"]({}));
  return resumos.map((resumo) => trabalhoDaRevisao(resumo, deps));
}
