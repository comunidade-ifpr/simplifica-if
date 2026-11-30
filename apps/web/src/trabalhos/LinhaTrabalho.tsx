/**
 * Um trabalho de módulo na lista "Seus trabalhos" (`docs/plans/navegacao.md`, decisões 4 a 6): o ícone do
 * tipo, o título, o subtítulo e o estado escrito pela atividade da rota dele ("IA: 7 de 12 partes"); o clique
 * leva à rota. O botão direito (menu de contexto) e o ⋯ no hover oferecem "Arquivar" / "Desarquivar" e
 * "Apagar…", sobre o cabeçalho do trabalho (as conversas filhas embaixo têm o próprio menu).
 *
 * Embaixo, as conversas que nasceram dele, recuadas numa lista aninhada, quando aparecem (`filhasAparecem`),
 * e o botão "N conversas", que as mostra e esconde. Quando as conversas recolhem sozinhas com o foco numa
 * delas, o foco vai ao botão, sem cair no corpo da página (o que fecharia a lista por cima).
 */
import type { Atividade, ResumoConversa } from "@simplifica-if/contratos-app";
import {
  ArchiveIcon,
  ArchiveRestoreIcon,
  ChevronRightIcon,
  EllipsisIcon,
  FileTextIcon,
  Trash2Icon,
} from "lucide-react";
import { type ReactNode, useId, useLayoutEffect, useRef } from "react";
import { LinkDaRota } from "../components/LinkDaRota.tsx";
import { Button } from "../components/ui/button.tsx";
import {
  ContextMenu,
  ContextMenuItem,
  ContextMenuPopup,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "../components/ui/context-menu.tsx";
import { Menu, MenuItem, MenuPopup, MenuSeparator, MenuTrigger } from "../components/ui/menu.tsx";
import { cn } from "../lib/utils.ts";
import type { TipoTrabalho, TrabalhoDeModulo } from "./itens.ts";
import { EstadoEscrito, estadoDaAtividade, LinhaConversa } from "./LinhaConversa.tsx";

const ICONES: Readonly<Record<TipoTrabalho, typeof FileTextIcon>> = { documento: FileTextIcon };

const contagem = (n: number) => (n === 1 ? "1 conversa" : `${n} conversas`);

/** As ações de um trabalho no menu de contexto (botão direito) e no menu ⋯. */
function AcoesTrabalho({
  Item,
  Separador,
  arquivado,
  emAndamento,
  aoArquivar,
  aoApagar,
}: {
  readonly Item: typeof MenuItem | typeof ContextMenuItem;
  readonly Separador: typeof MenuSeparator | typeof ContextMenuSeparator;
  readonly arquivado: boolean;
  readonly emAndamento: boolean;
  readonly aoArquivar?: ((arquivar: boolean) => void) | undefined;
  readonly aoApagar?: (() => void) | undefined;
}) {
  return (
    <>
      {aoArquivar === undefined ? null : arquivado ? (
        <Item onClick={() => aoArquivar(false)}>
          <ArchiveRestoreIcon aria-hidden /> Desarquivar
        </Item>
      ) : (
        <Item disabled={emAndamento} onClick={() => aoArquivar(true)}>
          <ArchiveIcon aria-hidden /> Arquivar
        </Item>
      )}
      {aoArquivar !== undefined && aoApagar !== undefined ? <Separador /> : null}
      {aoApagar === undefined ? null : (
        <Item className="text-destructive-foreground [&_svg]:text-destructive-foreground" onClick={aoApagar}>
          <Trash2Icon aria-hidden /> Apagar…
        </Item>
      )}
    </>
  );
}

export function LinhaTrabalho({
  trabalho,
  filhas,
  atividade,
  bloqueadoArquivar = false,
  atual,
  conversaDaTela,
  filhasAVista,
  aoMostrarFilhas,
  aoArquivarTrabalho,
  aoApagarTrabalho,
  aoArquivarConversa,
  aoApagarConversa,
  aoEscolher,
}: {
  readonly trabalho: TrabalhoDeModulo;
  readonly filhas: ReadonlyArray<ResumoConversa>;
  /** A atividade cuja rota é a do trabalho (a leitura com IA da revisão), se há. */
  readonly atividade: Atividade | undefined;
  /** Alguma atividade da revisão ou conversa filha impede arquivar agora. */
  readonly bloqueadoArquivar?: boolean | undefined;
  /** O trabalho está na tela: fica marcado (`aria-current`). */
  readonly atual: boolean;
  /** O id da conversa da tela, que fica marcada entre as filhas. */
  readonly conversaDaTela: string | undefined;
  readonly filhasAVista: boolean;
  readonly aoMostrarFilhas: (mostrar: boolean) => void;
  readonly aoArquivarTrabalho?: ((arquivar: boolean) => void) | undefined;
  readonly aoApagarTrabalho?: (() => void) | undefined;
  readonly aoArquivarConversa: (conversa: ResumoConversa, arquivar: boolean) => void;
  readonly aoApagarConversa: (conversa: ResumoConversa) => void;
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
  const arquivado = trabalho.arquivadaEm !== undefined;
  const emAndamento = bloqueadoArquivar || atividade?.situacao === "andamento" || atividade?.situacao === "permissao";
  const temAcoes = aoArquivarTrabalho !== undefined || aoApagarTrabalho !== undefined;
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
  const acoes = {
    arquivado,
    emAndamento,
    aoArquivar: aoArquivarTrabalho,
    aoApagar: aoApagarTrabalho,
  };
  const cabecalhoConteudo = (
    <>
      <LinkDaRota
        href={trabalho.rota}
        aria-current={atual ? "page" : undefined}
        onClick={() => aoEscolher?.()}
        className="flex min-w-0 flex-1 items-start gap-1.5 rounded-md px-2 py-1.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {corpo}
      </LinkDaRota>
      {temAcoes ? (
        <Menu>
          <MenuTrigger
            render={
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Mais ações de “${trabalho.titulo}”`}
                // O rótulo leva o título, que é texto da pessoa.
                data-conteudo
                title="Mais ações"
                className="mt-1 mr-1 shrink-0 opacity-0 focus-visible:opacity-100 group-hover:opacity-100 data-popup-open:opacity-100"
              />
            }
          >
            <EllipsisIcon />
          </MenuTrigger>
          <MenuPopup onContextMenu={(evento) => evento.stopPropagation()}>
            <AcoesTrabalho Item={MenuItem} Separador={MenuSeparator} {...acoes} />
          </MenuPopup>
        </Menu>
      ) : null}
    </>
  );
  const classeCabecalho = cn(
    "group flex items-start gap-1 rounded-md hover:bg-accent",
    atual && "bg-card shadow-[inset_3px_0_0_var(--foreground)] ring-1 ring-border",
  );
  return (
    <li className="flex flex-col" data-trabalho={trabalho.id}>
      {temAcoes ? (
        <ContextMenu>
          <ContextMenuTrigger render={<div className={classeCabecalho} />}>{cabecalhoConteudo}</ContextMenuTrigger>
          <ContextMenuPopup>
            <AcoesTrabalho Item={ContextMenuItem} Separador={ContextMenuSeparator} {...acoes} />
          </ContextMenuPopup>
        </ContextMenu>
      ) : (
        <div className={classeCabecalho}>{cabecalhoConteudo}</div>
      )}
      {filhas.length === 0 ? null : (
        <>
          <span id={`${id}-rotulo`} hidden>
            Conversas de
          </span>
          <Button
            ref={botao}
            variant="ghost"
            size="xs"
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
                  // Filha de trabalho já arquivado segue o arquivamento do pai; de trabalho ativo, arquiva à parte.
                  aoArquivar={arquivado ? undefined : (sim) => aoArquivarConversa(conversa, sim)}
                  aoApagar={() => aoApagarConversa(conversa)}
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
