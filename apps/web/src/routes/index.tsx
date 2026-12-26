/**
 * Início do Modo Servidor (M1.9), a tela de começar (`docs/plans/navegacao.md`, decisão 9), centrada na
 * altura da tela: a pergunta "O que você precisa hoje?" com a caixa de pedido (`CaixaPedido`, com anexo e
 * a escolha da IA), pedidos de exemplo que preenchem a caixa e as primeiras tarefas do catálogo para o
 * perfil (M1.8), com a linha do perfil, ou o convite para preenchê-lo, embaixo. Nada repete o trilho: quem
 * só vê a caixa vê o que pedir e o que o app conduz. O que está em curso fica na lista "Seus trabalhos",
 * ao lado em toda tela. "+ Novo", da lista, traz o foco à
 * caixa (`trabalhos/novoPedido.ts`). Com o primeiro uso por fazer, a moldura leva às boas-vindas
 * (`routes/__root.tsx`); ao reabrir o app, o Início espera a continuidade decidir para onde voltar, sem piscar.
 *
 * A data da base fica em Configurações; aqui, só o aviso "Base atualizada"
 * (`configuracoes/AvisoBaseAtualizada.tsx`), depois que uma versão nova entra. A IA (instalar, entrar)
 * fica em Configurações › Sua IA; aqui, só o aviso quando nenhuma está pronta.
 */
import type { EstadoProvider } from "@simplifica-if/contratos-app";
import { createFileRoute, Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useEffect, useId, useState } from "react";
import { AvisoErro } from "../components/AvisoErro.tsx";
import { CaixaPedido } from "../components/CaixaPedido.tsx";
import { AvisoBaseAtualizada } from "../configuracoes/AvisoBaseAtualizada.tsx";
import { Alert, AlertDescription, AlertTitle } from "../components/ui/alert.tsx";
import { buttonVariants } from "../components/ui/button.tsx";
import { explicarErro, type MensagemErro } from "../conexao/erros.ts";
import { useApi, useApp, useContinuidade, useEstadoConexao } from "../contexto.tsx";
import { detectarIa } from "../deteccao.ts";
import { DESCRICOES, iaParaAtualizar, iaPronta, PROVIDERS } from "../providers.ts";
import { CartaoTarefa } from "../tarefas/CartaoTarefa.tsx";
import { atalhosDoInicio, useCatalogo } from "../tarefas/catalogo.ts";
import { Anexos, useAnexos } from "../tarefas/Anexos.tsx";
import { comecarTarefa, EscolhaIa } from "../tarefas/comecar.tsx";
import type { EscolhaDaIa } from "../tarefas/modelos.ts";
import { linhaDoPerfil, primeiroUsoPendente, usePreferencias } from "../tarefas/perfil.ts";
import { tituloDoPedido } from "../tarefas/textos.ts";
import { EsperaPreferencias } from "../components/EsperaPreferencias.tsx";
import { classeColuna } from "../components/Pagina.tsx";
import { cn } from "../lib/utils.ts";
import { tokenDoNovoPedido } from "../trabalhos/novoPedido.ts";

export const Route = createFileRoute("/")({
  component: Inicio,
});

/** Pedidos que a base responde, para quem não sabe por onde começar: o clique só preenche a caixa. */
const PEDIDOS_DE_EXEMPLO = [
  "Quais normas tratam do estágio nos cursos técnicos?",
  "Que campi oferecem o Técnico em Enfermagem?",
  "O que a LDB diz sobre a educação profissional?",
  "Como um PPC deve tratar o acompanhamento de egressos?",
];

/**
 * Nenhuma IA pronta (instalada e com login): o caminho para Configurações › Sua IA. Com um programa antigo
 * demais para o app, o aviso pede para atualizá-lo, salvo se a pessoa deixou de usar essa IA no app.
 */
function AvisoSemIa() {
  const api = useApi();
  const conectado = useEstadoConexao().fase === "conectada";
  const desligadas = usePreferencias().preferencias?.iasDesligadas ?? [];
  /** O que cada detecção achou (sem as que falharam); `undefined` até todas terminarem. */
  const [estados, setEstados] = useState<ReadonlyArray<EstadoProvider>>();
  useEffect(() => {
    if (!conectado) return;
    let vale = true;
    Promise.all(
      PROVIDERS.map((provider) =>
        detectarIa(api, provider).then(
          (estado) => [estado],
          () => [],
        ),
      ),
    ).then((achados) => vale && setEstados(achados.flat()));
    return () => {
      vale = false;
    };
  }, [api, conectado]);
  if (estados === undefined || estados.some(iaPronta)) return null;
  const antiga = iaParaAtualizar(estados.filter((estado) => !desligadas.includes(estado.provider)));
  const programa = antiga === undefined ? undefined : DESCRICOES[antiga.provider].programa;
  return (
    <Alert variant="warning">
      <AlertTitle>{programa === undefined ? "Conecte uma IA" : `Atualize o ${programa}`} para começar</AlertTitle>
      <AlertDescription>
        <p>
          {antiga === undefined
            ? "O Simplifica IF usa a IA da sua conta pessoal (Claude, ChatGPT ou Gemini)."
            : `Este computador tem o ${programa} ${antiga.versao}, e o app precisa do ${antiga.versaoMinima} ou mais novo. Em Sua IA, veja como atualizar ou conecte outra IA.`}
        </p>
        <Link to="/configuracoes" className={buttonVariants({ size: "sm", variant: "outline" })}>
          Ir para Sua IA
        </Link>
      </AlertDescription>
    </Alert>
  );
}

function PedidoDoInicio() {
  const api = useApi();
  const { conversas } = useApp();
  const navegar = useNavigate();
  const [texto, setTexto] = useState("");
  const { anexos, mudar: setAnexos, recusados, soltar, colar, prontos } = useAnexos();
  const [ia, setIa] = useState<EscolhaDaIa>(() => ({ provider: conversas.ultimaIa() }));
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<MensagemErro>();
  // "+ Novo", da lista "Seus trabalhos": o foco vem à caixa, também com o Início já aberto.
  const novoPedido = useRouterState({ select: (s) => tokenDoNovoPedido(s.location.state) });
  // Cada pedido de exemplo escolhido leva o foco de novo à caixa, com o cursor no fim.
  const [exemplos, setExemplos] = useState(0);
  const focar = exemplos === 0 ? novoPedido : `${novoPedido ?? ""}:${exemplos}`;

  const enviar = async () => {
    if (texto.trim() === "" || enviando) return;
    setEnviando(true);
    setErro(undefined);
    try {
      const pedido = { titulo: tituloDoPedido(texto), ia, anexos: await prontos(), texto };
      await comecarTarefa(api, conversas, pedido, (sessao) => navegar({ to: "/conversa", search: { id: sessao } }));
    } catch (falha) {
      setErro(explicarErro(falha));
      setEnviando(false);
    }
  };
  return (
    <div className="flex flex-col gap-3">
      <CaixaPedido
        rotulo="O que você precisa hoje?"
        rotuloFormulario="O que você precisa hoje?"
        placeholder="Pergunte sobre uma norma, um curso ou um PPC"
        linhas={2}
        focar={focar}
        valor={texto}
        aoMudar={setTexto}
        aoEnviar={() => void enviar()}
        enviando={enviando}
        aoSoltarArquivos={soltar}
        aoColarArquivos={colar}
        esquerda={<Anexos anexos={anexos} aoMudar={setAnexos} recusados={recusados} />}
        direita={<EscolhaIa valor={ia} aoMudar={setIa} />}
        abaixo={erro === undefined ? undefined : <AvisoErro erro={erro} />}
      />
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1.5 text-small" data-pedidos-exemplo>
        <span className="text-muted-foreground">Por exemplo:</span>
        {PEDIDOS_DE_EXEMPLO.map((exemplo) => (
          <button
            key={exemplo}
            type="button"
            onClick={() => {
              setTexto(exemplo);
              setExemplos((n) => n + 1);
            }}
            className="rounded-full border border-border bg-card px-2.5 py-0.5 text-left transition-colors hover:border-input hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {exemplo}
          </button>
        ))}
      </p>
    </div>
  );
}

/**
 * As primeiras tarefas do catálogo para o perfil, como atalho (`atalhosDoInicio`), e, embaixo, o perfil
 * que as escolheu ou o convite discreto para preenchê-lo. O catálogo inteiro fica em Tarefas, no trilho.
 */
function TarefasDoInicio() {
  const id = useId();
  const catalogo = useCatalogo();
  const { preferencias } = usePreferencias();
  const perfil = preferencias?.perfil;
  const linha = linhaDoPerfil(perfil);
  const atalhos = catalogo.fase === "pronto" ? atalhosDoInicio(catalogo.tarefas, perfil) : [];
  // Sem atalhos (o catálogo carregando, vazio ou com falha), nem a seção: fica só a linha do perfil.
  return (
    <div className="flex flex-col gap-2.5 empty:hidden">
      {atalhos.length === 0 ? null : (
        <section aria-labelledby={id} className="flex flex-col gap-2.5">
          <h2 id={id} className="font-medium text-muted-foreground text-small">
            Ou comece por uma tarefa pronta
          </h2>
          <ul className="grid gap-3 sm:grid-cols-3">
            {atalhos.map((tarefa) => (
              <li key={tarefa.id}>
                <CartaoTarefa compacto tarefa={tarefa} />
              </li>
            ))}
          </ul>
        </section>
      )}
      {linha !== undefined ? (
        <p className="text-micro text-muted-foreground">
          Seu perfil: <span data-linha-perfil>{linha}</span> ·{" "}
          <Link to="/configuracoes" hash="perfil" className="link-grifo">
            Mudar
          </Link>
        </p>
      ) : preferencias === undefined ? null : (
        <Link to="/configuracoes" hash="perfil" className="link-grifo w-fit text-micro text-muted-foreground">
          Preencha seu perfil para ver primeiro as tarefas da sua função
        </Link>
      )}
    </div>
  );
}

function Inicio() {
  const conexao = useEstadoConexao();
  const { preferencias } = usePreferencias();
  const pendente = primeiroUsoPendente(preferencias);
  const { restaurando } = useContinuidade();
  // Enquanto as preferências carregam (a moldura desvia o primeiro uso para as boas-vindas), nada pisca na tela.
  if (conexao.fase !== "sem-servidor" && (pendente !== false || restaurando)) return <EsperaPreferencias />;
  return (
    <div className="h-full overflow-y-auto">
      {/*
       * Uma coluna só, centrada também na altura (um pouco acima do meio): a pergunta em letras grandes e a
       * caixa de pedido, que é o centro da tela.
       */}
      <div
        className={cn(
          classeColuna("estreita"),
          "flex min-h-full flex-col justify-center gap-6 pt-12 pb-[max(3rem,12vh)]",
        )}
      >
        <h1 className="text-hero">O que você precisa hoje?</h1>
        {conexao.fase === "sem-servidor" ? null : (
          <>
            <AvisoBaseAtualizada />
            <AvisoSemIa />
            <PedidoDoInicio />
            <TarefasDoInicio />
          </>
        )}
      </div>
    </div>
  );
}
