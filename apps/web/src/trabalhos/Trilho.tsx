/**
 * O trilho (`docs/plans/navegacao.md`, decisão 2): a coluna estreita à esquerda da moldura com os lugares do
 * app, cada ícone com o rótulo escrito embaixo. A coluna tem 84 px, e não os 72 do plano: "Configurações", no
 * menor tamanho de texto do app (`text-micro`, 13 px), não cabe em 72. No alto, Início, Tarefas e Explorar;
 * embaixo, Ajuda e Configurações, que não são um lugar: abrem numa janela por cima da tela
 * (`configuracoes/JanelaConfiguracoes.tsx`). A lista "Seus trabalhos" se mostra e esconde pelo botão ◧ do
 * cabeçalho (`routes/__root.tsx`), que fica no mesmo lugar com ela aberta ou fechada. O lugar da tela fica
 * marcado (grifo e `aria-current`): Início só em `/`, Tarefas no catálogo e no formulário de uma tarefa,
 * Explorar em todas as páginas dele. A revisão e a conversa não marcam nenhum: elas se marcam na lista.
 */
import { Link, useRouterState } from "@tanstack/react-router";
import { CircleHelpIcon, CompassIcon, HouseIcon, ListChecksIcon, type LucideIcon, SettingsIcon } from "lucide-react";
import type { ReactNode } from "react";
import { BotaoConfiguracoes } from "../configuracoes/abrir.tsx";
import { ariaAtalho, ATALHO_CONFIGURACOES } from "../lib/teclado.ts";
import { cn } from "../lib/utils.ts";

type Destino = "/" | "/tarefas" | "/explorar" | "/ajuda";

/** O lugar do trilho que a rota marca, se algum. */
export function lugarDaRota(pathname: string): Destino | undefined {
  const em = (raiz: string) => pathname === raiz || pathname.startsWith(`${raiz}/`);
  if (pathname === "/") return "/";
  if (em("/tarefas") || pathname.startsWith("/tarefa/")) return "/tarefas";
  if (em("/explorar")) return "/explorar";
  if (em("/ajuda")) return "/ajuda";
  return undefined;
}

const classeItem =
  "group flex w-full flex-col items-center gap-0.5 rounded-md py-1 font-semibold text-micro text-muted-foreground tracking-tighter outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring data-ativo:text-foreground";
const classeIcone =
  "flex h-7.5 w-12 items-center justify-center rounded-full transition-colors group-hover:bg-accent [&_svg]:size-[1.125rem]";

/** O ícone, na pílula que grifa o lugar da tela, e o rótulo embaixo. */
function IconeRotulado({
  Icone,
  ativo = false,
  children,
}: {
  readonly Icone: LucideIcon;
  readonly ativo?: boolean;
  readonly children: ReactNode;
}) {
  return (
    <>
      <span className={cn(classeIcone, ativo && "bg-grifo group-hover:bg-grifo")}>
        <Icone aria-hidden />
      </span>
      {children}
    </>
  );
}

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
      <IconeRotulado Icone={Icone} ativo={ativo}>
        {rotulo}
      </IconeRotulado>
    </Link>
  );
}

export function Trilho() {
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
      <span aria-hidden className="flex-1" />
      <ItemTrilho para="/ajuda" rotulo="Ajuda" Icone={CircleHelpIcon} ativo={lugar === "/ajuda"} />
      <BotaoConfiguracoes
        aria-keyshortcuts={ariaAtalho(",")}
        title={`Configurações (${ATALHO_CONFIGURACOES})`}
        className={classeItem}
      >
        <IconeRotulado Icone={SettingsIcon}>Configurações</IconeRotulado>
      </BotaoConfiguracoes>
    </nav>
  );
}
