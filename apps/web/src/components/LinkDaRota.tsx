/**
 * Um link para uma rota do app dada pronta (`/revisao-ppc?id=…&conversa=…`), que o núcleo não conhece: o
 * `Link` do roteador pede a rota declarada, e esta é opaca. O clique navega dentro do app; o ⇧⌘-clique
 * (Ctrl+Shift+clique) abre a rota numa janela nova, no desktop; os outros cliques com modificador ficam com
 * o navegador.
 */
import { useNavigate } from "@tanstack/react-router";
import type { ComponentProps } from "react";
import { abrirEmNovaJanela, cliqueDeJanela } from "../painel/abrirLink.ts";

export function LinkDaRota({ href, onClick, ...props }: ComponentProps<"a"> & { readonly href: string }) {
  const navegar = useNavigate();
  return (
    <a
      {...props}
      href={href}
      onClick={(evento) => {
        onClick?.(evento);
        if (evento.defaultPrevented || evento.button !== 0) return;
        if (cliqueDeJanela(evento)) {
          if (abrirEmNovaJanela(href)) evento.preventDefault();
          return;
        }
        if (evento.metaKey || evento.ctrlKey || evento.shiftKey || evento.altKey) return;
        evento.preventDefault();
        void navegar({ href });
      }}
    />
  );
}
