/**
 * A lista "Seus trabalhos" (`docs/plans/navegacao.md`, decisões 3 a 9 e 12), na moldura, entre o trilho e a
 * tela: "+ Novo" no alto (leva ao Início com o foco na caixa, `novoPedido.ts`) e os itens nos grupos
 * Hoje, Esta semana e Antes (`grupos.ts`): os trabalhos dos módulos (a revisão de PPC, `LinhaTrabalho`), com
 * as conversas que nasceram deles embaixo, e as outras conversas (`LinhaConversa`: o estado escrito, a
 * tarefa de subtítulo e a origem), separados entre ativos e arquivados por `separarTrabalhos`.
 *
 * As conversas de um trabalho aparecem com uma delas na tela cheia ou pedindo atenção, e com ele aberto na
 * tela, se a pessoa não as fechou; nos outros casos, "N conversas" as mostra. O trabalho da tela e a conversa
 * da tela ficam marcados (`aria-current`); com a conversa de uma revisão no painel, a revisão é que está na
 * tela. Antes mostra 10 itens do primeiro nível, e "Mostrar mais" acrescenta 20.
 *
 * As ações de cada item (arquivar, desarquivar, abrir em tela cheia, apagar) vêm no clique com o botão
 * direito (menu de contexto) e no botão ⋯ no hover. Quando há itens arquivados, um rodapé fixo "Arquivados"
 * alterna a lista para eles, com botão de voltar no topo.
 *
 * É a mesma lista ao lado e por cima da tela; por cima, escolher um item (`aoEscolher`) a fecha.
 */
import type { Atividade, ResumoConversa } from "@simplifica-if/contratos-app";
import { useNavigate, useRouter, useRouterState } from "@tanstack/react-router";
import { ArchiveIcon, ArrowLeftIcon, PlusIcon, SearchIcon, XIcon } from "lucide-react";
import { type Ref, useCallback, useEffect, useId, useRef, useState } from "react";
import { ApagarConversas, type ConversaParaApagar } from "../apagar/ApagarConversas.tsx";
import { DialogoApagar } from "../apagar/DialogoApagar.tsx";
import { AvisoErro } from "../components/AvisoErro.tsx";
import { Button } from "../components/ui/button.tsx";
import { explicarErro, type MensagemErro } from "../conexao/erros.ts";
import { useApi } from "../contexto.tsx";
import { tituloDaTarefaDoModulo } from "../tarefas/catalogo.ts";
import { useConversaDaTela, useConversasGravadas } from "./ConversasGravadas.tsx";
import { agruparPorData, ANTES_A_MAIS, ANTES_INICIAL, ROTULOS_GRUPO } from "./grupos.ts";
import {
  type ApagamentoDeTrabalho,
  buscarNaLista,
  chaveDoItem,
  filhasAparecem,
  type ItemTrabalhos,
  rotaAberta,
  separarTrabalhos,
  type TrabalhoDeModulo,
} from "./itens.ts";
import { estadoDaCarga, LinhaConversa, tarefaDaConversa } from "./LinhaConversa.tsx";
import { LinhaTrabalho } from "./LinhaTrabalho.tsx";
import { estadoNovoPedido } from "./novoPedido.ts";

/** Um item com o que a tela decide dele: um trabalho sabe se está na tela e se as conversas dele aparecem. */
type ItemNaLista =
  | Extract<ItemTrabalhos, { readonly tipo: "conversa" }>
  | (Extract<ItemTrabalhos, { readonly tipo: "trabalho" }> & {
      readonly atual: boolean;
      /** As conversas aparecem pelos motivos e pela escolha da pessoa (`filhasAparecem`). */
      readonly filhasAVista: boolean;
    });

/** A conversa pede atenção: pede permissão, tem resposta pronta ou parou no limite. */
const pedeAtencao = (atividade: Atividade | undefined): boolean =>
  atividade !== undefined && atividade.situacao !== "andamento";

/** A atividade impede arquivar o item agora. */
const bloqueiaArquivar = (atividade: Atividade | undefined): boolean =>
  atividade !== undefined && (atividade.situacao === "andamento" || atividade.situacao === "permissao");

const paraApagar = (c: ResumoConversa): ConversaParaApagar => ({ id: c.id, titulo: c.titulo, provider: c.provider });

export function SeusTrabalhos({
  id,
  ref,
  aoEscolher,
}: {
  /** O id da `nav`, que o botão ◧ do cabeçalho controla. */
  readonly id: string;
  readonly ref?: Ref<HTMLElement>;
  /** Um item escolhido (a lista por cima se fecha). */
  readonly aoEscolher?: () => void;
}) {
  const api = useApi();
  const navegar = useNavigate();
  const roteador = useRouter();
  const noInicio = useRouterState({ select: (s) => s.location.pathname === "/" });
  const local = useRouterState({ select: (s) => s.location.href });
  const {
    lista,
    trabalhos,
    agora,
    atividades,
    atividadesPorRota,
    rotasEmAndamento,
    escolhas,
    escolher,
    recarregar,
    catalogo,
  } = useConversasGravadas();
  const daTela = useConversaDaTela();
  const [limiteAntes, setLimiteAntes] = useState(ANTES_INICIAL);
  const [vendoArquivados, setVendoArquivados] = useState(false);
  const [consulta, setConsulta] = useState("");
  const [erroAcao, setErroAcao] = useState<MensagemErro | undefined>(undefined);
  const [apagandoConversas, setApagandoConversas] = useState<ReadonlyArray<ConversaParaApagar> | null>(null);
  const [apagandoTrabalho, setApagandoTrabalho] = useState<TrabalhoDeModulo | null>(null);
  const [previaTrabalho, setPreviaTrabalho] = useState<{
    readonly id: string;
    readonly dado: ApagamentoDeTrabalho;
  } | null>(null);
  const [erroPreviaTrabalho, setErroPreviaTrabalho] = useState<{
    readonly id: string;
    readonly erro: MensagemErro;
  } | null>(null);
  const trabalhoApagado = useRef(false);
  const navRef = useRef<HTMLElement | null>(null);
  const voltarRef = useRef<HTMLButtonElement>(null);
  const rodapeRef = useRef<HTMLButtonElement>(null);
  const idTitulo = useId();

  const ligarNav = useCallback(
    (elemento: HTMLElement | null) => {
      navRef.current = elemento;
      if (typeof ref === "function") ref(elemento);
      else if (ref != null) ref.current = elemento;
    },
    [ref],
  );

  useEffect(() => {
    const preparar = apagandoTrabalho?.prepararApagar;
    if (apagandoTrabalho === null || preparar === undefined) return;
    let vivo = true;
    const alvo = apagandoTrabalho;
    preparar().then(
      (dado) => {
        if (!vivo) return;
        if (dado === undefined) setApagandoTrabalho(null);
        else setPreviaTrabalho({ id: alvo.id, dado });
      },
      (motivo: unknown) => vivo && setErroPreviaTrabalho({ id: alvo.id, erro: explicarErro(motivo) }),
    );
    return () => {
      vivo = false;
    };
  }, [apagandoTrabalho]);

  const { ativos, arquivados } = separarTrabalhos(trabalhos, lista.fase === "pronta" ? lista.conversas : []);
  const mostrandoArquivados = vendoArquivados && arquivados.length > 0;

  // Ao trocar de vista (inclusive ao sair do último arquivado), mantém o foco dentro da barra.
  const vistaAnterior = useRef(mostrandoArquivados);
  useEffect(() => {
    if (vistaAnterior.current === mostrandoArquivados) return;
    vistaAnterior.current = mostrandoArquivados;
    if (mostrandoArquivados) voltarRef.current?.focus({ preventScroll: true });
    else (rodapeRef.current ?? navRef.current)?.focus({ preventScroll: true });
  }, [mostrandoArquivados]);

  const devolverFocoSePerdido = () => {
    queueMicrotask(() => {
      if (document.activeElement === null || document.activeElement === document.body) {
        navRef.current?.focus({ preventScroll: true });
      }
    });
  };

  const itensDaVista = mostrandoArquivados ? arquivados : ativos;
  // A busca vale para a lista em aberto; com ela, "Antes" mostra tudo o que casou.
  const buscando = !mostrandoArquivados && consulta.trim() !== "";
  const grupos = agruparPorData(
    // O nome da tarefa (o subtítulo da linha) também conta na busca: "revisar" acha as revisões.
    buscarNaLista(itensDaVista, buscando ? consulta : "", (item) =>
      item.tipo === "conversa"
        ? tarefaDaConversa(item.conversa, catalogo)
        : catalogo.fase === "pronto"
          ? tituloDaTarefaDoModulo(catalogo, item.trabalho.modulo)
          : undefined,
    ).map(({ item, pelasFilhas }): ItemNaLista => {
      if (item.tipo === "conversa") return item;
      const atual = rotaAberta(local, item.trabalho.rota);
      const forcadas = item.filhas.some((filha) => filha.id === daTela || pedeAtencao(atividades.get(filha.id)));
      const filhasAVista = pelasFilhas || filhasAparecem({ naTela: atual, forcadas }, escolhas.get(item.trabalho.id));
      return { ...item, atual, filhasAVista };
    }),
    (item) => item.usadoEm,
    agora,
    buscando ? Number.POSITIVE_INFINITY : limiteAntes,
  );

  const arquivarConversa = (conversa: ResumoConversa, arquivar: boolean) => {
    setErroAcao(undefined);
    void api
      .chamar((cliente) => cliente["conversa.arquivar"]({ sessao: conversa.id, arquivar }))
      .then(
        () => {
          if (arquivar || arquivados.length <= 1) setVendoArquivados(false);
          recarregar();
          devolverFocoSePerdido();
        },
        (motivo: unknown) => setErroAcao(explicarErro(motivo)),
      );
  };

  const arquivarTrabalho = (trabalho: TrabalhoDeModulo, arquivar: boolean) => {
    if (trabalho.arquivar === undefined) return;
    setErroAcao(undefined);
    void trabalho.arquivar(arquivar).then(
      () => {
        if (arquivar || arquivados.length <= 1) setVendoArquivados(false);
        recarregar();
        devolverFocoSePerdido();
      },
      (motivo: unknown) => setErroAcao(explicarErro(motivo)),
    );
  };

  const dadoTrabalho =
    apagandoTrabalho !== null && previaTrabalho !== null && previaTrabalho.id === apagandoTrabalho.id
      ? previaTrabalho.dado
      : null;
  const erroTrabalho =
    apagandoTrabalho !== null && erroPreviaTrabalho !== null && erroPreviaTrabalho.id === apagandoTrabalho.id
      ? erroPreviaTrabalho.erro
      : undefined;

  // Sem conversas, a lista ainda pode ter os trabalhos dos módulos.
  const carga =
    lista.fase === "pronta" && trabalhos.length > 0
      ? undefined
      : estadoDaCarga(lista, <p className="px-2.5 pt-2 text-muted-foreground text-sm">Nada por aqui ainda.</p>);

  const vaziaAtiva =
    carga === undefined && !mostrandoArquivados && ativos.length === 0 ? (
      <p className="px-2.5 pt-2 text-muted-foreground text-sm">
        {arquivados.length > 0 ? "Nada em aberto." : "Nada por aqui ainda."}
      </p>
    ) : undefined;

  return (
    <nav
      ref={ligarNav}
      id={id}
      tabIndex={-1}
      aria-labelledby={idTitulo}
      className="flex h-full w-full flex-col border-border border-r bg-muted/40 outline-none"
    >
      {mostrandoArquivados ? (
        <>
          <h2 id={idTitulo} className="sr-only">
            Seus trabalhos
          </h2>
          <div className="flex items-center gap-1 border-border border-b px-2 py-2.5">
            <Button
              ref={voltarRef}
              variant="ghost"
              size="icon-sm"
              aria-label="Voltar para seus trabalhos"
              title="Voltar"
              onClick={() => {
                setVendoArquivados(false);
                setErroAcao(undefined);
                setLimiteAntes(ANTES_INICIAL);
              }}
            >
              <ArrowLeftIcon />
            </Button>
            <h3 className="font-semibold text-small">Arquivados</h3>
          </div>
        </>
      ) : (
        <>
          {/* A busca na lista à esquerda, como a do T3 Code; "Novo" pequeno, à direita, com sombra de botão. */}
          <div className="flex items-center gap-1.5 px-2.5 pt-3 pb-1">
            {ativos.length > 0 ? (
              <label className="flex h-7 min-w-0 flex-1 cursor-text items-center gap-1.5 rounded-md px-1.5 text-muted-foreground focus-within:bg-background focus-within:ring-1 focus-within:ring-ring hover:bg-accent/60">
                <SearchIcon aria-hidden className="size-3.5 shrink-0" />
                <input
                  type="search"
                  value={consulta}
                  onChange={(evento) => setConsulta(evento.target.value)}
                  onKeyDown={(evento) => {
                    // Esc limpa a busca; com ela vazia, segue adiante (fecha a lista por cima).
                    if (evento.key !== "Escape" || consulta === "") return;
                    evento.preventDefault();
                    setConsulta("");
                  }}
                  placeholder="Buscar na lista"
                  aria-label="Buscar na lista"
                  className="min-w-0 flex-1 bg-transparent text-foreground text-sm outline-none placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:hidden"
                />
                {consulta === "" ? null : (
                  <button
                    type="button"
                    aria-label="Limpar a busca"
                    title="Limpar a busca"
                    className="rounded-sm p-0.5 hover:text-foreground"
                    onClick={() => setConsulta("")}
                  >
                    <XIcon aria-hidden className="size-3.5" />
                  </button>
                )}
              </label>
            ) : (
              <span className="flex-1" />
            )}
            <Button
              variant="outline"
              size="xs"
              className="px-2.5 shadow-sm hover:shadow"
              title="Começar no Início: uma pergunta ou uma tarefa"
              onClick={() => {
                aoEscolher?.();
                void navegar({
                  to: "/",
                  replace: noInicio,
                  state: (anterior) => ({ ...anterior, ...estadoNovoPedido() }),
                });
              }}
            >
              <PlusIcon /> Novo
            </Button>
          </div>
          {/* Sem título à vista: "Novo" e a lista, agrupada por data, se explicam. O nome fica para o leitor de tela. */}
          <h2 id={idTitulo} className="sr-only">
            Seus trabalhos
          </h2>
        </>
      )}

      <div className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto px-2 pb-3">
        {erroAcao === undefined ? null : (
          <div className="px-1 pt-1">
            <AvisoErro erro={erroAcao} />
          </div>
        )}
        {carga ?? vaziaAtiva ?? (
          <>
            {buscando && grupos.length === 0 ? (
              <p role="status" className="px-2.5 pt-2 text-muted-foreground text-sm">
                Nada encontrado.
              </p>
            ) : null}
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
                        aoArquivar={(sim) => arquivarConversa(item.conversa, sim)}
                        aoApagar={() => setApagandoConversas([paraApagar(item.conversa)])}
                        aoEscolher={aoEscolher}
                      />
                    ) : (
                      <LinhaTrabalho
                        key={chaveDoItem(item)}
                        trabalho={item.trabalho}
                        filhas={item.filhas}
                        atividade={atividadesPorRota.get(item.trabalho.rota)}
                        bloqueadoArquivar={
                          rotasEmAndamento.has(item.trabalho.rota) ||
                          item.filhas.some(
                            (filha) => filha.estado === "respondendo" || bloqueiaArquivar(atividades.get(filha.id)),
                          )
                        }
                        atual={item.atual}
                        conversaDaTela={daTela}
                        filhasAVista={item.filhasAVista}
                        aoMostrarFilhas={(aberta) => escolher(item.trabalho.id, aberta)}
                        aoArquivarTrabalho={
                          item.trabalho.arquivar === undefined
                            ? undefined
                            : (sim) => arquivarTrabalho(item.trabalho, sim)
                        }
                        aoApagarTrabalho={
                          item.trabalho.prepararApagar === undefined
                            ? undefined
                            : () => {
                                trabalhoApagado.current = false;
                                setPreviaTrabalho(null);
                                setErroPreviaTrabalho(null);
                                setApagandoTrabalho(item.trabalho);
                              }
                        }
                        aoArquivarConversa={arquivarConversa}
                        aoApagarConversa={(conversa) => setApagandoConversas([paraApagar(conversa)])}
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
        <ApagarConversas
          conversas={apagandoConversas}
          aoFechar={() => setApagandoConversas(null)}
          aoApagadas={() => {
            if (mostrandoArquivados && arquivados.length <= 1) setVendoArquivados(false);
            recarregar();
          }}
        />
        <DialogoApagar
          aberto={apagandoTrabalho !== null}
          textos={dadoTrabalho?.textos ?? null}
          erroPrevia={erroTrabalho}
          aoConfirmar={async (pastaParaLixeira) => {
            if (dadoTrabalho === null) return null;
            return await dadoTrabalho.confirmar(pastaParaLixeira, () => {
              trabalhoApagado.current = true;
            });
          }}
          aoFechar={() => {
            const alvo = apagandoTrabalho;
            const dado = dadoTrabalho;
            const apagou = trabalhoApagado.current;
            trabalhoApagado.current = false;
            setApagandoTrabalho(null);
            setPreviaTrabalho(null);
            setErroPreviaTrabalho(null);
            if (!apagou || alvo === null) return;
            if (mostrandoArquivados && arquivados.length <= 1) setVendoArquivados(false);
            dado?.aoApagar?.();
            if (rotaAberta(roteador.state.location.href, alvo.rota)) {
              void navegar({ to: "/", replace: true });
            }
            recarregar();
          }}
        />
      </div>

      {!mostrandoArquivados && arquivados.length > 0 ? (
        <div className="border-border border-t px-2 py-2">
          <Button
            ref={rodapeRef}
            variant="ghost"
            size="sm"
            className="w-full justify-between text-muted-foreground"
            onClick={() => {
              setVendoArquivados(true);
              setConsulta("");
              setErroAcao(undefined);
              setLimiteAntes(ANTES_INICIAL);
            }}
          >
            <span className="flex items-center gap-2">
              <ArchiveIcon aria-hidden className="size-4" />
              Arquivados
            </span>
            <span className="tabular-nums text-micro">{arquivados.length}</span>
          </Button>
        </div>
      ) : null}
    </nav>
  );
}
