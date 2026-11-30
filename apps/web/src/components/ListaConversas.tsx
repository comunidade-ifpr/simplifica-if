/**
 * As conversas gravadas (`trabalhos/ConversasGravadas.tsx`), da mais recente para a mais antiga, e a linha de
 * cada uma, comum à lista "Seus trabalhos" da moldura e às conversas recentes do Início: o título, a IA, a
 * data e, quando importa, o estado escrito ("Respondendo", "Pede permissão", "Resposta pronta"; o da
 * atividade da conversa, que vale mais que o estado gravado). A conversa nascida de um cartão do catálogo
 * leva a tarefa como subtítulo e, no título, a entrada principal (`trabalhos/titulo.ts`), quando o título
 * gravado ainda é o pedido montado. Cada uma abre a conversa em `/conversa?id=…`, e o ⋯ ao lado apaga
 * (`ApagarConversas`). A conversa que nasceu de outra tela (a conversa ao lado de uma revisão de PPC) mostra
 * a origem ("da revisão do PPC de Enfermagem"; "revisão apagada" depois) e, enquanto a origem existe, abre
 * nela, com a conversa no painel (`rotaDaOrigem`); o ⋯ dela oferece "Abrir em tela cheia". "Selecionar"
 * troca os links por caixas de marcar, para apagar várias de uma vez (`useApagarConversas`).
 */
import type { Atividade, EstadoConversa, ResumoConversa } from "@simplifica-if/contratos-app";
import { useNavigate, useRouter } from "@tanstack/react-router";
import { EllipsisIcon, MessageSquareTextIcon } from "lucide-react";
import { type ReactNode, useState } from "react";
import { ApagarConversas, type ConversaParaApagar } from "../apagar/ApagarConversas.tsx";
import { BarraSelecao, type Selecao, useSelecao } from "../apagar/Selecao.tsx";
import { rotaDaOrigem } from "../conversa/origem.ts";
import { dataHora } from "../lib/formato.ts";
import { cn } from "../lib/utils.ts";
import { DESCRICOES } from "../providers.ts";
import { type Catalogo, tituloDaTarefa } from "../tarefas/catalogo.ts";
import { type ListaGravadas, useConversasGravadas } from "../trabalhos/ConversasGravadas.tsx";
import { entradaDoTitulo } from "../trabalhos/titulo.ts";
import { AvisoErro } from "./AvisoErro.tsx";
import { LinkDaRota } from "./LinkDaRota.tsx";
import { Button } from "./ui/button.tsx";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "./ui/menu.tsx";
import { Spinner } from "./ui/spinner.tsx";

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
export function rotuloDaConversa(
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

const paraApagar = (c: ResumoConversa): ConversaParaApagar => ({ id: c.id, titulo: c.titulo, provider: c.provider });

/**
 * A seleção e o apagar de uma lista de conversas: a barra ("Selecionar", a contagem, "Apagar"), o diálogo
 * (montado em toda forma da lista: a recarga depois de apagar não o desmonta) e o apagar de uma pelo ⋯.
 */
export function useApagarConversas(visiveis: ReadonlyArray<ResumoConversa>) {
  const { recarregar } = useConversasGravadas();
  const [apagando, setApagando] = useState<ReadonlyArray<ConversaParaApagar> | null>(null);
  const selecao = useSelecao(visiveis.map((c) => c.id));
  const barra = (
    <BarraSelecao
      selecao={selecao}
      total={visiveis.length}
      nomes={["conversa", "conversas"]}
      aoApagar={() => setApagando(visiveis.filter((c) => selecao.marcada(c.id)).map(paraApagar))}
    />
  );
  const dialogo = (
    <ApagarConversas
      conversas={apagando}
      aoFechar={() => setApagando(null)}
      aoApagadas={() => {
        selecao.encerrar();
        recarregar();
      }}
    />
  );
  return { selecao, barra, dialogo, apagar: (c: ResumoConversa) => setApagando([paraApagar(c)]) };
}

/** Uma conversa na lista: o link (ou a caixa de marcar, na seleção) e o ⋯. */
export function LinhaConversa({
  conversa,
  atual,
  selecao,
  aoApagar,
  aoEscolher,
}: {
  readonly conversa: ResumoConversa;
  /** É a conversa da tela: fica marcada (`aria-current`). */
  readonly atual: boolean;
  readonly selecao: Selecao;
  readonly aoApagar: () => void;
  /** Escolhida (o link ou "Abrir em tela cheia"): a lista por cima se fecha. */
  readonly aoEscolher?: (() => void) | undefined;
}) {
  const navegar = useNavigate();
  const roteador = useRouter();
  const { atividades, catalogo } = useConversasGravadas();
  const estado = estadoDe(conversa, atividades.get(conversa.id));
  const { titulo, subtitulo, conteudo } = rotuloDaConversa(conversa, catalogo);
  const naOrigem = rotaDaOrigem(conversa);
  // Na origem, com a conversa no painel; sem ela, na tela cheia.
  const destino = naOrigem ?? roteador.buildLocation({ to: "/conversa", search: { id: conversa.id } }).href;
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
  return (
    <li
      className={cn(
        "group flex items-start gap-1 rounded-md hover:bg-accent",
        atual && "bg-card shadow-[inset_3px_0_0_var(--foreground)] ring-1 ring-border",
      )}
    >
      {selecao.ativa ? (
        <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-2 rounded-md px-2 py-1.5 text-sm">
          <input
            type="checkbox"
            className="mt-0.5 size-4 shrink-0 accent-primary"
            checked={selecao.marcada(conversa.id)}
            onChange={() => selecao.alternar(conversa.id)}
          />
          <span className="flex min-w-0 flex-col gap-0.5 font-medium">{corpo}</span>
        </label>
      ) : (
        <LinkDaRota
          href={destino}
          aria-current={atual ? "page" : undefined}
          onClick={() => aoEscolher?.()}
          className="flex min-w-0 flex-1 items-start gap-1.5 rounded-md px-2 py-1.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <MessageSquareTextIcon aria-hidden className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
          <span className={cn("flex min-w-0 flex-col gap-0.5 font-medium", atual && "font-semibold")}>{corpo}</span>
        </LinkDaRota>
      )}

      {selecao.ativa ? null : (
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
          <MenuPopup>
            {naOrigem === undefined ? null : (
              <MenuItem
                onClick={() => {
                  aoEscolher?.();
                  void navegar({ to: "/conversa", search: { id: conversa.id } });
                }}
              >
                Abrir em tela cheia
              </MenuItem>
            )}
            <MenuItem className="text-destructive-foreground" onClick={aoApagar}>
              Apagar…
            </MenuItem>
          </MenuPopup>
        </Menu>
      )}
    </li>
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

/** As conversas recentes, numa lista só (o Início). */
export function ListaConversas({
  atual,
  limite,
}: {
  /** O id da conversa aberta, destacada na lista. */
  readonly atual?: string | undefined;
  /** Quantas mostrar (todas, sem ele). */
  readonly limite?: number;
}) {
  const { lista } = useConversasGravadas();
  const todas = lista.fase === "pronta" ? lista.conversas : [];
  const visiveis = limite === undefined ? todas : todas.slice(0, limite);
  const { selecao, barra, dialogo, apagar } = useApagarConversas(visiveis);
  const carga = estadoDaCarga(
    lista,
    <p data-sem-conversas className="px-2 text-muted-foreground text-sm">
      Nenhuma conversa ainda.
    </p>,
  );
  return (
    <>
      {carga ?? (
        <>
          {barra}
          <ul className="flex flex-col gap-1" aria-label="Conversas">
            {visiveis.map((conversa) => (
              <LinhaConversa
                key={conversa.id}
                conversa={conversa}
                atual={conversa.id === atual}
                selecao={selecao}
                aoApagar={() => apagar(conversa)}
              />
            ))}
          </ul>
        </>
      )}
      {dialogo}
    </>
  );
}
