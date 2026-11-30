/**
 * Uma coluna ao lado da tela com a largura ajustável: o painel do app, à direita, e a lista "Seus
 * trabalhos", à esquerda (`lado`). A alça na borda que dá para a tela arrasta (ou, com o foco nela, as
 * setas), e o duplo clique volta à largura padrão. A largura escolhida fica guardada no navegador e vale
 * para todas as telas que usam a mesma `chave`; sem escolha, vale a classe da largura padrão. A coluna nunca
 * passa de 75% da janela (nem da `maxima`, quando há) nem fica mais estreita que a `minima` (20rem, sem ela).
 *
 * A largura guardada e o ajuste em curso (o arrasto, ou as setas com o foco na alça) se observam
 * (`observarLarguras`): a moldura decide as colunas pela largura guardada e não muda a forma de uma coluna
 * no meio do ajuste (`trabalhos/ListaNaMoldura.tsx`).
 */
import { type KeyboardEvent, type PointerEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { cn } from "../lib/utils.ts";

const MINIMA = 320;
const FRACAO_MAXIMA = 0.75;
const PASSO_TECLADO = 32;

/** A largura dentro dos limites, para uma janela de `janela` pixels. */
export function limitarLargura(
  largura: number,
  janela: number,
  limites: { readonly minima?: number | undefined; readonly maxima?: number | undefined } = {},
): number {
  const minima = limites.minima ?? MINIMA;
  const maxima = Math.min(limites.maxima ?? Number.POSITIVE_INFINITY, janela * FRACAO_MAXIMA);
  return Math.round(Math.min(Math.max(largura, minima), Math.max(minima, maxima)));
}

/** A largura guardada na `chave`, se a pessoa escolheu uma. */
export function lerLargura(chave: string): number | undefined {
  try {
    const valor = Number(window.localStorage.getItem(chave));
    return Number.isFinite(valor) && valor > 0 ? valor : undefined;
  } catch {
    return undefined;
  }
}

const observadores = new Set<() => void>();
const emAjuste = new Set<string>();
const avisar = () => {
  for (const aviso of observadores) aviso();
};

/** Avisa a cada largura guardada e a cada ajuste que começa ou termina; a função devolvida para de avisar. */
export function observarLarguras(aviso: () => void): () => void {
  observadores.add(aviso);
  return () => observadores.delete(aviso);
}

/** A coluna da `chave` está sendo ajustada (arrastada, ou pelas setas com o foco na alça). */
export const ajustando = (chave: string): boolean => emAjuste.has(chave);

function marcarAjuste(chave: string, ativo: boolean): void {
  if (emAjuste.has(chave) === ativo) return;
  if (ativo) emAjuste.add(chave);
  else emAjuste.delete(chave);
  avisar();
}

function guardarLargura(chave: string, largura: number | undefined): void {
  try {
    if (largura === undefined) window.localStorage.removeItem(chave);
    else window.localStorage.setItem(chave, String(largura));
  } catch {
    // Sem armazenamento: a largura vale até recarregar.
  }
  avisar();
}

export function ColunaLateral({
  chave,
  classePadrao,
  rotulo,
  lado = "direita",
  minima = MINIMA,
  maxima,
  larguraPadrao,
  children,
}: {
  /** Onde a largura fica guardada no navegador. */
  readonly chave: string;
  /** A largura antes de a pessoa escolher uma (classe do Tailwind). */
  readonly classePadrao: string;
  /** O nome da alça para o leitor de tela. */
  readonly rotulo: string;
  /** De que lado da tela a coluna fica; a alça vai na borda oposta, a que dá para a tela. */
  readonly lado?: "direita" | "esquerda";
  /** A largura mínima, em px. */
  readonly minima?: number;
  /** A largura máxima, em px (além dos 75% da janela). */
  readonly maxima?: number;
  /** A largura sem a escolha da pessoa, em px, no lugar da `classePadrao` (o painel encolhido). */
  readonly larguraPadrao?: number | undefined;
  readonly children: ReactNode;
}) {
  const [largura, setLargura] = useState(() => lerLargura(chave));
  const coluna = useRef<HTMLDivElement>(null);
  const arrasto = useRef<{ x: number; largura: number } | undefined>(undefined);
  // A última largura do arrasto, para guardá-la ao soltar sem esperar o React redesenhar.
  const ultima = useRef(largura);
  // À direita da tela, a alça fica à esquerda da coluna, e arrastar para a esquerda alarga; à esquerda,
  // o contrário.
  const sentido = lado === "direita" ? 1 : -1;
  // O ajuste desta coluna, se ela sai da tela no meio dele.
  useEffect(() => () => marcarAjuste(chave, false), [chave]);

  const atual = () => coluna.current?.getBoundingClientRect().width ?? minima;
  const definir = (nova: number | undefined, guardar: boolean) => {
    const limitada = nova === undefined ? undefined : limitarLargura(nova, window.innerWidth, { minima, maxima });
    ultima.current = limitada;
    setLargura(limitada);
    if (guardar) guardarLargura(chave, limitada);
  };

  const aoApertar = (evento: PointerEvent<HTMLDivElement>) => {
    if (evento.button !== 0) return;
    // Sem a seleção de texto que o arrasto faria; o foco, que o `preventDefault` tira, vem à mão (as setas).
    evento.preventDefault();
    evento.currentTarget.focus();
    evento.currentTarget.setPointerCapture(evento.pointerId);
    arrasto.current = { x: evento.clientX, largura: atual() };
    marcarAjuste(chave, true);
  };
  const aoMover = (evento: PointerEvent<HTMLDivElement>) => {
    const inicio = arrasto.current;
    if (inicio !== undefined) definir(inicio.largura + sentido * (inicio.x - evento.clientX), false);
  };
  const aoSoltar = (evento: PointerEvent<HTMLDivElement>) => {
    if (arrasto.current === undefined) return;
    arrasto.current = undefined;
    evento.currentTarget.releasePointerCapture(evento.pointerId);
    guardarLargura(chave, ultima.current);
    marcarAjuste(chave, false);
  };
  const teclado = (evento: KeyboardEvent<HTMLDivElement>) => {
    const passo = { ArrowLeft: PASSO_TECLADO, ArrowRight: -PASSO_TECLADO }[evento.key];
    // Pelas setas, o ajuste dura até o foco sair da alça.
    if (passo !== undefined) {
      evento.preventDefault();
      marcarAjuste(chave, true);
      definir(atual() + sentido * passo, true);
    } else if (evento.key === "Home") {
      evento.preventDefault();
      marcarAjuste(chave, true);
      definir(undefined, true);
    }
  };

  return (
    <div
      ref={coluna}
      className={cn("relative h-full shrink-0 max-w-[75vw]", largura === undefined && classePadrao)}
      style={{
        minWidth: minima,
        ...(maxima === undefined ? {} : { maxWidth: `min(${maxima}px, 75vw)` }),
        ...(largura !== undefined ? { width: largura } : larguraPadrao !== undefined ? { width: larguraPadrao } : {}),
      }}
    >
      {/* A faixa de pegar é mais larga que a borda que se vê; fica por cima da borda da coluna. */}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={rotulo}
        aria-valuenow={largura}
        aria-valuemin={minima}
        tabIndex={0}
        title="Arraste para ajustar a largura (duplo clique volta à padrão)"
        className={cn(
          "group absolute inset-y-0 z-10 flex w-3 cursor-col-resize justify-center outline-none",
          lado === "direita" ? "-left-1.5" : "-right-1.5",
        )}
        onPointerDown={aoApertar}
        onPointerMove={aoMover}
        onPointerUp={aoSoltar}
        onPointerCancel={aoSoltar}
        onDoubleClick={() => definir(undefined, true)}
        onKeyDown={teclado}
        onBlur={() => marcarAjuste(chave, false)}
      >
        <span className="h-full w-0.5 bg-transparent transition-colors group-hover:bg-ring group-focus-visible:bg-ring group-active:bg-ring" />
      </div>
      {children}
    </div>
  );
}

/** A largura do painel de leitura, a mesma na conversa e na revisão de PPC. */
export const CHAVE_LARGURA_LEITURA = "simplifica-if:largura-leitura";

/** A largura da lista "Seus trabalhos", à esquerda. */
export const CHAVE_LARGURA_TRABALHOS = "simplifica-if:largura-trabalhos";
