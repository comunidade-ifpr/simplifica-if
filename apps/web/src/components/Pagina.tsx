/**
 * O contêiner de uma tela: a rolagem e a coluna centrada, numa de duas larguras. A regra:
 *
 * - `estreita` (`--page-narrow`, 720 px): o que se lê ou preenche de cima a baixo, uma coisa por vez. O
 *   Início, o Catálogo de tarefas e a página da tarefa (o caminho de começar um trabalho, com o título no
 *   mesmo lugar nas três), a conversa, os formulários, as boas-vindas e a Ajuda;
 * - `larga` (`--page-wide`, 1120 px): o que se consulta e compara lado a lado (tabelas, o índice ao lado do
 *   texto). O Explorar e a leitura da revisão.
 *
 * As duas são centradas: quando a área da tela é mais estreita que a coluna, ela ocupa a largura toda. Com
 * `rolagem`, a rolagem fica lembrada por essa chave ao sair e voltar (`lib/rolagem.ts`).
 */
import { type ReactNode, useRef } from "react";
import { useRolagemLembrada } from "~/lib/rolagem";

import { cn } from "~/lib/utils";

export type LarguraPagina = "estreita" | "larga";

/** A classe da coluna, para as telas que montam a rolagem por conta própria (o Explorar). */
export function classeColuna(largura: LarguraPagina): string {
  return cn("mx-auto w-full px-6", largura === "larga" ? "max-w-(--page-wide)" : "max-w-(--page-narrow)");
}

export function Pagina({
  largura,
  children,
  className,
  rolagem,
  alvo,
}: {
  readonly largura: LarguraPagina;
  readonly children: ReactNode;
  /** Classes da coluna (o espaço entre as seções, por exemplo). */
  readonly className?: string;
  /** A chave da rolagem lembrada (a revisão, `revisao-ppc:<id>`). */
  readonly rolagem?: string;
  /** O alvo pedido na tela (`#<id>`), que a tela rola até ele: a rolagem lembrada não volta por cima. */
  readonly alvo?: string | undefined;
}) {
  const rolante = useRef<HTMLDivElement>(null);
  useRolagemLembrada(rolagem, () => rolante.current, { topo: true, link: alvo });
  return (
    <div ref={rolante} className="h-full overflow-y-auto">
      <div className={cn(classeColuna(largura), "flex flex-col gap-6 py-8", className)}>{children}</div>
    </div>
  );
}
