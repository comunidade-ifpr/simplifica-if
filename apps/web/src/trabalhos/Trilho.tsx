/**
 * O trilho (`docs/plans/navegacao.md`, decisão 2): a coluna estreita à esquerda da moldura com os lugares do
 * app, cada ícone com o rótulo escrito embaixo. A coluna tem 84 px, e não os 72 do plano: "Configurações", no
 * menor tamanho de texto do app (`text-micro`, 13 px), não cabe em 72. No alto, Início, Tarefas e Explorar; depois, "Trabalhos",
 * que mostra e esconde a lista "Seus trabalhos" (⌘B); embaixo, Ajuda e Configurações. O lugar da tela fica
 * marcado (grifo e `aria-current`): Início só em `/`, Tarefas no catálogo e no formulário de uma tarefa,
 * Explorar em todas as páginas dele. A revisão e a conversa não marcam nenhum: elas se marcam na lista.
 */
import { Link, useRouterState } from "@tanstack/react-router";
import {
  CircleHelpIcon,
  CompassIcon,
  HouseIcon,
  ListChecksIcon,
  type LucideIcon,
  PanelLeftIcon,
  SettingsIcon,
} from "lucide-react";
import { ariaAtalho, ATALHO_TRABALHOS } from "../lib/teclado.ts";
import { cn } from "../lib/utils.ts";

type Destino = "/" | "/tarefas" | "/explorar" | "/ajuda" | "/configuracoes";

/** O lugar do trilho que a rota marca, se algum. */
export function lugarDaRota(pathname: string): Destino | undefined {
  const em = (raiz: string) => pathname === raiz || pathname.startsWith(`${raiz}/`);
  if (pathname === "/") return "/";
  if (em("/tarefas") || pathname.startsWith("/tarefa/")) return "/tarefas";
  if (em("/explorar")) return "/explorar";
  if (em("/ajuda")) return "/ajuda";
  if (em("/configuracoes")) return "/configuracoes";
  return undefined;
}

const classeItem =
  "group flex w-full flex-col items-center gap-0.5 rounded-md py-1 font-semibold text-micro text-muted-foreground tracking-tighter outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring data-ativo:text-foreground";
const classeIcone =
  "flex h-7.5 w-12 items-center justify-center rounded-full transition-colors group-hover:bg-accent [&_svg]:size-[1.125rem]";

function ItemTrilho({
  para,
  rotulo,
  Icone,
  ativo,
}: {
  readonly para: Destino;
  readonly rotulo: string;
  readonly Icone: LucideIcon;
  readonly ativo: boolean;
}) {
  return (
    <Link
      to={para}
      // A marcação é a do trilho (`lugarDaRota`), e não a do roteador, que marcaria o Início em toda rota.
      activeOptions={{ exact: true, includeSearch: false }}
      aria-current={ativo ? "page" : undefined}
      data-ativo={ativo ? "" : undefined}
      className={classeItem}
    >
      <span className={cn(classeIcone, ativo && "bg-grifo group-hover:bg-grifo")}>
        <Icone aria-hidden />
      </span>
      {rotulo}
    </Link>
  );
}

export function Trilho({
  lista,
  expandida,
  porCima,
  aoAlternar,
}: {
  /** O id da lista "Seus trabalhos" (`aria-controls`). */
  readonly lista: string;
  /** A lista está à vista (ao lado ou por cima). */
  readonly expandida: boolean;
  /** A lista está aberta por cima da tela. */
  readonly porCima: boolean;
  readonly aoAlternar: () => void;
}) {
  const lugar = useRouterState({ select: (s) => lugarDaRota(s.location.pathname) });
  return (
    <nav
      aria-label="Lugares do app"
      data-trilho=""
      className="flex w-21 shrink-0 flex-col items-center gap-1 overflow-y-auto border-border border-r bg-muted/40 py-2.5"
    >
      <ItemTrilho para="/" rotulo="Início" Icone={HouseIcon} ativo={lugar === "/"} />
      <ItemTrilho para="/tarefas" rotulo="Tarefas" Icone={ListChecksIcon} ativo={lugar === "/tarefas"} />
      <ItemTrilho para="/explorar" rotulo="Explorar" Icone={CompassIcon} ativo={lugar === "/explorar"} />
      <span aria-hidden className="my-1.5 h-px w-9 shrink-0 bg-border" />
      <button
        type="button"
        data-botao-trabalhos=""
        aria-expanded={expandida}
        aria-controls={lista}
        aria-keyshortcuts={ariaAtalho("B")}
        title={`Mostrar e esconder seus trabalhos (${ATALHO_TRABALHOS})`}
        onClick={aoAlternar}
        className={classeItem}
      >
        <span className={cn(classeIcone, expandida && "bg-accent", porCima && "text-foreground")}>
          <PanelLeftIcon aria-hidden />
        </span>
        Trabalhos
      </button>
      <span aria-hidden className="flex-1" />
      <ItemTrilho para="/ajuda" rotulo="Ajuda" Icone={CircleHelpIcon} ativo={lugar === "/ajuda"} />
      <ItemTrilho
        para="/configuracoes"
        rotulo="Configurações"
        Icone={SettingsIcon}
        ativo={lugar === "/configuracoes"}
      />
    </nav>
  );
}
