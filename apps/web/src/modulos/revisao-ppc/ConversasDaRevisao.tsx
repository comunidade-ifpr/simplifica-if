/**
 * "Conversas desta revisão" (`docs/plans/multitarefa.md`, "Conversa ao lado", decisão 12): as conversas ao
 * lado da revisão aberta, na ordem em que se abriram, cada uma pelo título (e pela pendência de que nasceu,
 * quando ela ainda está na lista), que abre no painel, na aba Conversar; e "Nova conversa sobre esta
 * revisão", o rascunho de uma conversa geral nova com a ficha do PPC. Fica no cabeçalho do documento, ao lado
 * de "Abrir PPC ao lado": sem conversas ainda, é um botão direto ("Conversar") que abre uma nova; com uma ou
 * mais, abre um popover com a lista e "+ Nova conversa sobre esta revisão".
 *
 * A conversa sem título ainda (a primeira mensagem dá o título, e a tela relê a lista depois do envio) aparece
 * pela pendência, ou como "Conversa sobre a revisão". A apagada nesta execução (também em outra janela, quando
 * esta janela fica sabendo) sai daqui na hora; a lista do servidor já não a traz depois.
 */
import { ChevronDownIcon, MessageSquareIcon, PlusIcon } from "lucide-react";
import { useState, useSyncExternalStore } from "react";
import { Button } from "../../components/ui/button.tsx";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "../../components/ui/popover.tsx";
import { useApp } from "../../contexto.tsx";
import { useRevisao } from "./contexto.ts";
import { conversasVivas, pedidoDaConversa, pedidoDeConversaNova } from "./conversa.ts";

export function ConversasDaRevisao() {
  const [estado] = useRevisao();
  const app = useApp();
  const [aberto, setAberto] = useState(false);
  // Redesenha quando uma conversa passa a apagada (`conversasVivas` a tira).
  useSyncExternalStore(app.conversas.observarApagadas, app.conversas.quantasApagadas);
  const lista = estado.lista;
  if (lista === undefined) return null;
  const conversas = conversasVivas(lista, app.conversas);

  const abrir = (conversa: (typeof conversas)[number]) => {
    const pedido = pedidoDaConversa(app, conversa);
    if (pedido === undefined) return;
    app.painel.conversar(pedido);
    setAberto(false);
  };
  const nova = () => {
    const pedido = pedidoDeConversaNova(app);
    if (pedido === undefined) return;
    app.painel.conversar(pedido);
    setAberto(false);
  };

  const itens = conversas.map((c) => {
    const pendencia =
      c.pendencia === null ? undefined : lista.pendencias.find((v) => v.chave === c.pendencia)?.pendencia.titulo;
    const titulo = c.titulo.trim() || pendencia || "Conversa sobre a revisão";
    return (
      <li key={c.conversa}>
        <button
          type="button"
          onClick={() => abrir(c)}
          className="flex w-full cursor-pointer items-start gap-2 rounded-md px-2 py-1.5 text-left text-small outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
        >
          <MessageSquareIcon aria-hidden className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
          <span className="flex min-w-0 flex-col">
            <span className="line-clamp-2 break-words">{titulo}</span>
            {pendencia === undefined || titulo === pendencia ? null : (
              <span className="line-clamp-1 text-muted-foreground text-micro">Pendência: {pendencia}</span>
            )}
          </span>
        </button>
      </li>
    );
  });

  if (conversas.length === 0)
    return (
      <Button variant="outline" onClick={nova} title="Conversar com a IA sobre esta revisão">
        <MessageSquareIcon /> Conversar
      </Button>
    );

  return (
    <Popover open={aberto} onOpenChange={setAberto}>
      <PopoverTrigger
        render={
          <Button
            variant="outline"
            title="Conversas desta revisão"
            aria-label={`Conversas desta revisão (${conversas.length})`}
          />
        }
      >
        <MessageSquareIcon />
        <span>Conversas</span>
        <span className="text-muted-foreground tabular-nums">{conversas.length}</span>
        <ChevronDownIcon aria-hidden className="size-3.5 text-muted-foreground" />
      </PopoverTrigger>
      <PopoverContent align="end" className="flex flex-col gap-2 p-2">
        <PopoverTitle className="px-2 pt-1 font-semibold text-small">Conversas desta revisão</PopoverTitle>
        <ul className="flex max-h-72 flex-col gap-0.5 overflow-y-auto">{itens}</ul>
        <div className="border-border border-t pt-1.5">
          <Button size="sm" variant="ghost" className="w-full justify-start" onClick={nova}>
            <PlusIcon /> Nova conversa sobre esta revisão
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
