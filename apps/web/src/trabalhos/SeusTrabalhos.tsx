/**
 * A lista "Seus trabalhos" (`docs/plans/navegacao.md`, decisões 3 a 9), na moldura, entre o trilho e a
 * tela: "+ Novo pedido" no alto (leva ao Início com o foco na caixa, `novoPedido.ts`) e as conversas
 * gravadas nos grupos Hoje, Esta semana e Antes (`grupos.ts`), cada uma com o estado escrito, a tarefa de
 * subtítulo e a origem (`LinhaConversa`). A conversa da tela fica marcada (`aria-current`). Antes mostra 10
 * itens, e "Mostrar mais" acrescenta 20. As revisões de PPC ainda não entram (etapa 4).
 *
 * É a mesma lista ao lado e por cima da tela; por cima, escolher um item (`aoEscolher`) a fecha.
 */
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { PlusIcon } from "lucide-react";
import { type Ref, useId, useState } from "react";
import { estadoDaCarga, LinhaConversa, useApagarConversas } from "../components/ListaConversas.tsx";
import { Button } from "../components/ui/button.tsx";
import { useConversaDaTela, useConversasGravadas } from "./ConversasGravadas.tsx";
import { agruparPorData, ANTES_A_MAIS, ANTES_INICIAL, ROTULOS_GRUPO } from "./grupos.ts";
import { estadoNovoPedido } from "./novoPedido.ts";

export function SeusTrabalhos({
  id,
  ref,
  aoEscolher,
}: {
  /** O id da `nav`, que o botão "Trabalhos" do trilho controla. */
  readonly id: string;
  readonly ref?: Ref<HTMLElement>;
  /** Um item escolhido (a lista por cima se fecha). */
  readonly aoEscolher?: () => void;
}) {
  const navegar = useNavigate();
  const noInicio = useRouterState({ select: (s) => s.location.pathname === "/" });
  const { lista, agora } = useConversasGravadas();
  const daTela = useConversaDaTela();
  const [limiteAntes, setLimiteAntes] = useState(ANTES_INICIAL);
  const idTitulo = useId();
  const grupos = agruparPorData(
    lista.fase === "pronta" ? lista.conversas : [],
    (conversa) => conversa.atualizadaEm,
    agora,
    limiteAntes,
  );
  const { selecao, barra, dialogo, apagar } = useApagarConversas(grupos.flatMap((grupo) => grupo.itens));
  const carga = estadoDaCarga(lista, <p className="px-2.5 text-muted-foreground text-sm">Nenhum trabalho ainda.</p>);

  return (
    <nav
      ref={ref}
      id={id}
      tabIndex={-1}
      aria-labelledby={idTitulo}
      className="flex h-full w-full flex-col border-border border-r bg-muted/40 outline-none"
    >
      <div className="px-2.5 pt-3">
        <Button
          variant="outline"
          className="w-full justify-start"
          onClick={() => {
            aoEscolher?.();
            void navegar({
              to: "/",
              replace: noInicio,
              state: (anterior) => ({ ...anterior, ...estadoNovoPedido() }),
            });
          }}
        >
          <PlusIcon /> Novo pedido
        </Button>
      </div>
      <h2 id={idTitulo} className="px-4 pt-4 pb-1 font-semibold text-small">
        Seus trabalhos
      </h2>
      <div className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto px-2 pb-3">
        {carga ?? (
          <>
            {barra}
            {grupos.map(({ grupo, itens, ocultos }) => (
              <section key={grupo} aria-labelledby={`${idTitulo}-${grupo}`} className="flex flex-col">
                <h3 id={`${idTitulo}-${grupo}`} className="px-2.5 pt-2 pb-1 text-muted-foreground text-micro">
                  {ROTULOS_GRUPO[grupo]}
                </h3>
                <ul className="flex flex-col gap-0.5">
                  {itens.map((conversa) => (
                    <LinhaConversa
                      key={conversa.id}
                      conversa={conversa}
                      atual={conversa.id === daTela}
                      selecao={selecao}
                      aoApagar={() => apagar(conversa)}
                      aoEscolher={aoEscolher}
                    />
                  ))}
                </ul>
                {ocultos === 0 ? null : (
                  <Button
                    variant="ghost"
                    size="xs"
                    className="mt-1 self-start"
                    onClick={() => setLimiteAntes((limite) => limite + ANTES_A_MAIS)}
                  >
                    Mostrar mais
                  </Button>
                )}
              </section>
            ))}
          </>
        )}
        {dialogo}
      </div>
    </nav>
  );
}
