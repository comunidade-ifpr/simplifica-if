/**
 * "Revisar um PPC": a entrada (soltar ou escolher o `.docx`, e as revisões recentes), a leitura com as
 * etapas (o stream de `revisaoPpc.revisar`) e o resultado (`Leitura.tsx`), com a lista viva de
 * pendências e a leitura com IA como continuação. O estado e os streams ficam em `ControleRevisao`
 * (no `ContextoApp`), para sobreviverem à navegação entre telas; a revisão aberta fica na URL
 * (`/revisao-ppc?id=…`).
 *
 * Com `conversa=<id>` (a convenção do núcleo para abrir uma conversa na origem dela, `conversa/origem.ts`),
 * a conversa abre no painel quando a lista está aberta, ou na tela cheia se não é desta revisão
 * (`conversaPedida.ts`); o parâmetro não fica na URL.
 *
 * No navegador (sem o desktop), o caminho do arquivo é digitado: é o modo de desenvolvimento.
 */
import { getRouteApi, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { Spinner } from "../../components/ui/spinner.tsx";
import { useTelaDeTrabalho } from "../../contexto.tsx";
import { useRevisao } from "./contexto.ts";
import { useConversaPedida } from "./conversaPedida.ts";
import { Entrada } from "./Entrada.tsx";
import { Leitura } from "./Leitura.tsx";
import { Lendo } from "./Lendo.tsx";

/**
 * A busca da rota: o id da revisão aberta, quando há, e a conversa a abrir no painel (`conversa`, que sai da
 * URL logo depois).
 */
export interface BuscaRevisaoPpc {
  readonly id?: string;
  readonly conversa?: string;
}

/** A busca da URL, conferida: só um `id` não vazio, e `conversa` só com ele. */
export const validarBusca = (busca: Record<string, unknown>): BuscaRevisaoPpc => {
  if (typeof busca.id !== "string" || busca.id === "") return {};
  return {
    id: busca.id,
    ...(typeof busca.conversa === "string" && busca.conversa !== "" ? { conversa: busca.conversa } : {}),
  };
};

/** A rota da tela, declarada na casca `routes/revisao-ppc.tsx` (o roteamento por arquivo do TanStack). */
const rota = getRouteApi("/revisao-ppc");

export function TelaRevisaoPpc() {
  const [estado, revisao] = useRevisao();
  const { id, conversa } = rota.useSearch();
  const navegar = useNavigate({ from: "/revisao-ppc" });
  // Buscar na base (⌘K) no meio da revisão abre o resultado no painel, e a revisão fica.
  useTelaDeTrabalho();

  // A URL manda quando há `id`: abre a lista se ainda não é a corrente.
  useEffect(() => {
    if (id !== undefined && id !== revisao.obter().listaId) void revisao.abrir(id);
  }, [id, revisao]);

  // Depois da abertura acima: a conversa pedida na URL (`conversa=<id>`).
  useConversaPedida(id, conversa);

  // Quando a lista corrente muda de id (por exemplo, "Qual é o curso?"), acompanha na URL, com a conversa
  // pedida que ainda não abriu (ela vale na lista nova).
  useEffect(() => {
    if (id === undefined || estado.fase !== "resultado" || estado.lista === undefined) return;
    if (estado.lista.id !== id && revisao.obter().listaId === estado.lista.id) {
      void navegar({
        search: {
          id: estado.lista.id,
          ...(conversa === undefined ? {} : { conversa }),
        },
        replace: true,
      });
    }
  }, [estado.fase, estado.lista, id, conversa, revisao, navegar]);

  if (estado.fase === "lendo" && estado.arquivoLendo !== undefined) {
    return <Lendo arquivo={estado.arquivoLendo} etapa={estado.etapaLendo} />;
  }
  if (id !== undefined) {
    if (estado.fase === "carregando") {
      return (
        <p className="flex h-full items-center justify-center gap-2 text-muted-foreground">
          <Spinner /> Abrindo a revisão…
        </p>
      );
    }
    if (estado.fase === "resultado" && estado.lista !== undefined) {
      return (
        <Leitura
          aoSair={() => {
            revisao.sair();
            void navegar({ search: {}, replace: true });
          }}
        />
      );
    }
  }
  return (
    <Entrada
      erro={estado.erroEntrada}
      aoEscolher={(arquivo) => {
        void revisao.revisar(arquivo).then((listaId) => {
          if (listaId !== undefined) void navegar({ search: { id: listaId } });
        });
      }}
      aoAbrirLista={(lista) => {
        revisao.abrirLista(lista);
        void navegar({ search: { id: lista.id } });
      }}
    />
  );
}
