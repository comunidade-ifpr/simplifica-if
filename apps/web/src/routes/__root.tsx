/**
 * A moldura das telas (`docs/plans/navegacao.md`): o cabeçalho com o logo do app, a busca na base (Ctrl/Cmd+K,
 * a paleta do Explorar), o que está em andamento (`atividades/EmAndamento.tsx`), o estado da conexão e o
 * botão do painel; o aviso de conexão; à esquerda, o trilho com os lugares do app (`trabalhos/Trilho.tsx`:
 * Início, Tarefas, Explorar, Ajuda e Configurações) e a lista "Seus trabalhos"
 * (`trabalhos/ListaNaMoldura.tsx`), ao lado ou por cima da tela conforme a largura, que o botão ◧ do canto
 * esquerdo do cabeçalho (o par do botão do painel, no canto direito) e Ctrl/Cmd+B mostram e escondem; a tela da rota e, à direita dela, o painel do app (`painel/PainelDoApp.tsx`), que Ctrl/Cmd+\
 * mostra e esconde; Ctrl/Cmd+J abre a aba Conversar com o contexto da tela. As conversas gravadas se
 * carregam uma vez aqui (`trabalhos/ConversasGravadas.tsx`), para a lista e as telas. No desktop, o
 * cabeçalho é a barra de título da janela (`barra-titulo.ts`), os quatro atalhos também vêm do menu Ver, o
 * clique num aviso do sistema leva à rota dele, e "Abrir em nova janela" (menu Arquivo, ⇧⌘N ou
 * Ctrl+Shift+N) abre a tela atual numa janela nova.
 *
 * A moldura liga a continuidade ao roteador (`continuidade/ControleContinuidade.ts`): ao reabrir, volta à
 * última rota e ao painel; ao navegar e ao fechar o app (no desktop, pela ponte), grava onde a pessoa está.
 *
 * No modo compacto da janela (`janela-compacta.ts`, só no desktop), a moldura reage ao estado, e não à rota:
 * o cabeçalho vira uma barra estreita com o título, o alfinete ("sempre por cima") e ⤢ (voltar ao app
 * inteiro), sem o trilho nem a lista, e o painel cobre a coluna inteira (a tela embaixo fica inerte). Navegar para
 * fora da vista compacta desliga o modo antes.
 *
 * No primeiro uso por fazer, qualquer rota leva às boas-vindas, que abrem em tela cheia, só com o logo
 * (`MolduraDasBoasVindas`), sem a paleta nem o atalho dela; revistas de Configurações, ganham "Fechar". Ao
 * abrir o app, a mesma moldura, só com o logo, espera as preferências: a moldura completa só aparece com o
 * primeiro uso feito, ou sem como saber (sem servidor, com a conexão que falhou ou a leitura que falhou).
 *
 * O erro de uma tela fica na área dela (a `CatchBoundary` em volta do `<Outlet />`), com o cabeçalho e o
 * painel de pé; o `errorComponent` da raiz só pega o que escapar disso.
 */
import {
  CatchBoundary,
  createRootRoute,
  type ErrorComponentProps,
  Link,
  Outlet,
  useNavigate,
  useRouter,
  useRouterState,
} from "@tanstack/react-router";
import {
  Maximize2Icon,
  PanelLeftCloseIcon,
  PanelLeftOpenIcon,
  PanelRightCloseIcon,
  PanelRightOpenIcon,
  PinIcon,
  PinOffIcon,
  SearchIcon,
  XIcon,
} from "lucide-react";
import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { AnunciosAtividades, EmAndamento } from "../atividades/EmAndamento.tsx";
import { type BarraTitulo, useBarraTitulo } from "../barra-titulo.ts";
import { AvisoConexao } from "../components/AvisoConexao.tsx";
import { EsperaPreferencias } from "../components/EsperaPreferencias.tsx";
import { AvisoContinuidade } from "../continuidade/AvisoContinuidade.tsx";
import { IndicadorConexao } from "../components/IndicadorConexao.tsx";
import { Alert, AlertDescription, AlertTitle } from "../components/ui/alert.tsx";
import { Button } from "../components/ui/button.tsx";
import { DetalhesTecnicos } from "../components/AvisoErro.tsx";
import { explicarErro } from "../conexao/erros.ts";
import { useApi, useApp, useEstadoConexao, useJanelaCompacta, usePainel } from "../contexto.tsx";
import { registrarErro, textoDoErro } from "../diagnostico.ts";
import { ProvedorPaleta, usePaleta } from "../explorar/Paleta.tsx";
import { ContextoMemoria, memoriaDa } from "../leitor/carga.ts";
import logoEscuro from "../marca/logo-escuro.svg";
import logo from "../marca/logo.svg";
import { haDialogoAberto } from "../lib/camadas.ts";
import {
  ariaAtalho,
  ATALHO_PAINEL,
  ATALHO_PALETA,
  ATALHO_TRABALHOS,
  eAtalhoTrabalhos,
  eComando,
  eNovaJanela,
} from "../lib/teclado.ts";
import { rotaParaGuardar } from "../continuidade/conferir.ts";
import { abrirEmNovaJanela, useAbrirRota } from "../painel/abrirLink.ts";
import { contextoParaConversar } from "../painel/conversar.ts";
import { PainelDoApp } from "../painel/PainelDoApp.tsx";
import { cn } from "../lib/utils.ts";
import { ponteDesktop } from "../ponte-desktop.ts";
import { primeiroUsoPendente, usePreferencias } from "../tarefas/perfil.ts";
import { ProvedorConversasGravadas } from "../trabalhos/ConversasGravadas.tsx";
import { ListaAoLado, ListaPorCima, useColunasDaMoldura } from "../trabalhos/ListaNaMoldura.tsx";
import { Trilho } from "../trabalhos/Trilho.tsx";

export const Route = createRootRoute({
  component: Moldura,
  notFoundComponent: () => <p className="p-6">Página não encontrada.</p>,
  // O padrão do roteador é em inglês.
  errorComponent: ErroDaTela,
});

/** As props do cabeçalho que o tornam barra de título no desktop; no navegador, nenhuma. */
function propsBarraTitulo(barra: BarraTitulo | undefined) {
  if (barra === undefined) return {};
  return {
    "data-botoes": barra.botoes,
    "data-tela-cheia": barra.telaCheia ? "" : undefined,
  };
}

/** Sem o cabeçalho, uma faixa vazia da altura da barra, para arrastar a janela e não cobrir os semáforos. */
function FaixaArrastavel() {
  const barra = useBarraTitulo();
  if (barra === undefined) return null;
  return <div aria-hidden className="drag-region h-12 shrink-0 border-border border-b bg-background" />;
}

/** O erro que escapou da tela (na própria moldura): a faixa da janela e o aviso. */
function ErroDaTela(props: ErrorComponentProps) {
  return (
    <div className="flex h-dvh flex-col">
      <FaixaArrastavel />
      <AvisoErroDaTela {...props} />
    </div>
  );
}

function AvisoErroDaTela({ error, reset }: ErrorComponentProps) {
  const mensagem = explicarErro(error);
  useEffect(() => {
    registrarErro(`erro na tela ${window.location.pathname}: ${textoDoErro(error)}`);
  }, [error]);
  return (
    <div className="p-6">
      <Alert variant="error">
        <AlertTitle>Algo deu errado nesta tela</AlertTitle>
        <AlertDescription>
          <p>{mensagem.texto}</p>
          <DetalhesTecnicos detalhe={mensagem.detalhe} codigo={mensagem.codigo} />
          <div>
            <Button size="sm" variant="outline" onClick={reset}>
              Tentar de novo
            </Button>
          </div>
        </AlertDescription>
      </Alert>
    </div>
  );
}

// O botão do painel, em ícone, à direita; aberto, com o grifo ao fundo.
// O ícone não recebe o clique: os botões ◧ e ◨ trocam de ícone ao clicar, e o `svg` que sai da página antes
// do `click` não seria reconhecido como parte do botão pelo clique fora da lista e do painel.
const classeIcone =
  "flex size-8 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-accent hover:text-foreground [&_svg]:pointer-events-none [&_svg]:size-[1.125rem]";

/** O botão da busca no cabeçalho, com o atalho. */
function BotaoBuscar() {
  const { abrir } = usePaleta();
  return (
    <button
      type="button"
      onClick={() => abrir()}
      aria-keyshortcuts={ariaAtalho("K")}
      title={`Buscar ou ir para… (${ATALHO_PALETA})`}
      className="flex min-w-0 shrink items-center gap-2 rounded-full border border-border px-3 py-1 text-muted-foreground text-sm hover:border-input hover:text-foreground md:w-80"
    >
      <SearchIcon aria-hidden className="size-3.5 shrink-0" />
      {/* Em janela estreita, só a lupa; o nome continua para o leitor de tela e na dica. */}
      <span className="sr-only md:not-sr-only">Buscar ou ir para…</span>
      <kbd className="ml-auto hidden font-sans text-micro md:inline">{ATALHO_PALETA}</kbd>
    </button>
  );
}

function Moldura() {
  // Uma memória das leituras para todos os leitores (a tela e o painel), por conexão.
  const api = useApi();
  return (
    <ContextoMemoria value={memoriaDa(api)}>
      <ProvedorConversasGravadas>
        <MolduraDaRota />
      </ProvedorConversasGravadas>
    </ContextoMemoria>
  );
}

/**
 * Ctrl/Cmd+\ mostra e esconde o painel; Ctrl/Cmd+B, a lista "Seus trabalhos" (`alternarLista`); Ctrl/Cmd+J
 * leva o contexto da tela à aba Conversar (com `preventDefault`: no Chromium, Ctrl+J abre os downloads). No
 * desktop, o menu Ver manda os quatro atalhos, e ⇧⌘N (Ctrl+Shift+N, também do menu Arquivo) abre a tela
 * atual numa janela nova, sem o modo compacto.
 */
function useAtalhosDaMoldura(alternarLista: () => void) {
  const app = useApp();
  const { painel } = app;
  const { abrir } = usePaleta();
  const roteador = useRouter();
  useEffect(() => {
    const novaJanela = () => {
      const { pathname, search } = roteador.state.location;
      return abrirEmNovaJanela(rotaParaGuardar(pathname, search as Record<string, unknown>));
    };
    // Com um diálogo por cima (a paleta, uma confirmação), o painel e a lista ficam como estão: abri-los
    // tiraria o foco do diálogo, e fechar a lista desmontaria a confirmação de apagar que veio dela.
    const semModal = () => !haDialogoAberto();
    const alternar = () => {
      if (semModal()) painel.alternar();
    };
    const conversar = () => {
      if (semModal()) painel.conversar(contextoParaConversar(app));
    };
    const lista = () => {
      if (semModal()) alternarLista();
    };
    const aoTeclar = (evento: KeyboardEvent) => {
      if (eComando(evento, "\\")) {
        evento.preventDefault();
        alternar();
      } else if (eAtalhoTrabalhos(evento)) {
        evento.preventDefault();
        lista();
      } else if (eComando(evento, "j")) {
        evento.preventDefault();
        conversar();
      } else if (eNovaJanela(evento) && novaJanela()) {
        evento.preventDefault();
      }
    };
    window.addEventListener("keydown", aoTeclar);
    const pararMenu = ponteDesktop()?.janela.aoAtalhoDoMenu((atalho) => {
      if (atalho === "painel") alternar();
      else if (atalho === "trabalhos") lista();
      else if (atalho === "conversar") conversar();
      else if (atalho === "novaJanela") novaJanela();
      else abrir();
    });
    return () => {
      window.removeEventListener("keydown", aoTeclar);
      pararMenu?.();
    };
  }, [app, painel, abrir, roteador, alternarLista]);
}

/**
 * No modo compacto, navegar para fora da vista compacta (um link na tela, a paleta, o aviso do sistema,
 * Voltar no histórico) desliga o modo antes: a página feita para a janela inteira não abre na coluna.
 */
function useSaidaDoCompacto() {
  const roteador = useRouter();
  const { janela } = useApp();
  useEffect(
    () =>
      roteador.subscribe("onBeforeNavigate", ({ toLocation }) =>
        janela.navegando({ pathname: toLocation.pathname, search: toLocation.search as Record<string, unknown> }),
      ),
    [roteador, janela],
  );
}

/** Voltar onde se estava ao reabrir, e gravar onde se está (também antes de o desktop fechar). */
function useContinuidadeDaMoldura() {
  const roteador = useRouter();
  const { continuidade } = useApp();
  useEffect(() => {
    const parar = continuidade.ligar(roteador);
    const pararSair = ponteDesktop()?.janela.antesDeSair(continuidade.gravarAgora);
    return () => {
      parar();
      pararSair?.();
    };
  }, [roteador, continuidade]);
}

/** O clique num aviso do sistema (no desktop) leva à rota da conversa ou da revisão (a do painel, a ele). */
function useRotaDoAviso() {
  const abrirRota = useAbrirRota();
  useEffect(() => ponteDesktop()?.janela.aoAbrirRota(abrirRota), [abrirRota]);
}

/** A tela da rota; o erro dela some ao ir para outra. À parte, a URL não redesenha a moldura nem o painel. */
function AreaDaTela() {
  const endereco = useRouterState({ select: (s) => s.location.href });
  return (
    <CatchBoundary getResetKey={() => endereco} errorComponent={AvisoErroDaTela}>
      <Outlet />
    </CatchBoundary>
  );
}

/** O que o botão ◧ do cabeçalho controla: a lista "Seus trabalhos" (`useColunasDaMoldura`). */
interface BotaoDaLista {
  /** O id da lista (`aria-controls`). */
  readonly lista: string;
  /** A lista está à vista (ao lado ou por cima). */
  readonly expandida: boolean;
  readonly aoAlternar: () => void;
}

/**
 * O cabeçalho do app: à esquerda, o botão ◧ da lista "Seus trabalhos" e o logo; a busca no meio; à direita, o
 * que está em andamento, a conexão e o botão ◨ do painel. Os dois botões ficam no mesmo lugar com a coluna
 * aberta ou fechada, como num app de barra lateral, e o ícone mostra o que o clique faz (a seta para fechar
 * ou para abrir), sem grifo; os lugares do app ficam no trilho.
 */
function CabecalhoCompleto({
  barra,
  botaoDaLista,
}: {
  readonly barra: BarraTitulo | undefined;
  readonly botaoDaLista: BotaoDaLista;
}) {
  const [painel, controlePainel] = usePainel();
  return (
    <header
      {...propsBarraTitulo(barra)}
      className={cn(
        "flex shrink-0 items-center gap-x-4 border-border border-b bg-background px-4",
        barra === undefined ? "py-2" : "drag-region barra-titulo h-12 select-none",
      )}
    >
      <div className="flex min-w-0 flex-1 items-center gap-x-3">
        <button
          type="button"
          // O clique fora da lista por cima e o do painel por cima não contam este botão (que alterna).
          data-botao-trabalhos=""
          onClick={botaoDaLista.aoAlternar}
          aria-expanded={botaoDaLista.expandida}
          aria-controls={botaoDaLista.lista}
          aria-label="Seus trabalhos"
          aria-keyshortcuts={ariaAtalho("B")}
          title={`Mostrar ou esconder a lista (${ATALHO_TRABALHOS})`}
          className={classeIcone}
        >
          {botaoDaLista.expandida ? <PanelLeftCloseIcon aria-hidden /> : <PanelLeftOpenIcon aria-hidden />}
        </button>
        <Link to="/" className="shrink-0 rounded-sm">
          {/* O logo de cada tema (`apps/desktop/scripts/gerar-marca.ts`). */}
          <img src={logo} alt="Simplifica IF" draggable={false} className="block h-6 w-auto dark:hidden" />
          <img src={logoEscuro} alt="Simplifica IF" draggable={false} className="hidden h-6 w-auto dark:block" />
        </Link>
      </div>
      <BotaoBuscar />
      <div className="flex min-w-0 flex-1 items-center justify-end gap-x-3">
        <EmAndamento />
        <IndicadorConexao />
        <button
          type="button"
          onClick={controlePainel.alternar}
          aria-pressed={painel.aberto}
          aria-label="Painel ao lado"
          aria-keyshortcuts={ariaAtalho(ATALHO_PAINEL)}
          title={`Painel ao lado (${ATALHO_PAINEL})`}
          className={classeIcone}
        >
          {painel.aberto ? <PanelRightCloseIcon aria-hidden /> : <PanelRightOpenIcon aria-hidden />}
        </button>
      </div>
    </header>
  );
}

/**
 * A barra da janela compacta: o título, "Em andamento" (o pedido de permissão e a resposta pronta não ficam
 * sem sinal na coluna, que com o alfinete preso não dá aviso do sistema), o alfinete e ⤢, entre os botões
 * do sistema (`data-botoes`).
 */
function CabecalhoCompacto({ barra }: { readonly barra: BarraTitulo | undefined }) {
  const [compacta, janela] = useJanelaCompacta();
  return (
    <header
      {...propsBarraTitulo(barra)}
      className="drag-region barra-titulo flex h-12 shrink-0 select-none items-center gap-1 border-border border-b bg-background px-3"
    >
      <p className="min-w-0 flex-1 truncate font-semibold text-sm">{compacta.titulo}</p>
      <EmAndamento compacto />
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Sempre por cima"
        aria-pressed={compacta.naFrente}
        title={
          compacta.naFrente
            ? "Sempre por cima das outras janelas: clique para soltar"
            : "Clique para ficar sempre por cima das outras janelas"
        }
        onClick={() => void janela.fixarNaFrente(!compacta.naFrente)}
      >
        {compacta.naFrente ? <PinIcon /> : <PinOffIcon />}
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Voltar ao app inteiro"
        title="Voltar ao app inteiro, com o tamanho de antes"
        onClick={() => void janela.desligar()}
      >
        <Maximize2Icon />
      </Button>
    </header>
  );
}

/**
 * O primeiro uso por fazer (aviso não aceito ou boas-vindas por ver) leva às boas-vindas de qualquer rota,
 * não só do Início: até o "Entendi" e o fim das boas-vindas, as outras telas não abrem. `pendente` fica
 * `undefined` enquanto as preferências não chegam. `semComoSaber`: sem servidor, a conexão ou a leitura
 * falhou antes de as preferências chegarem (a moldura completa abre; a recusa do servidor, `AvisoNaoAceito`,
 * é a defesa que fica). `revendo`: a visita às boas-vindas com o primeiro uso já feito, decidida ao entrar
 * nelas, e não pelo estado que muda no meio (o fim das boas-vindas, antes de ir à tarefa de exemplo).
 */
function usePrimeiroUso() {
  const { preferencias, erro } = usePreferencias();
  const conexao = useEstadoConexao();
  const nasBoasVindas = useRouterState({ select: (s) => s.location.pathname === "/boas-vindas" });
  const navegar = useNavigate();
  const pendente = primeiroUsoPendente(preferencias);
  useEffect(() => {
    if (pendente === true && !nasBoasVindas) void navegar({ to: "/boas-vindas", replace: true });
  }, [pendente, nasBoasVindas, navegar]);
  // Preso: a moldura não volta a esperar quando a conexão volta e a leitura recomeça.
  const [semComoSaber, setSemComoSaber] = useState(false);
  if (
    !semComoSaber &&
    (erro !== undefined ||
      conexao.fase === "sem-servidor" ||
      conexao.fase === "reconectando" ||
      (conexao.fase === "conectando" && conexao.tentativa > 0))
  )
    setSemComoSaber(true);
  const [revendo, setRevendo] = useState<boolean>();
  if (!nasBoasVindas && revendo !== undefined) setRevendo(undefined);
  if (nasBoasVindas && revendo === undefined && pendente !== undefined) setRevendo(!pendente);
  return { nasBoasVindas, pendente, semComoSaber, revendo: revendo === true };
}

function MolduraDaRota() {
  useRotaDoAviso();
  useSaidaDoCompacto();
  useContinuidadeDaMoldura();
  // Aqui, e não em cada moldura: a escuta da tela cheia não se refaz ao trocar de uma para a outra.
  const barra = useBarraTitulo();
  const { nasBoasVindas, pendente, semComoSaber, revendo } = usePrimeiroUso();
  if (nasBoasVindas) return <MolduraDasBoasVindas barra={barra} revendo={revendo} />;
  // Até as preferências dizerem que o primeiro uso está feito, a moldura completa não aparece: nada do que a
  // pessoa começasse nela se perderia no desvio para as boas-vindas.
  if (pendente === true || (pendente === undefined && !semComoSaber))
    return <MolduraDasBoasVindas barra={barra} esperando />;
  return (
    // A paleta (e o ⌘K) só na moldura completa: nada se abre por cima das boas-vindas.
    // Ela acha também os trabalhos e as tarefas: fica dentro das conversas gravadas.
    <ProvedorPaleta>
      <MolduraCompleta barra={barra} />
    </ProvedorPaleta>
  );
}

/**
 * As boas-vindas em tela cheia: só o logo no cabeçalho (no desktop, ainda a barra de título que arrasta a
 * janela e reserva o lugar dos botões do sistema), sem o trilho, a lista, a busca nem o painel. Revistas de
 * Configurações (o primeiro uso já feito), "Fechar" volta para onde a pessoa estava (sem histórico, ao
 * Início). `esperando`: no lugar da tela, a espera pelas preferências ou pelo desvio para as boas-vindas.
 */
function MolduraDasBoasVindas({
  barra,
  revendo = false,
  esperando = false,
}: {
  readonly barra: BarraTitulo | undefined;
  readonly revendo?: boolean;
  readonly esperando?: boolean;
}) {
  const roteador = useRouter();
  const fechar = () => {
    if (roteador.history.canGoBack()) roteador.history.back();
    else void roteador.navigate({ to: "/" });
  };
  return (
    <div className="relative flex h-dvh flex-col overflow-clip bg-background text-foreground">
      <header
        {...propsBarraTitulo(barra)}
        className={cn(
          "flex h-12 shrink-0 items-center justify-between gap-x-4 bg-background px-4",
          barra === undefined ? "" : "drag-region barra-titulo select-none",
        )}
      >
        <span className="shrink-0">
          <img src={logo} alt="Simplifica IF" draggable={false} className="block h-6 w-auto dark:hidden" />
          <img src={logoEscuro} alt="Simplifica IF" draggable={false} className="hidden h-6 w-auto dark:block" />
        </span>
        {revendo ? (
          <Button variant="ghost" size="sm" title="Sair das boas-vindas e voltar ao app" onClick={fechar}>
            <XIcon /> Fechar
          </Button>
        ) : null}
      </header>
      <div className="flex flex-col gap-2 px-4 pt-3 empty:hidden">
        <AvisoConexao />
      </div>
      <main className="min-h-0 flex-1">{esperando ? <EsperaPreferencias /> : <AreaDaTela />}</main>
    </div>
  );
}

function MolduraCompleta({ barra }: { readonly barra: BarraTitulo | undefined }) {
  const [{ ligada: compacta }] = useJanelaCompacta();
  const { painel } = useApp();
  const painelAberto = useSyncExternalStore(painel.observar, () => painel.obter().aberto);
  const linha = useRef<HTMLDivElement>(null);
  const idLista = useId();
  const colunas = useColunasDaMoldura(linha, compacta);
  useAtalhosDaMoldura(colunas.alternar);
  // A janela nunca rola: cada coluna rola sozinha. `relative` contém o que tem posição absoluta (o
  // `sr-only` do trecho citado no leitor), e `overflow-clip`, ao contrário de `overflow-hidden`, não se
  // deixa rolar por código (o `scrollIntoView` até o trecho levava a moldura junto, com o cabeçalho).
  return (
    <div className="relative flex h-dvh flex-col overflow-clip bg-background text-foreground">
      {compacta ? (
        <CabecalhoCompacto barra={barra} />
      ) : (
        <CabecalhoCompleto
          barra={barra}
          botaoDaLista={{
            lista: idLista,
            expandida: colunas.aoLado || colunas.porCima,
            aoAlternar: colunas.alternar,
          }}
        />
      )}
      <AnunciosAtividades />
      <div className="flex flex-col gap-2 px-4 pt-3 empty:hidden">
        <AvisoConexao />
        <AvisoContinuidade />
      </div>
      <div className="flex min-h-0 flex-1">
        {compacta ? null : <Trilho />}
        {/* A linha que a regra de largura mede: a lista, a tela e o painel (`trabalhos/largura.ts`). */}
        <div ref={linha} className="relative flex min-w-0 flex-1">
          {colunas.aoLado ? <ListaAoLado id={idLista} /> : null}
          {/* A tela é um contêiner (`@container/tela`): as telas se ajustam ao espaço que a lista e o painel deixam. */}
          {/* No modo compacto, o painel aberto cobre a tela: ela sai do teclado e do leitor de tela. */}
          <main className="@container/tela h-full min-w-0 flex-1" inert={compacta && painelAberto}>
            <AreaDaTela />
          </main>
          <PainelDoApp estreito={colunas.painelEstreito} largura={colunas.larguraPainel} />
          {colunas.porCima ? (
            <ListaPorCima id={idLista} focarAlca={colunas.porCimaPeloAjuste} aoFechar={colunas.fecharPorCima} />
          ) : null}
        </div>
      </div>
    </div>
  );
}
