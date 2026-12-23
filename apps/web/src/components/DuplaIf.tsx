/**
 * A Dupla IF: as letras "I" e "F" do ícone do app, com olhos, na placa amarela (`docs/marca/README.md`). Só
 * desenho: quem a usa diz o estado em texto. As animações de cada estado e as cores ficam em `index.css`
 * (`.dupla-if`), e com `prefers-reduced-motion` a figura fica parada.
 */
import { cn } from "../lib/utils.ts";

export type EstadoDupla = "pensando" | "consultando" | "escrevendo" | "permissao" | "pronta";

/** Os olhos abertos de uma letra (com as pupilas à parte, que seguem a faixa) e os felizes. */
function Olhos({ esquerdo, direito, altura }: Readonly<Record<"esquerdo" | "direito" | "altura", number>>) {
  const feliz = (x: number) => `M${x - 4} ${altura + 2}q4-6 8 0`;
  return (
    <>
      <g className="olhos-abertos" style={{ transformOrigin: `0 ${altura}px` }}>
        {[esquerdo, direito].map((x) => (
          <circle key={x} cx={x} cy={altura} r="4.8" fill="#fff" />
        ))}
        <g className="pupilas">
          {[esquerdo, direito].map((x) => (
            <circle key={x} cx={x + 0.5} cy={altura} r="2.2" className="tinta" />
          ))}
        </g>
      </g>
      <path className="olhos-felizes" d={feliz(esquerdo) + feliz(direito)} />
    </>
  );
}

export function DuplaIf({ estado, className }: { readonly estado: EstadoDupla; readonly className?: string }) {
  return (
    <svg
      viewBox="20 18 130 106"
      aria-hidden
      focusable="false"
      className={cn("dupla-if shrink-0", className)}
      data-dupla-if={estado}
    >
      <path className="chao" d="M22 120h116" />
      <rect className="placa" x="28" y="42" width="104" height="80" rx="7" />
      <rect className="faixa" x="28" y="42" width="28" height="80" rx="7" />
      <g className="letra-i">
        <rect x="44" y="50" width="23" height="68" rx="4" className="tinta" />
        <Olhos esquerdo={50.5} direito={60.5} altura={64} />
      </g>
      <g className="letra-f">
        <path
          className="tinta"
          d="M82 50h36a3 3 0 0 1 3 3v13a3 3 0 0 1-3 3h-16v10h11a3 3 0 0 1 3 3v11a3 3 0 0 1-3 3h-11v19a3 3 0 0 1-3 3H82a4 4 0 0 1-4-4V54a4 4 0 0 1 4-4z"
        />
        <Olhos esquerdo={88} direito={99} altura={60} />
      </g>
      {estado === "pensando" ? (
        <g className="reticencias">
          {[70, 79, 88].map((x) => (
            <circle key={x} cx={x} cy="28" r="3" />
          ))}
        </g>
      ) : null}
      {estado === "permissao" ? (
        <g className="chamado">
          <circle cx="136" cy="34" r="11" />
          <path d="M136 28.5v6M136 39.5v.1" />
        </g>
      ) : null}
    </svg>
  );
}
