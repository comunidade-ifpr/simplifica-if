/**
 * A lista "Seus trabalhos" (`docs/plans/navegacao.md`, decisões 3 a 9), na moldura, entre o trilho e a
 * tela: "+ Novo pedido" no alto (leva ao Início com o foco na caixa, `novoPedido.ts`) e os itens nos grupos
 * Hoje, Esta semana e Antes (`grupos.ts`): os trabalhos dos módulos (a revisão de PPC, `LinhaTrabalho`), com
 * as conversas que nasceram deles embaixo, e as outras conversas (`LinhaConversa`: o estado escrito, a
 * tarefa de subtítulo e a origem), juntados por `juntarTrabalhos`. As conversas de um trabalho aparecem com
 * uma delas na tela cheia ou pedindo atenção, e com ele aberto na tela, se a pessoa não as fechou; nos
 * outros casos, "N conversas" as mostra. Na seleção (apagar várias), as de todos os trabalhos aparecem. O
 * trabalho da tela e a conversa da tela ficam marcados (`aria-current`); com a conversa de uma revisão no
 * painel, a revisão é que está na tela. Antes mostra 10 itens do primeiro nível, e "Mostrar mais"
 * acrescenta 20.
 *
 * É a mesma lista ao lado e por cima da tela; por cima, escolher um item (`aoEscolher`) a fecha.
 */
import type { Atividade, ResumoConversa } from "@simplifica-if/contratos-app";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { PlusIcon } from "lucide-react";
import { type Ref, useId, useState } from "react";
import { estadoDaCarga, LinhaConversa, useApagarConversas } from "../components/ListaConversas.tsx";
import { Button } from "../components/ui/button.tsx";
import { useConversaDaTela, useConversasGravadas } from "./ConversasGravadas.tsx";
import { agruparPorData, ANTES_A_MAIS, ANTES_INICIAL, ROTULOS_GRUPO } from "./grupos.ts";
import { chaveDoItem, filhasAparecem, type ItemTrabalhos, juntarTrabalhos, rotaAberta } from "./itens.ts";
import { LinhaTrabalho } from "./LinhaTrabalho.tsx";
import { estadoNovoPedido } from "./novoPedido.ts";

/** Um item com o que a tela decide dele: um trabalho sabe se está na tela e se as conversas dele aparecem. */
type ItemNaLista =
  | Extract<ItemTrabalhos, { readonly tipo: "conversa" }>
  | (Extract<ItemTrabalhos, { readonly tipo: "trabalho" }> & {
      readonly atual: boolean;
      /** As conversas aparecem pelos motivos e pela escolha da pessoa (`filhasAparecem`), fora da seleção. */
      readonly filhasAVista: boolean;
    });

/** A conversa pede atenção: pede permissão, tem resposta pronta ou parou no limite. */
const pedeAtencao = (atividade: Atividade | undefined): boolean =>
  atividade !== undefined && atividade.situacao !== "andamento";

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
  const local = useRouterState({ select: (s) => s.location.href });
  const { lista, trabalhos, agora, atividades, atividadesPorRota, escolhas, escolher } = useConversasGravadas();
  const daTela = useConversaDaTela();
  const [limiteAntes, setLimiteAntes] = useState(ANTES_INICIAL);
  const idTitulo = useId();
  const grupos = agruparPorData(
    juntarTrabalhos(trabalhos, lista.fase === "pronta" ? lista.conversas : []).map((item): ItemNaLista => {
      if (item.tipo === "conversa") return item;
      const atual = rotaAberta(local, item.trabalho.rota);
      const forcadas = item.filhas.some((filha) => filha.id === daTela || pedeAtencao(atividades.get(filha.id)));
      const filhasAVista = filhasAparecem({ naTela: atual, forcadas }, escolhas.get(item.trabalho.id));
      return { ...item, atual, filhasAVista };
    }),
    (item) => item.usadoEm,
    agora,
    limiteAntes,
  );
  // As conversas da seleção, na ordem da lista: as do primeiro nível e as de todos os trabalhos, também os
  // recolhidos (na seleção, todos se abrem).
  const conversas = grupos.flatMap((grupo) =>
    grupo.itens.flatMap((item): ReadonlyArray<ResumoConversa> =>
      item.tipo === "conversa" ? [item.conversa] : item.filhas,
    ),
  );
  const { selecao, barra, dialogo, apagar } = useApagarConversas(conversas);
  // Sem conversas, a lista ainda pode ter os trabalhos dos módulos.
  const carga =
    lista.fase === "pronta" && trabalhos.length > 0
      ? undefined
      : estadoDaCarga(lista, <p className="px-2.5 text-muted-foreground text-sm">Nenhum trabalho ainda.</p>);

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
                  {itens.map((item) =>
                    item.tipo === "conversa" ? (
                      <LinhaConversa
                        key={chaveDoItem(item)}
                        conversa={item.conversa}
                        atual={item.conversa.id === daTela}
                        selecao={selecao}
                        aoApagar={() => apagar(item.conversa)}
                        aoEscolher={aoEscolher}
                      />
                    ) : (
                      <LinhaTrabalho
                        key={chaveDoItem(item)}
                        trabalho={item.trabalho}
                        filhas={item.filhas}
                        atividade={atividadesPorRota.get(item.trabalho.rota)}
                        atual={item.atual}
                        conversaDaTela={daTela}
                        filhasAVista={selecao.ativa || item.filhasAVista}
                        aoMostrarFilhas={(aberta) => escolher(item.trabalho.id, aberta)}
                        selecao={selecao}
                        aoApagar={apagar}
                        aoEscolher={aoEscolher}
                      />
                    ),
                  )}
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
