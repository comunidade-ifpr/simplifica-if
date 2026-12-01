/**
 * Um trabalho de módulo na lista "Seus trabalhos" (`docs/plans/navegacao.md`, decisões 4 a 6), nas duas
 * linhas da conversa (`LinhaConversa.tsx`): o ícone de Tarefas (o do trilho), o objeto no título (o curso do
 * PPC) e a data curta à direita (a do uso mais recente, dele ou de uma conversa dele, a mesma que o põe no
 * grupo); embaixo, o nome da tarefa que abre o módulo (do catálogo, como na conversa aberta por um cartão) e
 * o estado escrito pela atividade da rota dele ("IA: 7 de 12 partes"). O arquivo e a data inteira ficam na
 * dica, e a data inteira também no nome do link, para o leitor de tela; o clique leva à rota. O botão direito
 * (menu de contexto) e o ⋯ no hover, que toma o lugar da data, oferecem "Arquivar" / "Desarquivar" e "Apagar…", sobre o cabeçalho do trabalho (as conversas filhas
 * embaixo têm o próprio menu).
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
  ListChecksIcon,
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
import { dataHora } from "../lib/formato.ts";
import { cn } from "../lib/utils.ts";
import { tituloDaTarefaDoModulo } from "../tarefas/catalogo.ts";
import { useConversasGravadas } from "./ConversasGravadas.tsx";
import type { TrabalhoDeModulo } from "./itens.ts";
import {
  CLASSE_ATUAL,
  CLASSE_MENU_LINHA,
  DataDaLinha,
  EstadoEscrito,
  estadoDaAtividade,
  LinhaConversa,
  SegundaLinha,
} from "./LinhaConversa.tsx";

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
  usadoEm,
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
  /** O uso mais recente, dele ou de uma conversa dele (`separarTrabalhos`, em `itens.ts`). */
  readonly usadoEm: string;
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
  const { catalogo } = useConversasGravadas();
  const tarefa = catalogo.fase === "pronto" ? tituloDaTarefaDoModulo(catalogo, trabalho.modulo) : undefined;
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
      <ListChecksIcon aria-hidden className="mt-0.5 size-3.5 shrink-0 text-foreground" />
      <span className={cn("flex min-w-0 flex-1 flex-col gap-0.5 font-semibold", atual && "font-bold")}>
        <span className="flex min-w-0 items-baseline gap-2">
          {/* O título pode ser o nome do arquivo, que é da pessoa. */}
          <span id={idTitulo} className="min-w-0 flex-1 truncate" data-conteudo>
            {trabalho.titulo}
          </span>
          <DataDaLinha quando={usadoEm} daLugarAoMenu={temAcoes} />
        </span>
        {tarefa === undefined && estado === undefined ? null : (
          <SegundaLinha>
            {tarefa === undefined ? null : (
              <span className="min-w-0 truncate text-foreground/80" data-tarefa-do-trabalho>
                {tarefa}
              </span>
            )}
            {estado === undefined ? null : <EstadoEscrito estado={estado} />}
          </SegundaLinha>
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
        // O arquivo e a data inteira, que saíram da linha, ficam na dica.
        title={[trabalho.arquivo, dataHora(usadoEm)].filter((parte) => parte !== undefined).join(" · ")}
        onClick={() => aoEscolher?.()}
        className="flex min-w-0 items-start gap-1.5 rounded-md px-2 py-1.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {corpo}
        <span className="sr-only">, usado em {dataHora(usadoEm)}</span>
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
                data-menu-linha
                className={CLASSE_MENU_LINHA}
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
  const classeCabecalho = cn("group relative rounded-md hover:bg-accent", atual && CLASSE_ATUAL);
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
                  sobOTrabalho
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
