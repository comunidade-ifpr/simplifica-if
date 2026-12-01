/**
 * A linha do tempo das normas, no alto da coleção de normas: um sinal por norma, empilhado no ano dela,
 * com a forma da situação de vigência. Passar o ponteiro num sinal mostra, junto dele, o cartão da norma; o
 * clique abre a norma. O cartão abre acima do sinal, ou abaixo dele quando não cabe acima; sair do sinal ou
 * rolar a linha o fecha. Os anos, embaixo, são o filtro do ano da lista: o escolhido fica marcado (e a coluna
 * dele, realçada), "Todos os anos" tira o filtro, e o mesmo ano, de novo, também. Com filtros, os sinais das
 * normas que ficaram fora da lista esmaecem, sem sumir, para a linha não mudar de forma. Os anos sem norma
 * não ocupam lugar: um intervalo maior entre dois anos vizinhos aparece como um respiro.
 *
 * Pelo teclado, os anos são as paradas; os sinais ficam fora da ordem do Tab (são mais de cem), e as
 * mesmas normas estão na lista logo abaixo.
 */
import type { NormaDoIndice } from "@simplifica-if/contratos-app";
import { Link } from "@tanstack/react-router";
import { XIcon } from "lucide-react";
import { type FocusEvent, type MouseEvent, useLayoutEffect, useRef, useState } from "react";
import { LinkDaBase } from "../painel/LinkDaBase.tsx";
import { cn } from "../lib/utils.ts";
import { normasPorAno, quantos, vigenciaDaNorma } from "./colecoes.ts";
import { rotuloVigencia, SinalVigencia, SituacaoVigencia, VIGENCIAS } from "./Vigencia.tsx";

/** Quantos anos sem norma entre dois vizinhos viram um respiro. */
const SALTO = 3;

/** A altura do cartão com o título em duas linhas, em px: com menos espaço acima do sinal, ele abre embaixo. */
const ALTURA_CARTAO = 110;

/** Onde começa, na tela, a área visível de quem contém `el`: o cartão acima dela seria cortado. */
function topoVisivel(el: HTMLElement): number {
  for (let pai = el.parentElement; pai !== null; pai = pai.parentElement) {
    if (getComputedStyle(pai).overflowY !== "visible") return Math.max(0, pai.getBoundingClientRect().top);
  }
  return 0;
}

/** A norma sob o ponteiro e onde o cartão dela se ancora, em relação à linha do tempo. */
interface EmFoco {
  readonly norma: NormaDoIndice;
  readonly x: number;
  /** A borda de cima do sinal, ou a de baixo quando o cartão abre embaixo. */
  readonly y: number;
  readonly abaixo: boolean;
  /** De que lado do sinal o cartão se estende, para não sair da tela nas pontas. */
  readonly lado: "esquerda" | "meio" | "direita";
}

export function LinhaDoTempo({
  normas,
  acesas,
  ano,
}: {
  readonly normas: ReadonlyArray<NormaDoIndice>;
  /** As normas que estão na lista com os filtros de agora; `null` sem filtro. */
  readonly acesas: ReadonlySet<string> | null;
  /** O ano do filtro, se houver. */
  readonly ano: string | undefined;
}) {
  const [emFoco, setEmFoco] = useState<EmFoco | null>(null);
  const caixa = useRef<HTMLElement>(null);
  // Em janela estreita a linha rola de lado: começa no fim, onde estão as normas mais recentes.
  const rolagem = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const area = rolagem.current;
    if (area !== null) area.scrollLeft = area.scrollWidth;
  }, []);
  const grupos = normasPorAno(normas)
    .filter((g): g is { ano: number; normas: ReadonlyArray<NormaDoIndice> } => g.ano !== null)
    .reverse();
  if (grupos.length === 0) return null;
  const comTexto = normas.filter((n) => n.situacao === "base").length;
  const presentes = VIGENCIAS.filter((v) => normas.some((n) => vigenciaDaNorma(n) === v));
  const anoEscolhido = grupos.find((g) => String(g.ano) === ano);

  const mostrar = (norma: NormaDoIndice) => (evento: MouseEvent<HTMLElement> | FocusEvent<HTMLElement>) => {
    if (caixa.current === null) return;
    const fora = caixa.current.getBoundingClientRect();
    const sinal = evento.currentTarget.getBoundingClientRect();
    const x = sinal.left + sinal.width / 2 - fora.left;
    const abaixo = sinal.top - topoVisivel(caixa.current) < ALTURA_CARTAO;
    setEmFoco({
      norma,
      x,
      y: (abaixo ? sinal.bottom : sinal.top) - fora.top,
      abaixo,
      lado: x < fora.width / 3 ? "esquerda" : x > (fora.width * 2) / 3 ? "direita" : "meio",
    });
  };
  const esconder = () => setEmFoco(null);

  return (
    <section ref={caixa} aria-label="As normas no tempo" className="relative space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
        {anoEscolhido !== undefined ? (
          <p className="flex flex-wrap items-baseline gap-x-3 text-small">
            <span className="font-semibold">
              {quantos(anoEscolhido.normas.length, "norma", "normas")} de {anoEscolhido.ano}
            </span>
            <Link
              from="/explorar/normas"
              to="/explorar/normas"
              search={({ ano: _, ...resto }) => resto}
              replace
              className="inline-flex items-center gap-1 self-center rounded-md px-1.5 py-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <XIcon aria-hidden className="size-3.5" /> Todos os anos
            </Link>
          </p>
        ) : (
          <p className="text-muted-foreground text-small">
            De {grupos[0]!.ano} a {grupos.at(-1)!.ano}: {quantos(normas.length, "norma", "normas")},{" "}
            {comTexto === 1 ? "1 com o texto na base" : `${comTexto} com o texto na base`}.
          </p>
        )}
        <ul aria-label="Legenda" className="flex flex-wrap gap-x-4 gap-y-1">
          {presentes.map((v) => (
            <li key={v}>
              <SituacaoVigencia vigencia={v} className="font-normal text-muted-foreground" />
            </li>
          ))}
        </ul>
      </div>

      <div ref={rolagem} className="overflow-x-auto pb-1" onScroll={esconder}>
        <ol className="flex min-w-max items-stretch border-border border-b">
          {grupos.map((g, i) => {
            const anterior = grupos[i - 1]?.ano;
            const salto = anterior !== undefined && g.ano - anterior > SALTO;
            // O roteador marca o ano escolhido com `aria-current="page"`: o destino dele (os filtros sem o ano)
            // está contido na busca de agora.
            const selecionado = ano === String(g.ano);
            return (
              <li
                key={g.ano}
                className={cn(
                  "flex min-w-8 flex-1 flex-col items-center justify-end rounded-t-md",
                  salto ? "ml-2 border-border border-l border-dashed pl-2" : "",
                  selecionado ? "bg-accent" : "",
                )}
              >
                <div className="flex flex-col-reverse items-center pt-1 pb-1.5">
                  {g.normas.map((n) => {
                    const vigencia = vigenciaDaNorma(n);
                    return (
                      // O alvo é a caixa toda (24 × 20 px), não só o sinal de 12 px.
                      <LinkDaBase
                        key={n.id}
                        link={n.link}
                        semDica
                        tabIndex={-1}
                        aria-label={`${n.titulo}: ${rotuloVigencia(vigencia)}`}
                        onMouseEnter={mostrar(n)}
                        onFocus={mostrar(n)}
                        onMouseLeave={esconder}
                        onBlur={esconder}
                        className={cn(
                          "group/sinal flex h-5 w-6 items-center justify-center rounded-sm outline-offset-1",
                          emFoco !== null ? (emFoco.norma.id === n.id ? "" : "opacity-40") : "",
                          emFoco === null && acesas !== null && !acesas.has(n.id) ? "opacity-20" : "",
                        )}
                      >
                        <SinalVigencia
                          vigencia={vigencia}
                          className="size-3 transition-transform duration-100 group-hover/sinal:scale-150 group-focus-visible/sinal:scale-150 motion-reduce:transition-none"
                        />
                      </LinkDaBase>
                    );
                  })}
                </div>
                <Link
                  from="/explorar/normas"
                  to="/explorar/normas"
                  search={({ ano: _, ...resto }) => (selecionado ? resto : { ...resto, ano: String(g.ano) })}
                  replace
                  aria-label={`Normas de ${g.ano}: ${g.normas.length}`}
                  title={selecionado ? "Ver todos os anos" : `Só as normas de ${g.ano}`}
                  className={cn(
                    "mb-1 rounded-sm px-1 py-0.5 text-center font-medium text-micro tabular-nums tracking-tight",
                    selecionado
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                >
                  {g.ano}
                </Link>
              </li>
            );
          })}
        </ol>
      </div>

      {/* O cartão da norma sob o ponteiro, junto do sinal. Não leva o foco nem o clique: é só leitura. */}
      {emFoco !== null ? (
        <div
          aria-hidden
          className={cn(
            "pointer-events-none absolute z-20 w-max max-w-[min(26rem,100%)] rounded-lg border border-border bg-popover px-3 py-2 text-popover-foreground shadow-[0_10px_28px_-14px_rgb(0_0_0/35%)]",
            emFoco.lado === "esquerda"
              ? "-translate-x-3"
              : emFoco.lado === "direita"
                ? "-translate-x-[calc(100%-0.75rem)]"
                : "-translate-x-1/2",
            emFoco.abaixo ? "" : "-translate-y-full",
          )}
          style={{ left: emFoco.x, top: emFoco.abaixo ? emFoco.y + 6 : emFoco.y - 6 }}
        >
          <p className="flex flex-wrap items-baseline gap-x-3">
            <span className="font-semibold">{emFoco.norma.titulo}</span>
            <SituacaoVigencia vigencia={vigenciaDaNorma(emFoco.norma)} />
          </p>
          <p className="line-clamp-2 font-serif text-muted-foreground text-small" data-conteudo>
            {emFoco.norma.ementa ?? "A base guarda só a referência desta norma."}
          </p>
        </div>
      ) : null}
    </section>
  );
}
