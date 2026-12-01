/**
 * "Revisar um PPC": a entrada (soltar ou escolher o `.docx`, e as revisões recentes), a leitura com as
 * etapas (o stream de `revisaoPpc.revisar`) e o resultado (`Leitura.tsx`), com a lista viva de
 * pendências e a leitura com IA como continuação. O estado e os streams ficam em `ControleRevisao`
 * (no `ContextoApp`), para sobreviverem à navegação entre telas; a revisão aberta fica na URL
 * (`/revisao-ppc?id=…`).
 *
 * Com `compacto=1` e a janela no modo compacto (só no desktop), a revisão vira a coluna ao lado do Word
 * (`VistaCompacta.tsx`). Sem a janela compacta (⤢, ou a página recarregada, que volta com a janela normal),
 * o `compacto=1` sai da URL e a tela volta à inteira: quem lembrar a rota (a continuidade) não o guarda.
 *
 * Com `conversa=<id>` (a convenção do núcleo para abrir uma conversa na origem dela, `conversa/origem.ts`),
 * a conversa abre no painel quando a lista está aberta, ou na tela cheia se não é desta revisão
 * (`conversaPedida.ts`); o parâmetro não fica na URL.
 *
 * No navegador (sem o desktop), o caminho do arquivo é digitado: é o modo de desenvolvimento.
 */
import { getRouteApi, useNavigate, useRouter } from "@tanstack/react-router";
import { useEffect } from "react";
import { Spinner } from "../../components/ui/spinner.tsx";
import { useApp, useJanelaCompacta, useTelaDeTrabalho } from "../../contexto.tsx";
import type { EnderecoDaRota, ResultadoLigar } from "../../janela-compacta.ts";
import { useRevisao } from "./contexto.ts";
import { useConversaPedida } from "./conversaPedida.ts";
import { Entrada } from "./Entrada.tsx";
import { Leitura } from "./Leitura.tsx";
import { Lendo } from "./Lendo.tsx";
import { TITULO_COMPACTO, VistaCompacta } from "./VistaCompacta.tsx";

/**
 * A busca da rota: o id da revisão aberta, quando há, se ela está na janela compacta, e a conversa a abrir no
 * painel (`conversa`, que sai da URL logo depois).
 */
export interface BuscaRevisaoPpc {
  readonly id?: string;
  readonly compacto?: 1;
  readonly conversa?: string;
}

/** A busca da URL, conferida: só um `id` não vazio, e `compacto` e `conversa` só com ele. */
export const validarBusca = (busca: Record<string, unknown>): BuscaRevisaoPpc => {
  if (typeof busca.id !== "string" || busca.id === "") return {};
  return {
    id: busca.id,
    ...(busca.compacto === 1 || busca.compacto === "1" ? { compacto: 1 as const } : {}),
    ...(typeof busca.conversa === "string" && busca.conversa !== "" ? { conversa: busca.conversa } : {}),
  };
};

/** A rota da tela, declarada na casca `routes/revisao-ppc.tsx` (o roteamento por arquivo do TanStack). */
const rota = getRouteApi("/revisao-ppc");

/** A vista compacta: a revisão com `compacto=1` (a lista pode trocar de id, "Qual é o curso?"). */
const naVistaCompacta = ({ pathname, search }: EnderecoDaRota): boolean =>
  pathname === "/revisao-ppc" && validarBusca(search).compacto === 1;

export function TelaRevisaoPpc() {
  const [estado, revisao] = useRevisao();
  const { id, compacto, conversa } = rota.useSearch();
  const navegar = useNavigate({ from: "/revisao-ppc" });
  const [janelaCompacta, janela] = useJanelaCompacta();
  const { painel } = useApp();
  const roteador = useRouter();
  const naColuna = compacto === 1 && janelaCompacta.ligada;
  // Buscar na base (⌘K) no meio da revisão abre o resultado no painel, e a revisão fica.
  useTelaDeTrabalho();

  // A URL manda quando há `id`: abre a lista se ainda não é a corrente.
  useEffect(() => {
    if (id !== undefined && id !== revisao.obter().listaId) void revisao.abrir(id);
  }, [id, revisao]);

  // Depois da abertura acima: a conversa pedida na URL (`conversa=<id>`).
  useConversaPedida(id, conversa, compacto);

  // Quando a lista corrente muda de id (por exemplo, "Qual é o curso?"), acompanha na URL, com a conversa
  // pedida que ainda não abriu (ela vale na lista nova).
  useEffect(() => {
    if (id === undefined || estado.fase !== "resultado" || estado.lista === undefined) return;
    if (estado.lista.id !== id && revisao.obter().listaId === estado.lista.id) {
      void navegar({
        search: {
          id: estado.lista.id,
          ...(compacto === undefined ? {} : { compacto }),
          ...(conversa === undefined ? {} : { conversa }),
        },
        replace: true,
      });
    }
  }, [estado.fase, estado.lista, id, compacto, conversa, revisao, navegar]);

  // Sem a janela compacta (⤢, a página recarregada), o `compacto=1` sai, e a revisão volta à tela inteira
  // (com a conversa pedida que ainda não abriu). Saindo da revisão (o modo desliga porque a pessoa foi a
  // outra tela, ou voltou no histórico), a navegação dela vale. Confere e refaz pela URL de agora, não só pela
  // desta tela: o modo desliga antes de a tela ver a entrada nova, e o `id` dela traria de volta a revisão que
  // a pessoa deixou.
  useEffect(() => {
    const local = roteador.state.location;
    if (compacto !== 1 || janelaCompacta.ligada || local.pathname !== "/revisao-ppc") return;
    const agora = validarBusca(local.search);
    if (agora.compacto !== 1) return;
    void navegar({
      search:
        agora.id === undefined
          ? {}
          : { id: agora.id, ...(agora.conversa === undefined ? {} : { conversa: agora.conversa }) },
      replace: true,
    });
  }, [compacto, janelaCompacta.ligada, navegar, roteador]);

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
      if (naColuna) return <VistaCompacta />;
      return (
        <Leitura
          aoCompactar={
            janela.disponivel
              ? async (): Promise<ResultadoLigar> => {
                  // Saiu da revisão enquanto o Word abria: o modo não liga noutra tela.
                  const aqui = roteador.state.location;
                  if (aqui.pathname !== "/revisao-ppc" || validarBusca(aqui.search).id !== id) return "desistiu";
                  const resultado = await janela.ligar(TITULO_COMPACTO, naVistaCompacta);
                  if (resultado !== "ligada") return resultado;
                  // O painel aberto cobriria a lista; e o `compacto=1` não fica no histórico (Voltar sai da
                  // revisão, e o modo com ela).
                  painel.fechar();
                  void navegar({ search: { id, compacto: 1 }, replace: true });
                  return resultado;
                }
              : undefined
          }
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
