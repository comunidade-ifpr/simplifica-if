/**
 * As conversas gravadas no servidor (`conversa.listar`), carregadas uma vez na moldura para todas as telas:
 * a lista "Seus trabalhos", as conversas recentes do Início e a origem no cabeçalho de `/conversa` leem
 * daqui, sem uma chamada cada. Carrega também quando a lista está recolhida. Recarrega quando a conversa da
 * tela ou a do painel muda, quando as atividades das conversas mudam (outra começa a responder, pede
 * permissão, termina; o título e a data vêm com elas), quando a janela volta a ter foco ou fica visível (o
 * que outra janela apagou) e quando alguém pede: `recarregar`, depois de apagar, e um módulo, pelo
 * `RecargaConversas` do contexto (a revisão apagada ou refeita com outro curso).
 *
 * `agora` é a referência de "hoje" dos grupos por data: muda a cada carga e na virada do dia.
 * Traz junto o catálogo de tarefas, que dá o subtítulo e o título da conversa nascida de um cartão.
 */
import type { Atividade, ResumoConversa } from "@simplifica-if/contratos-app";
import { useRouterState } from "@tanstack/react-router";
import { createContext, type ReactNode, use, useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { conversaDaAtividade } from "../atividades/ControleAtividades.ts";
import { explicarErro, type MensagemErro } from "../conexao/erros.ts";
import { useApi, useApp, useAtividades, useEstadoConexao } from "../contexto.tsx";
import { type Catalogo, useCatalogo } from "../tarefas/catalogo.ts";

export type ListaGravadas =
  | { readonly fase: "carregando" }
  | { readonly fase: "pronta"; readonly conversas: ReadonlyArray<ResumoConversa> }
  | { readonly fase: "falhou"; readonly erro: MensagemErro };

export interface ConversasGravadas {
  readonly lista: ListaGravadas;
  /** A atividade de cada conversa (a que roda, pede permissão, terminou sem ser vista), pelo id. */
  readonly atividades: ReadonlyMap<string, Atividade>;
  readonly catalogo: Catalogo;
  /** A referência de "hoje" nos grupos por data (a última carga, ou a virada do dia). */
  readonly agora: Date;
  /** Carrega de novo (depois de apagar). */
  readonly recarregar: () => void;
}

const Contexto = createContext<ConversasGravadas | null>(null);

/** O id da conversa aberta em `/conversa`, se a tela é ela. */
export function useConversaDaTela(): string | undefined {
  return useRouterState({
    select: (s) => {
      const id = (s.location.search as { readonly id?: unknown }).id;
      return s.location.pathname === "/conversa" && typeof id === "string" ? id : undefined;
    },
  });
}

export function ProvedorConversasGravadas({ children }: { readonly children: ReactNode }) {
  const api = useApi();
  const { painel, recargaConversas } = useApp();
  const conectado = useEstadoConexao().fase === "conectada";
  const catalogo = useCatalogo();
  const [lista, setLista] = useState<ListaGravadas>({ fase: "carregando" });
  const [recargas, setRecargas] = useState(0);
  const [agora, setAgora] = useState(() => new Date(0));
  const daTela = useConversaDaTela();
  const doPainel = useSyncExternalStore(painel.observar, () => painel.obter().conversa.id);
  const { atividades: todas } = useAtividades();
  const atividades = new Map(
    todas.flatMap((atividade) => {
      const id = conversaDaAtividade(atividade);
      return id === undefined ? [] : [[id, atividade] as const];
    }),
  );
  // A lista recarrega quando uma conversa muda de situação (o título e a data vêm com ela).
  const gatilhoAtividades = [...atividades]
    .map(([id, atividade]) => `${id}:${atividade.situacao}`)
    .sort()
    .join(",");

  useEffect(() => {
    if (!conectado) return;
    let vale = true;
    api
      .chamar((cliente) => cliente["conversa.listar"]({}))
      .then(
        (conversas) => {
          if (!vale) return;
          setLista({ fase: "pronta", conversas });
          setAgora(new Date());
        },
        (erro: unknown) => vale && setLista({ fase: "falhou", erro: explicarErro(erro) }),
      );
    return () => {
      vale = false;
    };
    // `daTela`, `doPainel`, `recargas` e `gatilhoAtividades` são só gatilhos da recarga (outra conversa na tela
    // ou no painel, uma conversa que saiu ou mudou de situação): o corpo não os lê.
    // oxlint-disable-next-line react/exhaustive-effect-dependencies
  }, [api, conectado, daTela, doPainel, recargas, gatilhoAtividades]);

  const recarregar = useCallback(() => setRecargas((n) => n + 1), []);

  // O módulo que mudou as conversas pede; a janela que volta ao foco, ou fica visível, recarrega.
  useEffect(() => recargaConversas.observar(recarregar), [recargaConversas, recarregar]);
  useEffect(() => {
    const aoVoltar = () => {
      if (document.visibilityState === "visible") recarregar();
    };
    window.addEventListener("focus", aoVoltar);
    document.addEventListener("visibilitychange", aoVoltar);
    return () => {
      window.removeEventListener("focus", aoVoltar);
      document.removeEventListener("visibilitychange", aoVoltar);
    };
  }, [recarregar]);

  // Na virada do dia, "Hoje" vira "Esta semana" sem esperar outra carga.
  useEffect(() => {
    if (agora.getTime() === 0) return;
    const amanha = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() + 1);
    const espera = setTimeout(() => setAgora(new Date()), amanha.getTime() - agora.getTime() + 1_000);
    return () => clearTimeout(espera);
  }, [agora]);

  return <Contexto value={{ lista, atividades, catalogo, agora, recarregar }}>{children}</Contexto>;
}

export function useConversasGravadas(): ConversasGravadas {
  const valor = use(Contexto);
  if (valor === null) throw new Error("useConversasGravadas fora do ProvedorConversasGravadas");
  return valor;
}
