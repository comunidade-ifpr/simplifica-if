/**
 * O cartão de uma tarefa, no "Catálogo de tarefas" (`routes/tarefas.tsx`) e nos atalhos do Início (as
 * boas-vindas têm o delas, `CartaoExemplo`): borda e fundo de cartão, o cartão inteiro clicável, com realce
 * ao passar o mouse e anel no foco do teclado. Mostra só o título e o resumo; quem escreveu e quem mantém a
 * tarefa ficam na página dela. O clique depende da abertura: a de conversa abre o formulário; a de módulo, a
 * tela do módulo; a de link, o navegador do sistema, com ↗ ao lado do título e o domínio de destino na dica
 * (`dicaDoLink`); se o link não abre, o cartão diz.
 */
import { Link } from "@tanstack/react-router";
import { ArrowUpRightIcon } from "lucide-react";
import { type MouseEvent, type ReactNode, useState } from "react";
import type { MensagemErro } from "../conexao/erros.ts";
import { cn } from "../lib/utils.ts";
import { abrirLinkDaTarefa, dicaDoLink, ROTAS_MODULO } from "./abrir.ts";
import type { Tarefa } from "./catalogo.ts";

const CLASSE =
  "group flex h-full flex-col gap-1 rounded-xl border border-border bg-card text-left text-card-foreground shadow-[0_1px_2px_rgb(0_0_0/4%)] transition-[border-color,background-color,box-shadow] duration-150 hover:border-input hover:bg-muted/50 hover:shadow-[0_1px_2px_rgb(0_0_0/5%),0_6px_16px_-10px_rgb(0_0_0/18%)] focus-visible:border-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function CartaoTarefa({
  tarefa,
  paraVoce = false,
  compacto = false,
  className,
}: {
  readonly tarefa: Tarefa;
  /** Marca "Para a sua função" (o catálogo, com perfil). */
  readonly paraVoce?: boolean;
  /** Menos espaço e o resumo em duas linhas (os atalhos do Início). */
  readonly compacto?: boolean;
  readonly className?: string;
}) {
  const { abre: abertura } = tarefa;
  // A falha ao abrir o link, dita no próprio cartão.
  const [erro, setErro] = useState<MensagemErro>();
  /** Abre o link pelo caminho de link externo do app (no desktop, o navegador do sistema). */
  const aoClicarNoLink = (evento: MouseEvent<HTMLAnchorElement>, url: string) => {
    if (evento.defaultPrevented || evento.button !== 0) return;
    evento.preventDefault();
    setErro(undefined);
    void abrirLinkDaTarefa(url).then(setErro);
  };
  const classe = cn(CLASSE, compacto ? "px-3.5 py-3" : "px-4 py-3.5", className);
  const conteudo: ReactNode = (
    <>
      <span className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
        <span className={cn("font-bold tracking-tight", compacto ? "text-body" : "text-heading")}>
          {tarefa.titulo}
          {abertura.tipo === "link" ? (
            <>
              <ArrowUpRightIcon
                aria-hidden
                className="ms-1 inline size-4 align-[-0.125em] text-muted-foreground transition-colors group-hover:text-foreground"
              />
              <span className="sr-only"> (abre no navegador)</span>
            </>
          ) : null}
        </span>
        {paraVoce ? <span className="font-medium text-micro text-muted-foreground">Para a sua função</span> : null}
      </span>
      <span className={cn("text-muted-foreground text-sm", compacto ? "line-clamp-2" : "line-clamp-3")}>
        {tarefa.resumo}
      </span>
      {erro === undefined ? null : (
        <span role="alert" className="mt-1 text-destructive-foreground text-small" data-erro-link>
          {erro.texto}
        </span>
      )}
    </>
  );
  switch (abertura.tipo) {
    case "link":
      return (
        <a
          href={abertura.url}
          target="_blank"
          rel="noopener noreferrer"
          className={classe}
          title={dicaDoLink(abertura)}
          data-tarefa={tarefa.id}
          onClick={(evento) => aoClicarNoLink(evento, abertura.url)}
        >
          {conteudo}
        </a>
      );
    case "modulo":
      return (
        <Link to={ROTAS_MODULO[abertura.modulo]} className={classe} data-tarefa={tarefa.id}>
          {conteudo}
        </Link>
      );
    case "conversa":
      return (
        <Link to="/tarefa/$nome" params={{ nome: tarefa.id }} className={classe} data-tarefa={tarefa.id}>
          {conteudo}
        </Link>
      );
  }
}
