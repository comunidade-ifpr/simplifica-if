/**
 * O texto de uma norma ou de um PPC no leitor (M1.6): o Markdown da base vira HTML na hora, pelo
 * `react-markdown` (sem `rehype-raw` nem `innerHTML`: o PPC é entrada não confiável, e o HTML cru do
 * arquivo some), com o plugin `rehypeDispositivos`, que põe o `id` de cada dispositivo ou seção e, quando
 * `destacarAlvo` é verdadeiro (padrão, para normas), envolve o trecho citado em `<mark>`. Com `realce` (o
 * trecho de uma pendência, no PPC em revisão), a frase exata se pinta via `CSS.highlights` (`realce.ts`) —
 * dentro do `<mark>` ou, com `destacarAlvo={false}`, a partir do bloco do `alvo` — e o leitor rola até ela.
 *
 * Desempenho: o documento é dividido em blocos (`blocos.ts`). O bloco do trecho pedido se monta
 * primeiro, e o leitor rola até ele; os outros se montam um a um, no tempo ocioso do navegador, a
 * partir dos vizinhos. Enquanto não se montam, ocupam um espaço estimado; a ancoragem de rolagem do
 * navegador mantém o trecho no lugar quando o texto de cima aparece. Os blocos montados usam
 * `content-visibility: auto`, e o navegador só desenha o que está à vista; o do trecho, não (com o
 * tamanho estimado, a rolagem até ele erraria o lugar). Para buscar, todos se montam antes
 * (`montarTudo` da instância, `instancia.ts`).
 *
 * O índice da norma (`Sumario.tsx`) pede a rolagem até um item ou um artigo (o `irPara` da instância): o
 * bloco do destino se monta na hora, e o texto rola até o elemento. Os cabeçalhos do sumário ganham um
 * `id` (`sumario-<linha>`) e os de divisão, a classe `divisao`. O link `#…` do texto cujo alvo está num
 * bloco ainda não montado (o `irParaAncora` da instância) segue o mesmo caminho, pela linha da âncora, com
 * a rolagem suave; as notas de rodapé não precisam, porque a chamada e a nota ficam no mesmo bloco. Todo
 * `id` leva o prefixo da instância do leitor, para a mesma norma poder estar aberta na tela e no painel.
 *
 * Na norma, o começo do texto que repete o cabeçalho da página (o título e a ementa iguais aos de lá) não
 * aparece (`remarkSemRepetir`, `remarkLeitor.ts`); o resto do texto, as linhas e as âncoras ficam como estão.
 *
 * Selecionar texto mostra a barra da seleção (`BarraSelecao.tsx`): "Perguntar sobre este trecho" e "Copiar
 * citação", com o dispositivo do começo da seleção.
 */
import type { Ancora, DadosDocumento } from "@simplifica-if/contratos-app";
import { ImageOffIcon } from "lucide-react";
import { type ComponentProps, memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import ReactMarkdown, { type Components, type Options } from "react-markdown";
import remarkGfm from "remark-gfm";
import { AbrirLink, LinkMarkdown, transformarUrl } from "../components/Markdown.tsx";
import { BarraSelecao } from "./BarraSelecao.tsx";
import { type Bloco, blocoDaLinha, dividirEmBlocos, ordemDeMontagem } from "./blocos.ts";
import { pintar } from "./destaques.ts";
import { useInstanciaLeitor } from "./instancia.ts";
import { rolarSuaveAte } from "../lib/rolagemSuave.ts";
import { faixasDoRealce, NOME_REALCE, rolarAte, textosDe } from "./realce.ts";
import { type AnotacaoLinha, ancorasPorLinha, linhasDoTrecho, rehypeDispositivos } from "./rehypeDispositivos.ts";
import { type NoCabecalho, remarkMarcadores, remarkQuebras, remarkSemRepetir } from "./remarkLeitor.ts";
import { ancorasDoSumario, linhasDeDivisao } from "./sumario.ts";
import type { AoAbrirLink } from "../painel/abrirLink.ts";

/** Imagem do PPC: não se carrega (o endereço vem de entrada não confiável e não está na base). */
function ImagemOmitida({ alt }: ComponentProps<"img">) {
  return (
    <span className="inline-flex items-center gap-1 rounded bg-muted px-1.5 text-muted-foreground text-sm">
      <ImageOffIcon aria-hidden className="size-3.5" />
      {alt !== undefined && alt.trim() !== "" ? `Imagem: ${alt}` : "Imagem do documento original (não aparece aqui)"}
    </span>
  );
}

const COMPONENTES: Components = { a: LinkMarkdown, img: ImagemOmitida };
const PLUGINS_REMARK = [remarkGfm, remarkMarcadores, remarkQuebras];
/** Elementos de bloco equivalentes a `RECEBEM_ID` em `rehypeDispositivos.ts`, para sair de um `<span id>` interno. */
const BLOCO_ANCORA = "p, li, h1, h2, h3, h4, h5, h6, blockquote, tr, pre";

type Trecho = { readonly inicio: number; readonly fim: number };

export type { AnotacaoLinha };

const BlocoMarkdown = memo(
  function BlocoMarkdown({
    bloco,
    ancoras,
    anotacoes,
    destaque,
    ehAlvo,
    divisoes,
    prefixo,
    noCabecalho,
  }: {
    readonly bloco: Bloco;
    readonly ancoras: ReadonlyMap<number, ReadonlyArray<string>>;
    readonly anotacoes: ReadonlyMap<number, ReadonlyArray<AnotacaoLinha>> | undefined;
    readonly destaque: Trecho | null;
    /** Bloco que contém o alvo da navegação: fica `content-visibility: visible` para a rolagem acertar. */
    readonly ehAlvo: boolean;
    readonly divisoes: ReadonlySet<number>;
    readonly prefixo: string;
    /** No primeiro bloco da norma, o que o cabeçalho da página já mostra (`remarkSemRepetir`). */
    readonly noCabecalho: NoCabecalho | null;
  }) {
    const titulo = noCabecalho?.titulo;
    const ementa = noCabecalho?.ementa ?? null;
    const pluginsRemark = useMemo(
      (): Options["remarkPlugins"] =>
        titulo === undefined
          ? PLUGINS_REMARK
          : [
              ...PLUGINS_REMARK,
              [remarkSemRepetir, { noCabecalho: { titulo, ementa }, ancoras, deslocamento: bloco.linhaInicial - 1 }],
            ],
      [titulo, ementa, ancoras, bloco.linhaInicial],
    );
    const plugins = useMemo(
      (): Options["rehypePlugins"] => [
        [
          rehypeDispositivos,
          {
            ancoras,
            anotacoes,
            destaque,
            divisoes,
            prefixo,
            deslocamento: bloco.linhaInicial - 1,
            linhaFinal: bloco.linhaFinal,
          },
        ],
      ],
      [ancoras, anotacoes, destaque, divisoes, prefixo, bloco.linhaInicial, bloco.linhaFinal],
    );
    // As notas de rodapé do GFM também levam o prefixo nos `id` (o título delas, no `rehypeDispositivos`).
    const opcoesRehype = useMemo(
      () => ({
        clobberPrefix: `${prefixo}user-content-`,
        footnoteLabel: "Notas de rodapé",
        footnoteBackLabel: (indice: number) => `Voltar à chamada da nota ${indice + 1}`,
      }),
      [prefixo],
    );
    return (
      <div className={ehAlvo ? "bloco-documento bloco-alvo" : "bloco-documento"} data-linha={bloco.linhaInicial}>
        <ReactMarkdown
          remarkPlugins={pluginsRemark}
          rehypePlugins={plugins}
          remarkRehypeOptions={opcoesRehype}
          components={COMPONENTES}
          urlTransform={transformarUrl}
          skipHtml
        >
          {bloco.texto}
        </ReactMarkdown>
      </div>
    );
  },
  (antes, depois) =>
    antes.bloco === depois.bloco &&
    antes.ancoras === depois.ancoras &&
    antes.anotacoes === depois.anotacoes &&
    antes.divisoes === depois.divisoes &&
    antes.prefixo === depois.prefixo &&
    antes.noCabecalho?.titulo === depois.noCabecalho?.titulo &&
    antes.noCabecalho?.ementa === depois.noCabecalho?.ementa &&
    antes.ehAlvo === depois.ehAlvo &&
    antes.destaque?.inicio === depois.destaque?.inicio &&
    antes.destaque?.fim === depois.destaque?.fim,
);

/** Um bloco ainda não montado: o espaço estimado (uma linha de texto a cada 70 caracteres). */
function EspacoReservado({ bloco }: { readonly bloco: Bloco }) {
  return (
    <div
      aria-hidden
      className="espaco-reservado"
      data-linha={bloco.linhaInicial}
      style={{ height: `${Math.max(2, Math.ceil(bloco.texto.length / 70) * 1.6)}em` }}
    />
  );
}

const ocioso = (fazer: () => void): (() => void) => {
  if (typeof window.requestIdleCallback === "function") {
    const id = window.requestIdleCallback(fazer, { timeout: 200 });
    return () => window.cancelIdleCallback(id);
  }
  const id = window.setTimeout(fazer, 16);
  return () => window.clearTimeout(id);
};

export function Documento({
  documento,
  alvo,
  aoAbrirLink,
  rotulo,
  realce = null,
  noCabecalho = null,
  destacarAlvo = true,
  anotacoes,
  aoClicarAnotacao,
}: {
  /** Uma norma ou um PPC da base, ou o PPC revisado (`ifpr://revisao-ppc/…`): o texto, as âncoras e o link sem fragmento. */
  readonly documento: Pick<DadosDocumento, "markdown" | "ancoras"> & {
    readonly link: string;
    /** O sumário da norma; o PPC em revisão não tem. */
    readonly sumario?: DadosDocumento["sumario"];
  };
  /** O fragmento a destacar e a mostrar (`art28-xviii`); `null` abre no começo. */
  readonly alvo: string | null;
  readonly aoAbrirLink: AoAbrirLink;
  /** O nome acessível do texto ("Texto da norma"). */
  readonly rotulo: string;
  /** A frase a realçar dentro do trecho destacado (o trecho da pendência); `null` destaca só o bloco. */
  readonly realce?: string | null;
  /** O título e a ementa que o cabeçalho da página mostra: o começo do texto que os repete não aparece. */
  readonly noCabecalho?: NoCabecalho | null;
  /** Grifa o trecho do `alvo` com `<mark class="trecho-citado">` (padrão `true`, para normas; `false` no PPC em revisão, que usa anotações por ficha). */
  readonly destacarAlvo?: boolean;
  /** Anotações clicáveis no texto (ex.: todas as pendências da revisão marcadas no PPC). */
  readonly anotacoes?: ReadonlyArray<AnotacaoLinha>;
  /** Chamado ao clicar num marcador de anotação (ou num bloco com anotação única, sem seleção de texto). */
  readonly aoClicarAnotacao?: (id: string) => void;
}) {
  const instancia = useInstanciaLeitor();
  const blocos = useMemo(() => dividirEmBlocos(documento.markdown), [documento.markdown]);
  const todasAncoras = useMemo(
    () => [...documento.ancoras, ...ancorasDoSumario(documento.sumario ?? [])],
    [documento.ancoras, documento.sumario],
  );
  const ancoras = useMemo(() => ancorasPorLinha(todasAncoras), [todasAncoras]);
  const anotacoesPorLinha = useMemo(() => {
    if (anotacoes === undefined || anotacoes.length === 0) return undefined;
    const mapa = new Map<number, AnotacaoLinha[]>();
    for (const a of anotacoes) {
      const lista = mapa.get(a.linhaInicio);
      if (lista !== undefined) lista.push(a);
      else mapa.set(a.linhaInicio, [a]);
    }
    return mapa;
  }, [anotacoes]);
  const divisoes = useMemo(() => linhasDeDivisao(documento.sumario ?? []), [documento.sumario]);
  const trecho = useMemo(
    () => (alvo === null ? null : linhasDoTrecho(documento.ancoras as ReadonlyArray<Ancora>, alvo)),
    [documento.ancoras, alvo],
  );
  const primeiro = trecho === null ? 0 : blocoDaLinha(blocos, trecho.inicio);
  const ultimo = trecho === null ? 0 : blocoDaLinha(blocos, trecho.fim);

  // Os blocos montados: os do trecho já na primeira renderização, os outros aos poucos.
  const [montados, setMontados] = useState<ReadonlySet<number>>(() => new Set([primeiro]));
  const visiveis = useMemo(() => {
    const todos = new Set(montados);
    for (let i = primeiro; i <= ultimo; i += 1) todos.add(i);
    return todos;
  }, [montados, primeiro, ultimo]);

  useEffect(() => {
    const ordem = ordemDeMontagem(blocos.length, primeiro);
    let posicao = 0;
    let cancelar = () => {};
    const passo = () => {
      if (posicao >= ordem.length) return;
      const indice = ordem[posicao]!;
      posicao += 1;
      setMontados((atuais) => (atuais.has(indice) ? atuais : new Set(atuais).add(indice)));
      cancelar = ocioso(passo);
    };
    cancelar = ocioso(passo);
    return () => cancelar();
  }, [blocos, primeiro]);

  const conteiner = useRef<HTMLDivElement>(null);
  const caixa = useRef<HTMLDivElement>(null);

  // Para buscar (Ctrl/⌘+F), o documento inteiro.
  useEffect(() => {
    // Já tudo montado, o mesmo estado: a busca pede a cada tecla e não deve renderizar a lista de novo.
    const montarTudo = () =>
      flushSync(() =>
        setMontados((atuais) => (atuais.size === blocos.length ? atuais : new Set(blocos.map((_, i) => i)))),
      );
    return instancia.aoMontarTudo(montarTudo);
  }, [blocos, instancia]);

  // O bloco da linha, montado já (só de um tratador de evento), e o elemento de `id` nele.
  const montarAte = useCallback(
    (id: string, linha: number): HTMLElement | null => {
      const indice = blocoDaLinha(blocos, linha);
      flushSync(() => setMontados((atuais) => (atuais.has(indice) ? atuais : new Set(atuais).add(indice))));
      const elemento = conteiner.current?.querySelector(`[id="${CSS.escape(instancia.id(id))}"]`);
      return elemento instanceof HTMLElement ? elemento : null;
    },
    [blocos, instancia],
  );

  // O índice pede um item ou um artigo: o bloco dele se monta já, e o texto rola até o elemento. Os
  // blocos de cima ainda podem mudar de altura ao se desenhar; dois quadros depois, a rolagem se acerta.
  useEffect(() => {
    let quadro = 0;
    const pararDeOuvir = instancia.aoIrPara(({ id, linha }) => {
      const elemento = montarAte(id, linha);
      if (elemento === null) return;
      cancelAnimationFrame(quadro);
      let acertos = 2;
      const rolar = () => {
        elemento.scrollIntoView({ block: "start" });
        quadro = acertos > 0 ? requestAnimationFrame(rolar) : 0;
        acertos -= 1;
      };
      rolar();
    });
    return () => {
      pararDeOuvir();
      cancelAnimationFrame(quadro);
    };
  }, [montarAte, instancia]);

  // O link `#…` deste texto cujo alvo ainda não se montou: o bloco da âncora se monta já, e a rolagem
  // suave vai até ela. A âncora que não está no documento não faz nada.
  useEffect(
    () =>
      instancia.aoIrParaAncora((origem, id) => {
        if (conteiner.current?.contains(origem) !== true) return;
        const ancora = todasAncoras.find((a) => a.id === id);
        const elemento = ancora === undefined ? null : montarAte(id, ancora.linha_inicio);
        if (elemento !== null) rolarSuaveAte(elemento);
      }),
    [todasAncoras, montarAte, instancia],
  );

  // Rola até o trecho pedido, uma vez por alvo.
  const rolado = useRef<string | null>(null);
  useLayoutEffect(() => {
    const chave = `${documento.link}#${alvo ?? ""}`;
    if (alvo === null || rolado.current === chave) return;
    const elemento = conteiner.current?.querySelector(`[id="${CSS.escape(instancia.id(alvo))}"]`);
    if (elemento instanceof HTMLElement) {
      rolado.current = chave;
      elemento.scrollIntoView({ block: "start" });
    }
  });

  // A frase exata dentro do destaque (ou a partir do bloco alvo, quando `destacarAlvo` é falso), depois da rolagem.
  useLayoutEffect(() => {
    const raiz = conteiner.current;
    if (realce === null || trecho === null || raiz === null || !("highlights" in CSS)) return;
    let blocoAlvo: Element | null = null;
    let elementos: Element[];
    if (destacarAlvo) {
      elementos = [...raiz.querySelectorAll("mark.trecho-citado")];
    } else if (alvo !== null) {
      const el = raiz.querySelector(`[id="${CSS.escape(instancia.id(alvo))}"]`);
      blocoAlvo =
        el !== null && el.tagName === "SPAN" && el.childNodes.length === 0
          ? (el.closest(BLOCO_ANCORA) ?? el.parentElement)
          : el;
      elementos = blocoAlvo === null ? [] : [blocoAlvo];
    } else {
      elementos = [];
    }
    let faixas = faixasDoRealce(textosDe(elementos), realce);
    if (faixas.length === 0 && !destacarAlvo && blocoAlvo !== null) {
      const alvoFixo = blocoAlvo;
      const blocosAlvo = [...raiz.querySelectorAll(".bloco-alvo")];
      const desdeAlvo = textosDe(blocosAlvo).filter(
        (no) => (alvoFixo.compareDocumentPosition(no) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0,
      );
      faixas = faixasDoRealce(desdeAlvo, realce);
    }
    if (faixas.length === 0) return;
    const apagar = pintar(NOME_REALCE, faixas);
    if (destacarAlvo) raiz.classList.add("com-realce");
    rolarAte(faixas[0]!);
    return () => {
      apagar();
      if (destacarAlvo) raiz.classList.remove("com-realce");
    };
  }, [realce, trecho, destacarAlvo, alvo, instancia]);

  return (
    <AbrirLink value={aoAbrirLink}>
      <div ref={caixa} className="relative">
        <BarraSelecao conteiner={conteiner} caixa={caixa} documento={documento.link} prefixo={instancia.prefixo} />
        <div
          ref={conteiner}
          role="document"
          aria-label={rotulo}
          className="markdown documento-leitor"
          data-conteudo
          onClick={
            aoClicarAnotacao === undefined
              ? undefined
              : (evento) => {
                  const alvoEl = evento.target instanceof HTMLElement ? evento.target : null;
                  if (alvoEl === null) return;
                  const botao = alvoEl.closest<HTMLElement>("[data-anotacao-id]");
                  if (botao !== null) {
                    const id = botao.dataset.anotacaoId;
                    if (id !== undefined) {
                      evento.preventDefault();
                      aoClicarAnotacao(id);
                    }
                    return;
                  }
                  if (alvoEl.closest("a, button") !== null) return;
                  const selecao = window.getSelection();
                  if (selecao !== null && !selecao.isCollapsed) return;
                  const blocoUnico = alvoEl.closest<HTMLElement>("[data-anotacao-unica]");
                  const idUnico = blocoUnico?.dataset.anotacaoUnica;
                  if (idUnico !== undefined) {
                    aoClicarAnotacao(idUnico);
                    return;
                  }
                  const blocoMultiplo = alvoEl.closest<HTMLElement>("[data-anotacoes]");
                  if (blocoMultiplo !== null) {
                    const ids = (blocoMultiplo.dataset.anotacoes ?? "").split("\n").filter(Boolean);
                    if (ids.length === 0) return;
                    const ativa = blocoMultiplo.dataset.anotacaoAtiva ?? "";
                    const idx = ids.indexOf(ativa);
                    const proximo = idx === -1 ? ids[0]! : ids[(idx + 1) % ids.length]!;
                    aoClicarAnotacao(proximo);
                  }
                }
          }
        >
          {blocos.map((bloco, i) =>
            visiveis.has(i) ? (
              <BlocoMarkdown
                key={bloco.linhaInicial}
                bloco={bloco}
                ancoras={ancoras}
                anotacoes={anotacoesPorLinha}
                divisoes={divisoes}
                prefixo={instancia.prefixo}
                noCabecalho={i === 0 ? noCabecalho : null}
                ehAlvo={trecho !== null && i >= primeiro && i <= ultimo}
                destaque={destacarAlvo && trecho !== null && i >= primeiro && i <= ultimo ? trecho : null}
              />
            ) : (
              <EspacoReservado key={bloco.linhaInicial} bloco={bloco} />
            ),
          )}
        </div>
      </div>
    </AbrirLink>
  );
}
