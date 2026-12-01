/**
 * A linha de uma conversa gravada (`ConversasGravadas.tsx`) na lista "Seus trabalhos" da moldura
 * (`SeusTrabalhos.tsx` e, sob uma revisão, `LinhaTrabalho.tsx`): o título, a IA, a data e, quando importa, o
 * estado escrito ("Respondendo", "Pede permissão", "Resposta pronta"; o da atividade da conversa, que vale
 * mais que o estado gravado). A conversa nascida de um cartão do catálogo leva o ícone de Tarefas (o do
 * trilho), a tarefa como subtítulo e, no título, a entrada principal (`trabalhos/titulo.ts`), quando o
 * título gravado ainda é o pedido montado; a conversa livre, o balão. É a regra das linhas que vêm de uma
 * tarefa, a mesma do trabalho de um módulo (`LinhaTrabalho.tsx`): o objeto no título, a tarefa embaixo. Cada
 * uma abre a conversa em `/conversa?id=…`. A conversa que nasceu de outra tela (a conversa ao lado de uma
 * revisão de PPC) mostra a origem ("da revisão do PPC de Enfermagem"; "revisão apagada" depois) e, enquanto a
 * origem existe, abre nela, com a conversa no painel (`rotaDaOrigem`).
 *
 * O clique com o botão direito (menu de contexto) e o botão ⋯ no hover abrem o mesmo menu de ações:
 * "Abrir em tela cheia" (quando há origem), "Arquivar" / "Desarquivar" e "Apagar…".
 */
import type { Atividade, EstadoConversa, ResumoConversa } from "@simplifica-if/contratos-app";
import { useNavigate, useRouter } from "@tanstack/react-router";
import {
  ArchiveIcon,
  ArchiveRestoreIcon,
  EllipsisIcon,
  Maximize2Icon,
  ListChecksIcon,
  MessageSquareTextIcon,
  Trash2Icon,
} from "lucide-react";
import type { ReactNode } from "react";
import { AvisoErro } from "../components/AvisoErro.tsx";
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
import { Spinner } from "../components/ui/spinner.tsx";
import { rotaDaOrigem } from "../conversa/origem.ts";
import { dataHora } from "../lib/formato.ts";
import { cn } from "../lib/utils.ts";
import { DESCRICOES } from "../providers.ts";
import { type Catalogo, tituloDaTarefa } from "../tarefas/catalogo.ts";
import { type ListaGravadas, useConversasGravadas } from "./ConversasGravadas.tsx";
import { entradaDoTitulo } from "./titulo.ts";

type Tom = "info" | "warning" | "success";

/** O estado da sessão, quando a pessoa precisa saber dele. */
const ROTULOS_ESTADO: Partial<Record<EstadoConversa, string>> = {
  respondendo: "Respondendo",
  caiu: "A IA parou; retoma na próxima mensagem",
};

/** O estado escrito pela atividade da conversa, que vale mais que o estado gravado. */
const ESTADOS_ATIVIDADE: Readonly<Record<Atividade["situacao"], { readonly rotulo: string; readonly tom: Tom }>> = {
  andamento: { rotulo: "Respondendo", tom: "info" },
  permissao: { rotulo: "Pede permissão", tom: "warning" },
  pronta: { rotulo: "Resposta pronta", tom: "success" },
  limite: { rotulo: "No limite da assinatura", tom: "warning" },
};

const CORES: Readonly<Record<Tom, string>> = {
  info: "text-info-foreground",
  warning: "text-warning-foreground",
  success: "text-success-foreground",
};

/** O estado escrito por uma atividade: o andamento dito pelo dono (`detalhe`, "IA: 7 de 12 partes"), senão o da situação. */
export function estadoDaAtividade(atividade: Atividade): { readonly rotulo: string; readonly tom: Tom } {
  const daSituacao = ESTADOS_ATIVIDADE[atividade.situacao];
  return atividade.detalhe === undefined ? daSituacao : { ...daSituacao, rotulo: atividade.detalhe };
}

/** O estado escrito na linha de um item da lista. */
export function EstadoEscrito({ estado }: { readonly estado: { readonly rotulo: string; readonly tom: Tom } }) {
  return (
    <span className={cn("font-semibold", CORES[estado.tom])} data-estado>
      {estado.rotulo}
    </span>
  );
}

/** O estado de uma conversa na linha: o da atividade, senão o do estado (a queda), ou nenhum. */
function estadoDe(
  conversa: ResumoConversa,
  atividade: Atividade | undefined,
): { readonly rotulo: string; readonly tom: Tom } | undefined {
  if (atividade !== undefined) return ESTADOS_ATIVIDADE[atividade.situacao];
  const rotulo = ROTULOS_ESTADO[conversa.estado];
  return rotulo === undefined ? undefined : { rotulo, tom: conversa.estado === "caiu" ? "warning" : "info" };
}

/**
 * O título e o subtítulo da linha. Da conversa de um cartão, o subtítulo é a tarefa (a do catálogo ou, fora
 * dele, a que o servidor ainda guarda), e o título é a entrada principal, se o título gravado é o pedido
 * do manifesto. `conteudo`: o título é texto da pessoa (a mensagem dela, a entrada), não do app.
 */
function rotuloDaConversa(
  conversa: ResumoConversa,
  catalogo: Catalogo,
): { readonly titulo: string; readonly subtitulo?: string; readonly conteudo: boolean } {
  const gravado = { titulo: conversa.titulo || "Conversa sem mensagens", conteudo: conversa.titulo !== "" };
  if (conversa.tarefa === undefined || catalogo.fase !== "pronto") return gravado;
  const subtitulo = tituloDaTarefa(catalogo, conversa.tarefa);
  if (subtitulo === undefined) return gravado;
  const abre = catalogo.tarefas.find((tarefa) => tarefa.id === conversa.tarefa)?.abre;
  const entrada = abre?.tipo === "conversa" ? entradaDoTitulo(conversa.titulo, abre.pedido) : undefined;
  return entrada === undefined ? { ...gravado, subtitulo } : { titulo: entrada, subtitulo, conteudo: true };
}

/** O item da tela na lista: o fundo do hover, que fica (sem barra nem borda). */
export const CLASSE_ATUAL = "bg-accent";

/** O nome da tarefa de uma conversa aberta por um cartão, do catálogo; da conversa livre, nada. */
export const tarefaDaConversa = (conversa: ResumoConversa, catalogo: Catalogo): string | undefined =>
  conversa.tarefa === undefined || catalogo.fase !== "pronto" ? undefined : tituloDaTarefa(catalogo, conversa.tarefa);

/** As mesmas ações de uma conversa no menu de contexto (botão direito) e no menu ⋯. */
function AcoesConversa({
  Item,
  Separador,
  naOrigem,
  arquivada,
  emAndamento,
  aoAbrirTelaCheia,
  aoArquivar,
  aoApagar,
}: {
  readonly Item: typeof MenuItem | typeof ContextMenuItem;
  readonly Separador: typeof MenuSeparator | typeof ContextMenuSeparator;
  readonly naOrigem: boolean;
  readonly arquivada: boolean;
  readonly emAndamento: boolean;
  readonly aoAbrirTelaCheia: () => void;
  readonly aoArquivar?: ((arquivar: boolean) => void) | undefined;
  readonly aoApagar: () => void;
}) {
  return (
    <>
      {naOrigem ? (
        <Item onClick={aoAbrirTelaCheia}>
          <Maximize2Icon aria-hidden /> Abrir em tela cheia
        </Item>
      ) : null}
      {aoArquivar === undefined ? null : arquivada ? (
        <Item onClick={() => aoArquivar(false)}>
          <ArchiveRestoreIcon aria-hidden /> Desarquivar
        </Item>
      ) : (
        <Item disabled={emAndamento} onClick={() => aoArquivar(true)}>
          <ArchiveIcon aria-hidden /> Arquivar
        </Item>
      )}
      {naOrigem || aoArquivar !== undefined ? <Separador /> : null}
      <Item className="text-destructive-foreground [&_svg]:text-destructive-foreground" onClick={aoApagar}>
        <Trash2Icon aria-hidden /> Apagar…
      </Item>
    </>
  );
}

/** Uma conversa na lista: o link, o menu de contexto (botão direito) e o ⋯ no hover. */
export function LinhaConversa({
  conversa,
  atual,
  aoArquivar,
  aoApagar,
  aoEscolher,
}: {
  readonly conversa: ResumoConversa;
  /** É a conversa da tela: fica marcada (`aria-current`). */
  readonly atual: boolean;
  /** Arquiva (`true`) ou desarquiva; ausente nas filhas de um trabalho já arquivado. */
  readonly aoArquivar?: ((arquivar: boolean) => void) | undefined;
  readonly aoApagar: () => void;
  /** Escolhida (o link ou "Abrir em tela cheia"): a lista por cima se fecha. */
  readonly aoEscolher?: (() => void) | undefined;
}) {
  const navegar = useNavigate();
  const roteador = useRouter();
  const { atividades, catalogo } = useConversasGravadas();
  const atividade = atividades.get(conversa.id);
  const estado = estadoDe(conversa, atividade);
  const { titulo, subtitulo, conteudo } = rotuloDaConversa(conversa, catalogo);
  const naOrigem = rotaDaOrigem(conversa);
  const arquivada = conversa.arquivadaEm !== undefined;
  const emAndamento =
    atividade?.situacao === "andamento" || atividade?.situacao === "permissao" || conversa.estado === "respondendo";
  // Na origem, com a conversa no painel; sem ela, na tela cheia.
  const destino = naOrigem ?? roteador.buildLocation({ to: "/conversa", search: { id: conversa.id } }).href;
  const abrirTelaCheia = () => {
    aoEscolher?.();
    void navegar({ to: "/conversa", search: { id: conversa.id } });
  };
  const corpo: ReactNode = (
    <>
      <span className="truncate" data-conteudo={conteudo ? "" : undefined}>
        {titulo}
      </span>
      {subtitulo === undefined ? null : (
        <span className="truncate text-foreground/80 text-micro" data-tarefa-da-conversa>
          {subtitulo}
        </span>
      )}
      <span className="flex flex-wrap items-center gap-x-2 text-muted-foreground text-micro">
        <span>{DESCRICOES[conversa.provider].nome}</span>
        <span>{dataHora(conversa.atualizadaEm)}</span>
        {estado === undefined ? null : <EstadoEscrito estado={estado} />}
      </span>
      {conversa.origem === undefined ? null : (
        <span className="truncate text-muted-foreground text-micro" data-origem>
          {conversa.origem.rotulo}
        </span>
      )}
    </>
  );
  const acoes = {
    naOrigem: naOrigem !== undefined,
    arquivada,
    emAndamento,
    aoAbrirTelaCheia: abrirTelaCheia,
    aoArquivar,
    aoApagar,
  };
  return (
    <ContextMenu>
      <ContextMenuTrigger
        render={<li className={cn("group flex items-start gap-1 rounded-md hover:bg-accent", atual && CLASSE_ATUAL)} />}
      >
        <LinkDaRota
          href={destino}
          aria-current={atual ? "page" : undefined}
          onClick={() => aoEscolher?.()}
          className="flex min-w-0 flex-1 items-start gap-1.5 rounded-md px-2 py-1.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {conversa.tarefa === undefined ? (
            <MessageSquareTextIcon aria-hidden className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
          ) : (
            <ListChecksIcon aria-hidden className="mt-0.5 size-3.5 shrink-0 text-foreground" />
          )}
          <span className={cn("flex min-w-0 flex-col gap-0.5 font-medium", atual && "font-semibold")}>{corpo}</span>
        </LinkDaRota>

        <Menu>
          <MenuTrigger
            render={
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Mais ações da conversa “${titulo}”`}
                // O rótulo leva o título, que é texto da pessoa.
                data-conteudo={conteudo ? "" : undefined}
                title="Mais ações"
                className="mt-1 mr-1 shrink-0 opacity-0 focus-visible:opacity-100 group-hover:opacity-100 data-popup-open:opacity-100"
              />
            }
          >
            <EllipsisIcon />
          </MenuTrigger>
          <MenuPopup onContextMenu={(evento) => evento.stopPropagation()}>
            <AcoesConversa Item={MenuItem} Separador={MenuSeparator} {...acoes} />
          </MenuPopup>
        </Menu>
      </ContextMenuTrigger>
      <ContextMenuPopup>
        <AcoesConversa Item={ContextMenuItem} Separador={ContextMenuSeparator} {...acoes} />
      </ContextMenuPopup>
    </ContextMenu>
  );
}

/** A carga das conversas, a falha ou a lista vazia; `undefined` com conversas a mostrar. */
export function estadoDaCarga(lista: ListaGravadas, vazia: ReactNode): ReactNode {
  if (lista.fase === "carregando") {
    return (
      <p className="flex items-center gap-2 px-2 text-muted-foreground text-sm">
        <Spinner size="sm" /> Carregando as conversas…
      </p>
    );
  }
  if (lista.fase === "falhou") return <AvisoErro erro={lista.erro} />;
  return lista.conversas.length === 0 ? vazia : undefined;
}
