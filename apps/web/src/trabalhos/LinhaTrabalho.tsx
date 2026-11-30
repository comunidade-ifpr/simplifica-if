/**
 * Um trabalho de módulo na lista "Seus trabalhos" (`docs/plans/navegacao.md`, decisões 4 a 6): o ícone do
 * tipo, o título, o subtítulo e o estado escrito pela atividade da rota dele ("IA: 7 de 12 partes"); o clique
 * leva à rota. Embaixo, as conversas que nasceram dele, recuadas numa lista aninhada, quando aparecem
 * (`filhasAparecem`), e o botão "N conversas", que as mostra e esconde. Na seleção, só as conversas são
 * marcáveis: o trabalho fica sem link e sem caixa (apagar a revisão é na tela dela), e as conversas ficam à
 * vista, com o botão desabilitado. Quando as conversas recolhem sozinhas com o foco numa delas, o foco vai ao
 * botão, sem cair no corpo da página (o que fecharia a lista por cima).
 */
import type { Atividade, ResumoConversa } from "@simplifica-if/contratos-app";
import { ChevronRightIcon, FileTextIcon } from "lucide-react";
import { type ReactNode, useId, useLayoutEffect, useRef } from "react";
import type { Selecao } from "../apagar/Selecao.tsx";
import { LinkDaRota } from "../components/LinkDaRota.tsx";
import { EstadoEscrito, estadoDaAtividade, LinhaConversa } from "../components/ListaConversas.tsx";
import { Button } from "../components/ui/button.tsx";
import { cn } from "../lib/utils.ts";
import type { TipoTrabalho, TrabalhoDeModulo } from "./itens.ts";

const ICONES: Readonly<Record<TipoTrabalho, typeof FileTextIcon>> = { documento: FileTextIcon };

const contagem = (n: number) => (n === 1 ? "1 conversa" : `${n} conversas`);

export function LinhaTrabalho({
  trabalho,
  filhas,
  atividade,
  atual,
  conversaDaTela,
  filhasAVista,
  aoMostrarFilhas,
  selecao,
  aoApagar,
  aoEscolher,
}: {
  readonly trabalho: TrabalhoDeModulo;
  readonly filhas: ReadonlyArray<ResumoConversa>;
  /** A atividade cuja rota é a do trabalho (a leitura com IA da revisão), se há. */
  readonly atividade: Atividade | undefined;
  /** O trabalho está na tela: fica marcado (`aria-current`). */
  readonly atual: boolean;
  /** O id da conversa da tela, que fica marcada entre as filhas. */
  readonly conversaDaTela: string | undefined;
  readonly filhasAVista: boolean;
  readonly aoMostrarFilhas: (mostrar: boolean) => void;
  readonly selecao: Selecao;
  readonly aoApagar: (conversa: ResumoConversa) => void;
  readonly aoEscolher?: (() => void) | undefined;
}) {
  const id = useId();
  const idFilhas = `${id}-filhas`;
  const idTitulo = `${id}-titulo`;
  const Icone = ICONES[trabalho.tipo];
  const botao = useRef<HTMLButtonElement>(null);
  // O foco está numa conversa da lista aninhada (fica `true` se ela some com o foco dentro).
  const focoNasFilhas = useRef(false);
  const estavamAVista = useRef(filhasAVista);
  useLayoutEffect(() => {
    const recolheram = estavamAVista.current && !filhasAVista;
    estavamAVista.current = filhasAVista;
    if (!recolheram || !focoNasFilhas.current) return;
    focoNasFilhas.current = false;
    const foco = document.activeElement;
    if (foco === null || foco === document.body) botao.current?.focus({ preventScroll: true });
  }, [filhasAVista]);
  const estado = atividade === undefined ? undefined : estadoDaAtividade(atividade);
  const corpo: ReactNode = (
    <>
      <Icone aria-hidden className="mt-0.5 size-3.5 shrink-0 text-foreground" />
      <span className={cn("flex min-w-0 flex-col gap-0.5 font-semibold", atual && "font-bold")}>
        {/* O título e o subtítulo trazem o nome do arquivo, que é da pessoa. */}
        <span id={idTitulo} className="truncate" data-conteudo>
          {trabalho.titulo}
        </span>
        {trabalho.subtitulo === undefined && estado === undefined ? null : (
          <span className="flex min-w-0 flex-wrap items-center gap-x-2 font-normal text-muted-foreground text-micro">
            {trabalho.subtitulo === undefined ? null : (
              <span className="max-w-full truncate" data-conteudo>
                {trabalho.subtitulo}
              </span>
            )}
            {estado === undefined ? null : <EstadoEscrito estado={estado} />}
          </span>
        )}
      </span>
    </>
  );
  const classeCorpo = "flex min-w-0 flex-1 items-start gap-1.5 rounded-md px-2 py-1.5 text-sm";
  return (
    <li className="flex flex-col" data-trabalho={trabalho.id}>
      <div
        className={cn(
          "flex items-start rounded-md",
          !selecao.ativa && "hover:bg-accent",
          atual && "bg-card shadow-[inset_3px_0_0_var(--foreground)] ring-1 ring-border",
        )}
      >
        {selecao.ativa ? (
          <span className={classeCorpo}>{corpo}</span>
        ) : (
          <LinkDaRota
            href={trabalho.rota}
            aria-current={atual ? "page" : undefined}
            onClick={() => aoEscolher?.()}
            className={cn(classeCorpo, "outline-none focus-visible:ring-2 focus-visible:ring-ring")}
          >
            {corpo}
          </LinkDaRota>
        )}
      </div>
      {filhas.length === 0 ? null : (
        <>
          <span id={`${id}-rotulo`} hidden>
            Conversas de
          </span>
          <Button
            ref={botao}
            variant="ghost"
            size="xs"
            disabled={selecao.ativa}
            aria-describedby={idTitulo}
            aria-expanded={filhasAVista}
            aria-controls={filhasAVista ? idFilhas : undefined}
            onClick={() => aoMostrarFilhas(!filhasAVista)}
            className="ml-6 self-start text-muted-foreground"
          >
            {contagem(filhas.length)}
            <ChevronRightIcon aria-hidden className={cn("transition-transform", filhasAVista && "rotate-90")} />
          </Button>
          {filhasAVista ? (
            <ul
              id={idFilhas}
              // "Conversas de" e o título, que é texto da pessoa (marcado no próprio título).
              aria-labelledby={`${id}-rotulo ${idTitulo}`}
              onFocus={() => {
                focoNasFilhas.current = true;
              }}
              onBlur={(evento) => {
                const lista = evento.currentTarget;
                const destino = evento.relatedTarget;
                if (destino instanceof Node && lista.contains(destino)) return;
                // O foco que saiu com a lista ainda na tela foi para outro lugar; o que saiu com ela, não.
                queueMicrotask(() => {
                  if (lista.isConnected) focoNasFilhas.current = false;
                });
              }}
              className="mt-0.5 mb-1 ml-4 flex flex-col gap-0.5 border-input border-l pl-1.5"
            >
              {filhas.map((conversa) => (
                <LinhaConversa
                  key={conversa.id}
                  conversa={conversa}
                  atual={conversa.id === conversaDaTela}
                  selecao={selecao}
                  aoApagar={() => aoApagar(conversa)}
                  aoEscolher={aoEscolher}
                />
              ))}
            </ul>
          ) : null}
        </>
      )}
    </li>
  );
}
