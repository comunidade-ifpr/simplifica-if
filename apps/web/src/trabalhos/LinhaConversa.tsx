/**
 * A linha de uma conversa gravada (`ConversasGravadas.tsx`) na lista "Seus trabalhos" da moldura
 * (`SeusTrabalhos.tsx` e, sob uma revisão, `LinhaTrabalho.tsx`), em duas linhas no máximo, como a do
 * trabalho de um módulo: em cima, o título e, à direita, a data curta (`DataDaLinha`); embaixo, o subtítulo
 * e, quando importa, o estado escrito ("Respondendo", "Pede permissão", "Resposta pronta"; o da atividade da
 * conversa, que vale mais que o estado gravado). A IA e a data inteira ficam na dica e, para o leitor de
 * tela, no nome do link (a data curta fica fora dele).
 *
 * A conversa nascida de um cartão do catálogo leva o ícone de Tarefas (o do trilho), a tarefa de subtítulo
 * e, no título, a entrada principal (`trabalhos/titulo.ts`), quando o título gravado ainda é o pedido
 * montado; a conversa livre, o balão. É a regra das linhas que vêm de uma tarefa, a mesma do trabalho de um
 * módulo (`LinhaTrabalho.tsx`): o objeto no título, a tarefa embaixo. Cada uma abre a conversa em
 * `/conversa?id=…`. A conversa que nasceu de outra tela (a conversa ao lado de uma revisão de PPC) tem a
 * origem de subtítulo ("da revisão do PPC de Enfermagem"; "revisão apagada" depois), salvo sob o trabalho
 * dela, que já a diz, e, enquanto a origem existe, abre nela, com a conversa no painel (`rotaDaOrigem`).
 *
 * O clique com o botão direito (menu de contexto) e o botão ⋯ no hover abrem o mesmo menu de ações:
 * "Abrir em tela cheia" (quando há origem), "Arquivar" / "Desarquivar" e "Apagar…". O ⋯ toma o lugar da
 * data enquanto aparece.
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
import { dataHora, quandoNaLista } from "../lib/formato.ts";
import { cn } from "../lib/utils.ts";
import { DESCRICOES } from "../providers.ts";
import type { Catalogo } from "../tarefas/catalogo.ts";
import { type ListaGravadas, useConversasGravadas } from "./ConversasGravadas.tsx";
import { nomeDaConversa } from "./titulo.ts";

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

/** O estado escrito na linha de um item da lista; o subtítulo ao lado encolhe antes dele. */
export function EstadoEscrito({ estado }: { readonly estado: { readonly rotulo: string; readonly tom: Tom } }) {
  return (
    <span className={cn("max-w-full shrink-0 truncate font-semibold", CORES[estado.tom])} data-estado>
      {estado.rotulo}
    </span>
  );
}

/**
 * A data curta à direita do título (`quandoNaLista`: a hora hoje, o dia da semana nesta semana, o dia e o
 * mês antes), pelo "agora" dos grupos. Fora do nome do link, que leva a data inteira num `sr-only` (e a dica
 * também). Com `daLugarAoMenu`, some quando o ⋯ da linha aparece (hover, foco do teclado nele, menu aberto), que fica por cima dela.
 */
export function DataDaLinha({ quando, daLugarAoMenu }: { readonly quando: string; readonly daLugarAoMenu: boolean }) {
  const { agora } = useConversasGravadas();
  return (
    <time
      aria-hidden
      dateTime={quando}
      data-quando
      className={cn(
        "shrink-0 font-normal text-muted-foreground text-micro tabular-nums",
        daLugarAoMenu &&
          "group-hover:invisible group-has-[[data-popup-open]]:invisible group-has-[[data-menu-linha]:focus-visible]:invisible",
      )}
    >
      {quandoNaLista(quando, agora)}
    </time>
  );
}

/** O ⋯ da linha: no canto de cima, sobre a data, visível no hover, no foco do teclado e com o menu aberto. */
export const CLASSE_MENU_LINHA =
  "absolute top-1 right-1 opacity-0 focus-visible:opacity-100 group-hover:opacity-100 data-popup-open:opacity-100";

/** A segunda linha de um item: o subtítulo, que encolhe, e o estado escrito ao lado. */
export function SegundaLinha({ children }: { readonly children: ReactNode }) {
  return (
    <span className="flex min-w-0 items-center gap-x-2 font-normal text-muted-foreground text-micro">{children}</span>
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
  // O mesmo nome do cabeçalho da conversa (`nomeDaConversa`).
  const { titulo, tarefa } = nomeDaConversa(conversa, catalogo);
  return {
    titulo: titulo ?? "Conversa sem mensagens",
    conteudo: titulo !== undefined,
    ...(tarefa === undefined ? {} : { subtitulo: tarefa }),
  };
}

/** O item da tela na lista: o fundo do hover, que fica (sem barra nem borda). */
export const CLASSE_ATUAL = "bg-accent";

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
  sobOTrabalho = false,
  aoArquivar,
  aoApagar,
  aoEscolher,
}: {
  readonly conversa: ResumoConversa;
  /** É a conversa da tela: fica marcada (`aria-current`). */
  readonly atual: boolean;
  /** Está sob o trabalho de que nasceu (`LinhaTrabalho`), que já diz a origem. */
  readonly sobOTrabalho?: boolean | undefined;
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
  const origem = sobOTrabalho ? undefined : conversa.origem?.rotulo;
  const corpo: ReactNode = (
    <>
      <span className="flex min-w-0 items-baseline gap-2">
        <span className="min-w-0 flex-1 truncate" data-conteudo={conteudo ? "" : undefined}>
          {titulo}
        </span>
        <DataDaLinha quando={conversa.atualizadaEm} daLugarAoMenu />
      </span>
      {subtitulo === undefined && origem === undefined && estado === undefined ? null : (
        <SegundaLinha>
          {subtitulo === undefined ? null : (
            <span className="min-w-0 truncate text-foreground/80" data-tarefa-da-conversa>
              {subtitulo}
            </span>
          )}
          {subtitulo !== undefined || origem === undefined ? null : (
            <span className="min-w-0 truncate" data-origem>
              {origem}
            </span>
          )}
          {estado === undefined ? null : <EstadoEscrito estado={estado} />}
        </SegundaLinha>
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
        render={<li className={cn("group relative rounded-md hover:bg-accent", atual && CLASSE_ATUAL)} />}
      >
        <LinkDaRota
          href={destino}
          aria-current={atual ? "page" : undefined}
          // A IA e a data inteira, que saíram da linha.
          title={`Conversa com o ${DESCRICOES[conversa.provider].curto} · ${dataHora(conversa.atualizadaEm)}`}
          onClick={() => aoEscolher?.()}
          className="flex min-w-0 items-start gap-1.5 rounded-md px-2 py-1.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {conversa.tarefa === undefined ? (
            <MessageSquareTextIcon aria-hidden className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
          ) : (
            <ListChecksIcon aria-hidden className="mt-0.5 size-3.5 shrink-0 text-foreground" />
          )}
          <span className={cn("flex min-w-0 flex-1 flex-col gap-0.5 font-medium", atual && "font-semibold")}>
            {corpo}
          </span>
          <span className="sr-only">
            , conversa com o {DESCRICOES[conversa.provider].curto}, atualizada em {dataHora(conversa.atualizadaEm)}
          </span>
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
                data-menu-linha
                className={CLASSE_MENU_LINHA}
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
