/**
 * As conversas gravadas no servidor (`conversa.listar`), carregadas uma vez na moldura para todas as telas:
 * a lista "Seus trabalhos" e a origem no cabeçalho de `/conversa` leem daqui, sem uma chamada cada. Na mesma
 * carga vêm os trabalhos dos módulos (a revisão de PPC), pela função que a composição pôs no contexto
 * (`trabalhosDosModulos`); se eles falham, ficam os da carga anterior (na primeira, a lista fica só com as
 * conversas).
 * Carrega também quando a lista está recolhida. Recarrega quando a conversa da tela ou a do painel muda,
 * quando as atividades mudam (uma conversa começa a responder, pede permissão, termina; a leitura com IA de
 * uma revisão começa ou para; o título e a data vêm com elas), quando a janela volta a ter foco ou fica
 * visível (o que outra janela apagou) e quando alguém pede: `recarregar`, depois de apagar, e um módulo, pelo
 * `RecargaConversas` do contexto (a revisão nova, a apagada ou a refeita com outro curso).
 *
 * `agora` é a referência de "hoje" dos grupos por data: muda a cada carga e na virada do dia.
 * Traz junto o catálogo de tarefas, que dá o subtítulo e o título da conversa nascida de um cartão, e a
 * escolha de mostrar ou esconder as conversas de cada trabalho, que vale enquanto a janela está aberta.
 */
import type { Atividade, ResumoConversa } from "@simplifica-if/contratos-app";
import { useRouterState } from "@tanstack/react-router";
import { createContext, type ReactNode, use, useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { conversaDaAtividade } from "../atividades/ControleAtividades.ts";
import { explicarErro, type MensagemErro } from "../conexao/erros.ts";
import { useApi, useApp, useAtividades, useEstadoConexao } from "../contexto.tsx";
import { type Catalogo, useCatalogo } from "../tarefas/catalogo.ts";
import type { TrabalhoDeModulo } from "./itens.ts";

export type ListaGravadas =
  | { readonly fase: "carregando" }
  | { readonly fase: "pronta"; readonly conversas: ReadonlyArray<ResumoConversa> }
  | { readonly fase: "falhou"; readonly erro: MensagemErro };

export interface ConversasGravadas {
  readonly lista: ListaGravadas;
  /**
   * Os trabalhos dos módulos; vazio enquanto as conversas carregam e se a primeira carga deles falhou. Na falha
   * de uma recarga, ficam os da carga anterior.
   */
  readonly trabalhos: ReadonlyArray<TrabalhoDeModulo>;
  /** A atividade de cada conversa (a que roda, pede permissão, terminou sem ser vista), pelo id. */
  readonly atividades: ReadonlyMap<string, Atividade>;
  /** As atividades pela rota (a leitura com IA de uma revisão, pela rota da revisão). */
  readonly atividadesPorRota: ReadonlyMap<string, Atividade>;
  /** As rotas que têm alguma atividade rodando ou pedindo permissão (bloqueiam arquivar). */
  readonly rotasEmAndamento: ReadonlySet<string>;
  /** A escolha de mostrar (`true`) ou esconder as conversas de cada trabalho, pelo id dele, nesta janela. */
  readonly escolhas: ReadonlyMap<string, boolean>;
  readonly escolher: (trabalho: string, aberta: boolean) => void;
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
  const { painel, recargaConversas, trabalhosDosModulos } = useApp();
  const conectado = useEstadoConexao().fase === "conectada";
  const catalogo = useCatalogo();
  const [lista, setLista] = useState<ListaGravadas>({ fase: "carregando" });
  const [trabalhos, setTrabalhos] = useState<ReadonlyArray<TrabalhoDeModulo>>([]);
  const [escolhas, setEscolhas] = useState<ReadonlyMap<string, boolean>>(new Map());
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
  // Uma atividade por rota: a que espera a pessoa vale mais que a que só roda.
  const atividadesPorRota = new Map<string, Atividade>();
  const rotasEmAndamento = new Set<string>();
  for (const atividade of todas) {
    const ja = atividadesPorRota.get(atividade.rota);
    if (ja === undefined || ja.situacao === "andamento") atividadesPorRota.set(atividade.rota, atividade);
    if (atividade.situacao === "andamento" || atividade.situacao === "permissao") rotasEmAndamento.add(atividade.rota);
  }
  // A lista recarrega quando uma atividade muda de situação (o título e a data vêm com ela).
  const gatilhoAtividades = todas
    .map((atividade) => `${atividade.id}:${atividade.situacao}`)
    .sort()
    .join(",");

  useEffect(() => {
    if (!conectado) return;
    let vale = true;
    // Juntas, para as conversas de um trabalho não aparecerem no primeiro nível antes de ele chegar.
    Promise.all([
      api.chamar((cliente) => cliente["conversa.listar"]({})),
      // A falha (passageira) deixa os trabalhos da carga anterior: as conversas não sobem ao primeiro nível.
      trabalhosDosModulos().catch(() => undefined),
    ]).then(
      ([conversas, dosModulos]) => {
        if (!vale) return;
        setLista({ fase: "pronta", conversas });
        if (dosModulos !== undefined) setTrabalhos(dosModulos);
        setAgora(new Date());
      },
      (erro: unknown) => vale && setLista({ fase: "falhou", erro: explicarErro(erro) }),
    );
    return () => {
      vale = false;
    };
    // `daTela`, `doPainel`, `recargas` e `gatilhoAtividades` são só gatilhos da recarga (outra conversa na tela
    // ou no painel, uma atividade que saiu ou mudou de situação): o corpo não os lê.
    // oxlint-disable-next-line react/exhaustive-effect-dependencies
  }, [api, trabalhosDosModulos, conectado, daTela, doPainel, recargas, gatilhoAtividades]);

  const recarregar = useCallback(() => setRecargas((n) => n + 1), []);
  const escolher = useCallback(
    (trabalho: string, aberta: boolean) => setEscolhas((antes) => new Map(antes).set(trabalho, aberta)),
    [],
  );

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

  return (
    <Contexto
      value={{
        lista,
        trabalhos,
        atividades,
        atividadesPorRota,
        rotasEmAndamento,
        escolhas,
        escolher,
        catalogo,
        agora,
        recarregar,
      }}
    >
      {children}
    </Contexto>
  );
}

export function useConversasGravadas(): ConversasGravadas {
  const valor = use(Contexto);
  if (valor === null) throw new Error("useConversasGravadas fora do ProvedorConversasGravadas");
  return valor;
}
