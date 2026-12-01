/**
 * O painel do app na moldura (`docs/plans/multitarefa.md`, "Painel do app"): a coluna de largura
 * ajustável à direita da tela, presa ao `ControlePainel` do contexto, montada uma vez ao lado do
 * `<Outlet />` (`routes/__root.tsx`), que segue aberta de uma tela a outra e de uma conversa a outra.
 *
 * - Abas: Ler (o leitor `ifpr://`, com a trilha e os documentos marcados), Conversar (a conversa ao lado,
 *   `AbaConversar.tsx`; o clique nela, ou a escolha pelas setas, que deixa o foco na aba, com o rascunho
 *   intocado, traz o contexto da tela, salvo em `/conversa`, que já tem a caixa dela) e Pasta (a pasta da
 *   conversa da aba Conversar; sem ela, a da conversa da tela). Uma fileira só: as abas à esquerda e, à
 *   direita, as ferramentas do Ler. O painel se fecha pelo botão do cabeçalho do app (⌘\).
 *   Na janela compacta, sem o cabeçalho do app, "Buscar ou ir para…" abre a paleta (⌘K), com os resultados indo para o Ler.
 * - Coluna ou sobreposição: quando a tela principal ficaria com menos de `MINIMO_TELA` px, a lista "Seus
 *   trabalhos" recolhe primeiro; depois, o painel na largura padrão encolhe até 26rem para continuar coluna
 *   (`largura`); só então ele vem por cima, da borda direita, com sombra (`estreito`). "Prender ao lado" o
 *   fixa como coluna, e o app lembra. Quem decide é a moldura (`trabalhos/ListaNaMoldura.tsx`).
 * - No modo compacto da janela (`janela-compacta.ts`), o painel cobre a coluna inteira, e fechá-lo é
 *   "Voltar" (←, à esquerda) à tela que estava embaixo (a lista da revisão); as abas vão sem ícone e a busca
 *   só com a lupa, e as ferramentas do Ler descem para uma segunda linha quando não cabem em 320 px.
 * - Teclado: ao abrir, o foco vem ao painel; ao fechar, volta para onde estava. Por cima, Esc (depois de
 *   fechar a busca no texto) e um clique fora recolhem. Sem `aria-modal`: a tela continua usável, e o ⌘F
 *   dela também (`BuscaPainel.tsx` cede o atalho a um modal).
 */
import { useRouterState } from "@tanstack/react-router";
import { ArrowLeftIcon, BookOpenIcon, FolderIcon, MessageSquareIcon, PanelRightIcon, SearchIcon } from "lucide-react";
import { type KeyboardEvent, type ReactNode, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { CHAVE_LARGURA_LEITURA, ColunaLateral } from "../components/ColunaLateral.tsx";
import { PainelLeitura } from "../components/PainelLeitura.tsx";
import { PainelPasta } from "../components/PainelPasta.tsx";
import { Button } from "../components/ui/button.tsx";
import { useApp, useControleConversa, useEstadoConversa, useJanelaCompacta, usePainel } from "../contexto.tsx";
import type { ControleConversa } from "../conversa/ControleConversa.ts";
import { usePaleta } from "../explorar/Paleta.tsx";
import { ariaAtalho, ATALHO_PAINEL, ATALHO_PALETA } from "../lib/teclado.ts";
import { emCamada, haDialogoAberto } from "../lib/camadas.ts";
import { cn } from "../lib/utils.ts";
import { AbaConversar } from "./AbaConversar.tsx";
import { useAbrirLink } from "./abrirLink.ts";
import { mostrarConversar } from "./conversar.ts";
import type { AbaPainel, ControlePainel, EstadoPainel } from "./ControlePainel.ts";

const ABAS: ReadonlyArray<{ readonly aba: AbaPainel; readonly nome: string; readonly Icone: typeof BookOpenIcon }> = [
  { aba: "ler", nome: "Ler", Icone: BookOpenIcon },
  { aba: "conversar", nome: "Conversar", Icone: MessageSquareIcon },
  { aba: "pasta", nome: "Pasta", Icone: FolderIcon },
];

/**
 * A decisão da moldura (`trabalhos/largura.ts`): `estreito`, com o painel em coluna, mesmo encolhido, a tela
 * ficaria abaixo de `MINIMO_TELA` px; `largura`, a do painel na largura padrão encolhido para continuar coluna.
 */
export function PainelDoApp({
  estreito,
  largura,
}: {
  readonly estreito: boolean;
  readonly largura: number | undefined;
}) {
  const [estado, painel] = usePainel();
  if (!estado.aberto) return null;
  return <Painel estado={estado} painel={painel} estreito={estreito} largura={largura} />;
}

function Painel({
  estado,
  painel,
  estreito,
  largura,
}: {
  readonly estado: EstadoPainel;
  readonly painel: ControlePainel;
  readonly estreito: boolean;
  readonly largura: number | undefined;
}) {
  const caixa = useRef<HTMLDivElement>(null);
  const raiz = useRef<HTMLElement>(null);
  const [{ ligada: compacta }] = useJanelaCompacta();
  const sobreposto = compacta || (estreito && !estado.preso);
  const { abrir: abrirPaleta } = usePaleta();
  const abrirLink = useAbrirLink();
  const app = useApp();
  const id = useId();
  // Onde a aba Ler põe as ferramentas dela, na fileira das abas.
  const [ferramentas, setFerramentas] = useState<HTMLDivElement | null>(null);
  // Em `/conversa`, a tela já tem a caixa da conversa dela: escolher a aba Conversar não traz o contexto da
  // tela para o rascunho ao lado, que fica vazio até a pessoa pedir outra conversa (`AbaConversar`).
  const naConversa = useRouterState({ select: (s) => s.location.pathname === "/conversa" });

  // O foco vem ao painel ao abrir e volta, ao fechar, para onde estava (se ainda está na tela e o foco não
  // foi para outro lugar no meio tempo). A origem se lê antes dos efeitos de dentro, porque o leitor puxa
  // o foco para si ao abrir um link. O painel que a continuidade reabriu, sem gesto, deixa o foco na tela.
  const origem = useRef<Element | null>(null);
  useLayoutEffect(() => {
    origem.current = document.activeElement;
  }, []);
  useEffect(() => {
    const anterior = origem.current;
    const elemento = raiz.current;
    if (elemento !== null && !elemento.contains(document.activeElement) && !painel.abertoPelaContinuidade())
      elemento.focus({ preventScroll: true });
    return () => {
      const foco = document.activeElement;
      const perdido = foco === null || foco === document.body || (elemento?.contains(foco) ?? false);
      if (perdido && anterior instanceof HTMLElement && anterior.isConnected) anterior.focus({ preventScroll: true });
    };
  }, [painel]);

  // Por cima, um clique fora recolhe, salvo quando o próprio clique pediu o painel (um link que abre nele,
  // mesmo o que ele já mostra; o botão da pasta), começou dentro dele (a seleção arrastada para fora) ou
  // foi num diálogo ou menu por cima (`lib/camadas.ts`), no trilho ou na lista "Seus trabalhos".
  // No modo compacto, o painel cobre a tela inteira: fora dele, só a moldura (o alfinete, ⤢).
  useEffect(() => {
    if (!sobreposto || compacta) return;
    let antes: { readonly estado: EstadoPainel; readonly pedidos: number } | undefined;
    const aoApertar = (evento: PointerEvent) => {
      const dentro = evento.target instanceof Node && (caixa.current?.contains(evento.target) ?? false);
      const modal = haDialogoAberto();
      antes = dentro || modal ? undefined : { estado: painel.obter(), pedidos: painel.pedidosFeitos() };
    };
    // Depois dos handlers do React, que ficam na raiz do app, dentro do `document`.
    const aoClicar = (evento: MouseEvent) => {
      const alvo = evento.target;
      const mexeu = antes === undefined || painel.obter() !== antes.estado || painel.pedidosFeitos() !== antes.pedidos;
      antes = undefined;
      if (mexeu || !(alvo instanceof Element) || caixa.current?.contains(alvo)) return;
      // O trilho e a lista "Seus trabalhos" (ao lado ou por cima) não são fora: abrir a lista não fecha o painel.
      if (emCamada(alvo) || alvo.closest("[data-trilho], [data-lista-trabalhos], [data-botao-trabalhos]") !== null)
        return;
      painel.fechar();
    };
    document.addEventListener("pointerdown", aoApertar, true);
    document.addEventListener("click", aoClicar);
    return () => {
      document.removeEventListener("pointerdown", aoApertar, true);
      document.removeEventListener("click", aoClicar);
    };
  }, [sobreposto, compacta, painel]);

  // Esc recolhe o painel por cima, depois de a busca no texto (que o consome) fechar.
  const aoTeclar = (evento: KeyboardEvent<HTMLDivElement>) => {
    if (!sobreposto || evento.key !== "Escape" || evento.defaultPrevented) return;
    if (!(evento.target instanceof Node) || !evento.currentTarget.contains(evento.target)) return;
    evento.preventDefault();
    painel.fechar();
  };

  // Conversar, com o rascunho intocado, traz o contexto da tela (`mostrarConversar`), salvo em `/conversa`.
  const escolher = (aba: AbaPainel, opcoes?: { readonly focar: false }) =>
    aba === "conversar" && !naConversa ? mostrarConversar(app, opcoes) : painel.mostrar(aba);

  // As setas andam entre as abas, que se escolhem ao receber o foco, como no clique, mas o foco fica na aba.
  const aoTeclarAbas = (evento: KeyboardEvent<HTMLDivElement>) => {
    const passo = { ArrowLeft: -1, ArrowRight: 1 }[evento.key];
    if (passo === undefined) return;
    evento.preventDefault();
    const i = ABAS.findIndex((a) => a.aba === estado.aba);
    const proxima = ABAS[(i + passo + ABAS.length) % ABAS.length]!.aba;
    escolher(proxima, { focar: false });
    document.getElementById(`${id}-aba-${proxima}`)?.focus();
  };

  return (
    <div
      ref={caixa}
      data-painel-app=""
      data-sobreposto={sobreposto ? "" : undefined}
      onKeyDown={aoTeclar}
      className={cn(
        "h-full",
        compacta ? "absolute inset-0 z-30" : sobreposto ? "absolute inset-y-0 right-0 z-30 shadow-2xl" : "shrink-0",
      )}
    >
      <Coluna compacta={compacta} largura={largura}>
        <aside
          ref={raiz}
          tabIndex={-1}
          aria-label="Painel ao lado"
          // A raiz do leitor do Ler (`leitor/instancia.ts`) é o painel inteiro: as ferramentas dele, na fileira
          // das abas, contam como dele para o ⌘F (`BuscaPainel.tsx`).
          data-leitor={estado.aba === "ler" ? "" : undefined}
          className="@container/painel flex h-full w-full flex-col border-border border-l bg-card text-card-foreground outline-none"
        >
          {/* Uma fileira só: as abas à esquerda; à direita, as ferramentas da aba Ler (`PainelLeitura` as põe em
              `ferramentas`) e as do painel. Fechar é pelo botão do cabeçalho do app (⌘\); na janela compacta, sem
              ele, pelo "Voltar". Sem espaço (a coluna compacta), as ferramentas descem para uma segunda linha. */}
          <header className="flex flex-wrap items-center gap-1 border-border border-b px-2 py-1.5">
            {compacta ? (
              // Na coluna de 320 a 380 px, só o ícone: o nome fica para o leitor de tela e na dica.
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Voltar"
                title={`Fechar o painel e voltar à tela (${ATALHO_PAINEL})`}
                aria-keyshortcuts={ariaAtalho("\\")}
                onClick={painel.fechar}
              >
                <ArrowLeftIcon />
              </Button>
            ) : null}
            <div role="tablist" aria-label="Abas do painel" className="flex min-w-0 gap-0.5" onKeyDown={aoTeclarAbas}>
              {ABAS.map(({ aba, nome, Icone }) => (
                <button
                  key={aba}
                  type="button"
                  role="tab"
                  id={`${id}-aba-${aba}`}
                  aria-selected={estado.aba === aba}
                  aria-controls={`${id}-conteudo`}
                  tabIndex={estado.aba === aba ? 0 : -1}
                  onClick={() => escolher(aba)}
                  className="flex items-center gap-1.5 rounded-md px-2 py-1 font-medium text-muted-foreground text-sm hover:bg-muted hover:text-foreground aria-selected:bg-accent aria-selected:text-accent-foreground"
                >
                  {/* No painel estreito, só o nome: a fileira guarda o lugar das ferramentas do Ler. */}
                  {compacta ? null : <Icone aria-hidden className="hidden size-3.5 @[30rem]/painel:block" />}
                  {nome}
                </button>
              ))}
            </div>
            <div className="ml-auto flex shrink-0 items-center gap-0.5">
              <div ref={setFerramentas} className="contents" />
              {/* Só na janela compacta, que não tem o cabeçalho do app com a busca (⌘K). */}
              {compacta ? (
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Buscar ou ir para…"
                  title={`Buscar ou ir para… (${ATALHO_PALETA})`}
                  aria-keyshortcuts={ariaAtalho("K")}
                  onClick={() => abrirPaleta("", { aoLado: true })}
                >
                  <SearchIcon />
                </Button>
              ) : null}
              {estreito && !compacta ? (
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Prender ao lado"
                  aria-pressed={estado.preso}
                  title={
                    estado.preso
                      ? "Preso ao lado, como coluna: clique para o painel voltar a vir por cima"
                      : "Prender ao lado, como coluna, em vez de por cima da tela"
                  }
                  onClick={() => painel.prender(!estado.preso)}
                >
                  <PanelRightIcon />
                </Button>
              ) : null}
            </div>
          </header>
          <div
            id={`${id}-conteudo`}
            role="tabpanel"
            aria-labelledby={`${id}-aba-${estado.aba}`}
            className="flex min-h-0 flex-1 flex-col"
          >
            {estado.aba === "ler" ? (
              <PainelLeitura
                historico={estado.historico}
                abertos={estado.abertos}
                marcados={estado.marcados}
                // O "outro" lugar do Ler é a tela; no modo compacto, só o painel cabe na coluna.
                aoAbrirLink={(link, onde) =>
                  onde === "tela" || onde === "janela" || (onde === "outro" && !compacta)
                    ? abrirLink(link, onde === "janela" ? "janela" : "tela")
                    : painel.abrirLink(link)
                }
                aoVoltar={painel.voltar}
                aoAvancar={painel.avancar}
                aoMarcar={painel.marcar}
                aoDesmarcar={painel.desmarcar}
                aoFecharDocumento={painel.fecharDocumento}
                aoTelaCheia={(link) => {
                  painel.fechar();
                  abrirLink(link, "tela");
                }}
                semFoco={painel.abertoPelaContinuidade}
                ferramentas={ferramentas}
              />
            ) : estado.aba === "conversar" ? (
              <AbaConversar naConversa={naConversa} />
            ) : (
              <AbaPasta conversaDoPainel={estado.conversa.id} pedida={estado.pastaDe} />
            )}
          </div>
        </aside>
      </Coluna>
    </div>
  );
}

/** A coluna de largura ajustável (encolhida pela moldura, `largura`); no modo compacto, a da janela inteira. */
function Coluna({
  compacta,
  largura,
  children,
}: {
  readonly compacta: boolean;
  readonly largura: number | undefined;
  readonly children: ReactNode;
}) {
  if (compacta) return <div className="h-full w-full">{children}</div>;
  return (
    <ColunaLateral
      chave={CHAVE_LARGURA_LEITURA}
      classePadrao="w-[min(40rem,38vw)]"
      rotulo="Largura do painel ao lado"
      larguraPadrao={largura}
    >
      {children}
    </ColunaLateral>
  );
}

/**
 * A pasta da conversa pedida ("Pasta" da tela cheia); sem pedido, a da aba Conversar; sem ela, a da
 * conversa da tela; sem nenhuma, o que fazer para ver uma. Com as duas conversas, diz de qual é e leva à outra.
 */
function AbaPasta({
  conversaDoPainel,
  pedida,
}: {
  readonly conversaDoPainel: string | undefined;
  readonly pedida: string | undefined;
}) {
  const { painel } = useApp();
  const daTela = useRouterState({
    select: (s) => {
      const id = (s.location.search as { readonly id?: unknown }).id;
      return s.location.pathname === "/conversa" && typeof id === "string" ? id : undefined;
    },
  });
  const escolhida = pedida !== undefined && (pedida === conversaDoPainel || pedida === daTela) ? pedida : undefined;
  const id = escolhida ?? conversaDoPainel ?? daTela;
  const controle = useControleConversa(id);
  if (controle === undefined || id === undefined) {
    return (
      <p className="px-4 py-6 text-muted-foreground text-sm">
        Abra uma conversa para ver aqui a pasta dela: o que você trouxe e o que a IA gravou.
      </p>
    );
  }
  const duas = conversaDoPainel !== undefined && daTela !== undefined && conversaDoPainel !== daTela;
  const outra = id === conversaDoPainel ? daTela : conversaDoPainel;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {duas && outra !== undefined ? (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-border border-b px-3 py-1.5 text-small">
          <span className="text-muted-foreground">
            {id === conversaDoPainel ? "Pasta da conversa ao lado" : "Pasta da conversa da tela"}
          </span>
          <Button size="xs" variant="ghost" onClick={() => painel.mostrarPasta(outra)}>
            {id === conversaDoPainel ? "Ver a da conversa da tela" : "Ver a da conversa ao lado"}
          </Button>
        </div>
      ) : null}
      <PastaDaConversa controle={controle} />
    </div>
  );
}

function PastaDaConversa({ controle }: { readonly controle: ControleConversa }) {
  const estado = useEstadoConversa(controle);
  if (estado.sessao === undefined) return null;
  return (
    // Uma por conversa: a confirmação do "Desfazer", o aviso e a lista de uma não passam à outra.
    <PainelPasta
      key={estado.sessao}
      sessao={estado.sessao}
      atualizar={`${estado.fase}:${estado.itens.length}`}
      emTurno={estado.fase === "respondendo" || estado.fase === "interrompendo"}
    />
  );
}
