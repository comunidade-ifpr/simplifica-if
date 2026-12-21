/**
 * Visualização da extração determinística de um PPC no painel de leitura (`LeitorRevisao.tsx`):
 * dados gerais (quadro de identificação + fatos do `kb` com alternativas + curso identificado),
 * matriz curricular (tabela HTML + metadados do `.docx` e conferência aritmética), representação
 * gráfica (imagem real ou diagnóstico vetorial), ementário expansível, normas citadas (com vigência)
 * e mapa de seções classificadas contra o modelo da PROENS.
 *
 * Também exporta os fragmentos reservados (`#extracao-*` e `#linha-<N>`) e o resumo curto usado
 * pelos atalhos contextuais nos temas de `Leitura.tsx`.
 */
import {
  DATA_URL_IMAGEM_BITMAP_REGEX,
  type ComponenteEmentarioExtraido,
  type ExtracaoPpc,
  type NormaCitadaExtraida,
  type ResultadoRevisaoPpc,
} from "@simplifica-if/contratos-app/modulos/revisao-ppc";
import {
  AlertTriangleIcon,
  ArrowUpRightIcon,
  CheckIcon,
  ChevronRightIcon,
  ImageIcon,
  InfoIcon,
  MinusIcon,
} from "lucide-react";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { Alert, AlertDescription, AlertTitle } from "../../components/ui/alert.tsx";
import { Badge } from "../../components/ui/badge.tsx";
import { Segmented } from "../../components/ui/segmented.tsx";
import { plural } from "../../lib/texto.ts";
import { cn } from "~/lib/utils";
import { type AoAbrirLink, type OndeAbrir, ondeDoClique } from "../../painel/abrirLink.ts";
import { descreverCurso } from "./lista.ts";

export type SecaoExtracao = "dados-gerais" | "matriz" | "representacao-grafica" | "ementario" | "normas" | "secoes";

const PREFIXO_EXTRACAO = "extracao";
const RE_LINHA = /^linha-(\d+)$/;

/** Fragmento de link `ifpr://revisao-ppc/<lista>/<versao>#…` para abrir a aba de dados extraídos. */
export const fragmentoExtracao = (secao?: SecaoExtracao): string =>
  secao === undefined ? PREFIXO_EXTRACAO : `${PREFIXO_EXTRACAO}-${secao}`;

/** Verdadeiro quando o fragmento aponta para a visão de dados extraídos. */
export const ehFragmentoExtracao = (fragmento: string | null): boolean =>
  fragmento === PREFIXO_EXTRACAO || (fragmento !== null && fragmento.startsWith(`${PREFIXO_EXTRACAO}-`));

/** Qual seção da visão extraída o fragmento pede, ou `null`. */
export function secaoDoFragmentoExtracao(fragmento: string | null): SecaoExtracao | null {
  if (fragmento === `${PREFIXO_EXTRACAO}-dados-gerais`) return "dados-gerais";
  if (fragmento === `${PREFIXO_EXTRACAO}-matriz`) return "matriz";
  if (fragmento === `${PREFIXO_EXTRACAO}-representacao-grafica`) return "representacao-grafica";
  if (fragmento === `${PREFIXO_EXTRACAO}-ementario`) return "ementario";
  if (fragmento === `${PREFIXO_EXTRACAO}-normas`) return "normas";
  if (fragmento === `${PREFIXO_EXTRACAO}-secoes`) return "secoes";
  return null;
}

/** Fragmento para saltar a uma linha específica do Markdown no leitor (`#linha-42`). */
export const fragmentoLinha = (linha: number): string => `linha-${Math.max(1, Math.trunc(linha))}`;

/** Extrai o número da linha de `#linha-42`, ou `null`. */
export function linhaDoFragmento(fragmento: string | null): number | null {
  if (fragmento === null) return null;
  const m = RE_LINHA.exec(fragmento);
  if (m === null) return null;
  const n = Number(m[1]);
  return Number.isInteger(n) && n >= 1 ? n : null;
}

const ROTULO_FATO: Readonly<Record<string, string>> = {
  carga_horaria_total_h: "Carga horária total",
  estagio_obrigatorio: "Estágio obrigatório",
  estagio_carga_h: "Carga horária do estágio",
};

const ROTULO_UNIDADE: Readonly<Record<string, string>> = {
  "hora-relogio": "hora-relógio",
  "hora-aula": "hora-aula",
  "hora-aula-50min": "hora-aula (50 min)",
  "hora-aula-45min": "hora-aula (45 min)",
  horas: "h",
};

const ROTULO_CAMPO_MATRIZ: Readonly<Record<string, string>> = {
  ch_total_hora_aula: "CH total (hora-aula)",
  ch_total_hora_relogio: "CH total (hora-relógio)",
  ch_total: "CH total",
  ch_teorica: "CH teórica",
  ch_pratica: "CH prática",
  ch_ftp: "Núcleo FTP",
  ch_fgb: "Núcleo FGB",
  ch_np: "Núcleo Politécnico (NP)",
  aulas_semanais: "Aulas semanais",
};

const ROTULO_FORMATO_MATRIZ: Readonly<Record<string, string>> = {
  nucleos_ftp_fgb_np: "Núcleos FTP / FGB / NP",
  legacy: "Hora-aula e hora-relógio",
  periodos: "Por períodos / semestres",
};

const ROTULO_METODO_FIGURA: Readonly<
  Record<
    NonNullable<ExtracaoPpc["representacaoGrafica"]>["metodo"],
    { readonly rotulo: string; readonly variante: "success" | "warning" | "secondary" }
  >
> = {
  bitmap: { rotulo: "Imagem extraída", variante: "success" },
  vetorial_nao_renderizada: { rotulo: "Desenho vetorial (formas do Word)", variante: "warning" },
  vetorial_arquivo_cru: { rotulo: "Arquivo vetorial (EMF/WMF)", variante: "warning" },
  figura_nao_localizada: { rotulo: "Figura não localizada", variante: "warning" },
  falha_imagem_ausente: { rotulo: "Imagem ausente no arquivo", variante: "warning" },
};

const ROTULO_ORIGEM_SECAO: Readonly<Record<string, string>> = {
  titulo: "título",
  numeracao: "numeração",
  contexto: "contexto",
  pretextual: "pré-textual",
};

const ROTULO_REGRA_NAO_RESOLVIDA: Readonly<Record<string, string>> = {
  "orgao-ausente": "órgão não informado",
  "orgao-ambiguo": "órgão ambíguo",
  "orgao-conflitante": "órgão em conflito com o registro",
  "data-divergente": "data diverge da base",
  "homonimo-ambiguo": "mais de uma norma com o mesmo número/ano",
  "sem-ano": "ano não informado",
  "ato-nao-federal": "ato estadual ou municipal",
  "ato-local": "ato local de câmpus",
  "nao-reconhecida": "formato não reconhecido",
};

const ROTULO_REGRA_INCERTA: Readonly<Record<string, string>> = {
  "dcnept-2021-orgao-trocado": "órgão citado diferente do ato original",
  "dcnept-2021-orgao-incompleto": "órgão incompleto completado pelo contexto",
  "dcnept-2021-tipo-trocado": "tipo do ato citado diferente do original",
  "orgao-ausente-registro": "órgão ausente, inferido pelo registro",
  "orgao-incompleto-registro": "órgão incompleto, inferido pelo registro",
  "orgao-no-documento": "órgão completado por outra citação do documento",
  "ano-no-documento": "ano completado por outra citação do documento",
  "ano-divergente-registro": "ano citado diverge do registro",
  "assunto-homonimo": "escolhida entre homônimos pelo assunto",
  "orgao-contexto-ifpr": "órgão inferido pelo contexto do IFPR",
};

const DATA_URL_IMAGEM_SEGURA = DATA_URL_IMAGEM_BITMAP_REGEX;

function formatarValorFato(valor: string, unidade: string | null): string {
  if (valor === "sim") return "Sim";
  if (valor === "nao") return "Não";
  if (unidade === null) return valor;
  const rotulo = ROTULO_UNIDADE[unidade] ?? unidade;
  return rotulo === "h" ? `${valor} h` : `${valor} (${rotulo})`;
}

function formatarTamanhoBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} MB`;
}

/** Um componente do ementário tem algum alerta de extração ou conteúdo faltante para conferir. */
export function componenteTemAlerta(c: ComponenteEmentarioExtraido, bibliografiaAgrupada: boolean): boolean {
  return !c.separado || c.foraDoTeto || c.ementa.length === 0 || (!bibliografiaAgrupada && c.basicas.length === 0);
}

/** Uma norma citada merece atenção (revogada, fora das referências ou resolução incerta). */
export function normaTemAlerta(n: NormaCitadaExtraida): boolean {
  return n.situacao === "revogada" || !n.nasReferencias || !n.segura;
}

/** Contagens agregadas de saúde do ementário extraído. */
export function resumoEmentario(ementario: ExtracaoPpc["ementario"]) {
  const agrupada = ementario.bibliografiaAgrupada !== null;
  let semEmenta = 0;
  let semBasica = 0;
  let naoSeparados = 0;
  let foraDoTeto = 0;
  let comAlerta = 0;
  for (const c of ementario.componentes) {
    if (c.ementa.length === 0) semEmenta += 1;
    if (!agrupada && c.basicas.length === 0) semBasica += 1;
    if (!c.separado) naoSeparados += 1;
    if (c.foraDoTeto) foraDoTeto += 1;
    if (componenteTemAlerta(c, agrupada)) comAlerta += 1;
  }
  const faltando = Math.max(0, ementario.esperados - ementario.componentes.length);
  const alertasTotais = comAlerta + (ementario.abaixoDaCoberturaMinima ? 1 : 0) + (faltando > 0 ? 1 : 0);
  return { semEmenta, semBasica, naoSeparados, foraDoTeto, comAlerta, faltando, alertasTotais };
}

/** Contagens agregadas das normas citadas extraídas. */
export function resumoNormas(normas: ExtracaoPpc["normas"]) {
  let revogadas = 0;
  let naoVigentes = 0;
  let foraReferencias = 0;
  let incertas = 0;
  let comAlerta = 0;
  for (const n of normas.normas) {
    if (n.situacao === "revogada") revogadas += 1;
    if (n.situacao === "ainda-nao-vigente") naoVigentes += 1;
    if (!n.nasReferencias) foraReferencias += 1;
    if (!n.segura) incertas += 1;
    if (normaTemAlerta(n)) comAlerta += 1;
  }
  return {
    total: normas.normas.length,
    revogadas,
    naoVigentes,
    foraReferencias,
    incertas,
    comAlerta,
    naoResolvidas: normas.naoResolvidas.length,
  };
}

/** Verdadeiro quando a extração inteira tem algum alerta de leitura/consistência para sinalizar na aba. */
export function extracaoTemAlertas(extracao: ExtracaoPpc): boolean {
  const rNormas = resumoNormas(extracao.normas);
  const ausentesModelo = extracao.secoes.esperadas.some((s) => !s.encontrada);
  const temCarga = extracao.quadro.fatos.some((f) => f.fato === "carga_horaria_total_h");
  const temAlternativas = extracao.quadro.fatos.some((f) => f.alternativas.length > 0);
  const alertaGrafica = extracao.representacaoGrafica !== null && extracao.representacaoGrafica.metodo !== "bitmap";
  return (
    extracao.quadro.cortadoParaIa ||
    !temCarga ||
    temAlternativas ||
    extracao.matriz.cortadaParaIa ||
    extracao.matriz.linhas.length === 0 ||
    (extracao.matriz.estruturada?.divergencias.length ?? 0) > 0 ||
    alertaGrafica ||
    extracao.ementario.componentes.length === 0 ||
    resumoEmentario(extracao.ementario).alertasTotais > 0 ||
    rNormas.revogadas > 0 ||
    rNormas.naoResolvidas > 0 ||
    ausentesModelo
  );
}

export interface ResumoAtalhoTema {
  readonly secao: SecaoExtracao;
  readonly texto: string;
  readonly temAlerta: boolean;
}

/**
 * Resumo curto da extração determinística para os temas correspondentes em `Leitura.tsx`
 * (Identificação e oferta, Organização curricular e matriz, Ementário e bibliografias, Base legal e referências).
 */
export function resumoExtracaoParaTema(extracao: ExtracaoPpc, tituloTema: string): ResumoAtalhoTema | null {
  if (tituloTema === "Identificação e oferta") {
    const { secoes, fatos, cortadoParaIa } = extracao.quadro;
    const vazias = secoes.filter((s) => s.valor === "").length;
    const temCarga = fatos.some((f) => f.fato === "carga_horaria_total_h");
    const alternativas = fatos.reduce((n, f) => n + f.alternativas.length, 0);
    const partes = [
      secoes.length > 0
        ? plural(secoes.length, "seção de dados gerais extraída", "seções de dados gerais extraídas")
        : "nenhuma seção de dados gerais reconhecida",
    ];
    if (fatos.length > 0) partes.push(plural(fatos.length, "fato extraído", "fatos extraídos"));
    if (!temCarga) partes.push("carga horária total não encontrada");
    else if (alternativas > 0)
      partes.push(plural(alternativas, "valor alternativo no texto", "valores alternativos no texto"));
    else if (vazias > 0) partes.push(plural(vazias, "seção vazia", "seções vazias"));
    else if (cortadoParaIa) partes.push("parte cortada para a IA");
    return {
      secao: "dados-gerais",
      texto: `O app extraiu ${partes.join(" · ")}.`,
      temAlerta: secoes.length === 0 || !temCarga || vazias > 0 || cortadoParaIa || alternativas > 0,
    };
  }
  if (tituloTema === "Organização curricular e matriz") {
    const { linhas, componentes, cortadaParaIa, estruturada } = extracao.matriz;
    if (linhas.length === 0) {
      return {
        secao: "matriz",
        texto: "O app não reconheceu uma tabela de matriz curricular neste arquivo.",
        temAlerta: true,
      };
    }
    const divergencias = estruturada?.divergencias.length ?? 0;
    const partes = [
      componentes.length > 0
        ? plural(componentes.length, "componente na matriz", "componentes na matriz")
        : plural(linhas.length, "linha na tabela da matriz", "linhas na tabela da matriz"),
    ];
    if (extracao.ementario.componentes.length > 0) {
      partes.push(`${extracao.ementario.componentes.length} no ementário`);
    }
    if (divergencias > 0) partes.push(plural(divergencias, "divergência de soma", "divergências de soma"));
    else if (cortadaParaIa) partes.push("encurtada para a IA");
    return {
      secao: "matriz",
      texto: `O app extraiu ${partes.join(" · ")}.`,
      temAlerta: cortadaParaIa || divergencias > 0,
    };
  }
  if (tituloTema === "Ementário e bibliografias") {
    const { componentes, esperados, bibliografiaAgrupada } = extracao.ementario;
    if (componentes.length === 0) {
      return {
        secao: "ementario",
        texto: "O app não reconheceu componentes no ementário deste arquivo.",
        temAlerta: true,
      };
    }
    const r = resumoEmentario(extracao.ementario);
    const partes = [
      esperados > componentes.length
        ? `${componentes.length} de ~${esperados} componentes reconhecidos no ementário`
        : plural(componentes.length, "componente reconhecido no ementário", "componentes reconhecidos no ementário"),
    ];
    if (r.comAlerta > 0) partes.push(plural(r.comAlerta, "com alerta de leitura", "com alertas de leitura"));
    if (bibliografiaAgrupada !== null) partes.push("bibliografia agrupada fora dos componentes");
    return {
      secao: "ementario",
      texto: `O app extraiu ${partes.join(" · ")}.`,
      temAlerta: r.alertasTotais > 0,
    };
  }
  if (tituloTema === "Base legal e referências") {
    const r = resumoNormas(extracao.normas);
    if (r.total === 0 && r.naoResolvidas === 0) return null;
    const partes = [plural(r.total, "norma citada reconhecida", "normas citadas reconhecidas")];
    if (r.revogadas > 0) partes.push(plural(r.revogadas, "revogada", "revogadas"));
    if (r.naoResolvidas > 0) partes.push(plural(r.naoResolvidas, "citação incompleta", "citações incompletas"));
    return {
      secao: "normas",
      texto: `O app extraiu ${partes.join(" · ")}.`,
      temAlerta: r.revogadas > 0 || r.naoResolvidas > 0,
    };
  }
  return null;
}

/** Linha de matriz que representa total ou subtotal (para destaque visual na tabela). */
const ehLinhaTotal = (linha: ReadonlyArray<string>): boolean =>
  linha.slice(0, 2).some((c) => /\b(total|subtotal)\b/i.test(c));

/** Gera chaves únicas derivadas do conteúdo para listas sem ID próprio (células, parágrafos, referências). */
function chavesDoConteudo<T>(
  itens: ReadonlyArray<T>,
  texto: (item: T) => string,
): Array<{ readonly chave: string; readonly item: T }> {
  const vistos = new Map<string, number>();
  return itens.map((item) => {
    const base = texto(item);
    const n = (vistos.get(base) ?? 0) + 1;
    vistos.set(base, n);
    return { chave: n === 1 ? base : `${base}#${n}`, item };
  });
}

function BotaoLinha({
  linha,
  rotulo,
  aoVerNoTexto,
}: {
  readonly linha: number;
  readonly rotulo?: string;
  readonly aoVerNoTexto: (linha: number, onde: OndeAbrir) => void;
}) {
  return (
    <button
      type="button"
      onClick={(evento) => aoVerNoTexto(linha, ondeDoClique(evento))}
      className="inline-flex shrink-0 cursor-pointer items-center gap-0.5 rounded px-1.5 py-0.5 text-micro text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
      title={`Abrir a linha ${linha} no texto do PPC`}
    >
      <span>{rotulo ?? `Linha ${linha}`}</span>
      <ArrowUpRightIcon aria-hidden className="size-3" />
    </button>
  );
}

type FiltroSimples = "todos" | "alertas";
type FiltroSecoes = "todas" | "outros";

export function VisaoExtracaoPpc({
  extracao,
  curso,
  secaoFocada,
  aoVerNoTexto,
  aoAbrirLink,
}: {
  readonly extracao: ExtracaoPpc;
  readonly curso: ResultadoRevisaoPpc["curso"] | undefined;
  readonly secaoFocada: SecaoExtracao | null;
  readonly aoVerNoTexto: (linha: number, onde: OndeAbrir) => void;
  readonly aoAbrirLink: AoAbrirLink;
}) {
  const [filtroEmentario, setFiltroEmentario] = useState<FiltroSimples>("todos");
  const [filtroNormas, setFiltroNormas] = useState<FiltroSimples>("todos");
  const [filtroSecoes, setFiltroSecoes] = useState<FiltroSecoes>("todas");
  const [abertos, setAbertos] = useState<ReadonlySet<number>>(() => new Set());

  const refDados = useRef<HTMLElement>(null);
  const refMatriz = useRef<HTMLElement>(null);
  const refGrafica = useRef<HTMLElement>(null);
  const refEmentario = useRef<HTMLElement>(null);
  const refNormas = useRef<HTMLElement>(null);
  const refSecoes = useRef<HTMLElement>(null);

  useEffect(() => {
    const mapa: Record<SecaoExtracao, React.RefObject<HTMLElement | null>> = {
      "dados-gerais": refDados,
      matriz: refMatriz,
      "representacao-grafica": refGrafica,
      ementario: refEmentario,
      normas: refNormas,
      secoes: refSecoes,
    };
    if (secaoFocada !== null) {
      mapa[secaoFocada].current?.scrollIntoView({ block: "start", behavior: "smooth" });
    }
  }, [secaoFocada]);

  const { quadro, matriz, representacaoGrafica, ementario, normas, secoes } = extracao;
  const statsEmentario = useMemo(() => resumoEmentario(ementario), [ementario]);
  const statsNormas = useMemo(() => resumoNormas(normas), [normas]);
  const agrupada = ementario.bibliografiaAgrupada !== null;
  const secoesOutros = useMemo(
    () => secoes.classificadas.filter((s) => s.tipo === "outros").length,
    [secoes.classificadas],
  );
  const secoesEsperadasEncontradas = useMemo(
    () => secoes.esperadas.filter((s) => s.encontrada).length,
    [secoes.esperadas],
  );

  // Deriva o filtro efetivo: quando as contagens de alerta vão a zero (ex.: nova versão do PPC),
  // volta automaticamente a "todos" mesmo sem o controle segmentado estar visível.
  const filtroEmentarioAtivo: FiltroSimples = statsEmentario.comAlerta > 0 ? filtroEmentario : "todos";
  const filtroNormasAtivo: FiltroSimples = statsNormas.comAlerta > 0 ? filtroNormas : "todos";
  const filtroSecoesAtivo: FiltroSecoes = secoesOutros > 0 ? filtroSecoes : "todas";

  const componentesFiltrados = useMemo(
    () =>
      ementario.componentes
        .map((c, indice) => ({ c, indice }))
        .filter(({ c }) => filtroEmentarioAtivo === "todos" || componenteTemAlerta(c, agrupada)),
    [ementario.componentes, filtroEmentarioAtivo, agrupada],
  );

  const normasFiltradas = useMemo(
    () => normas.normas.filter((n) => filtroNormasAtivo === "todos" || normaTemAlerta(n)),
    [normas.normas, filtroNormasAtivo],
  );

  const secoesFiltradas = useMemo(
    () => secoes.classificadas.filter((s) => filtroSecoesAtivo === "todas" || s.tipo === "outros"),
    [secoes.classificadas, filtroSecoesAtivo],
  );

  const alternarComponente = (indice: number) =>
    setAbertos((atuais) => {
      const proximo = new Set(atuais);
      if (proximo.has(indice)) proximo.delete(indice);
      else proximo.add(indice);
      return proximo;
    });

  const rolarPara = (ref: React.RefObject<HTMLElement | null>) => {
    ref.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  };

  const temCargaHoraria = quadro.fatos.some((f) => f.fato === "carga_horaria_total_h");
  const descricaoCurso = curso === undefined ? null : descreverCurso(curso);
  const matrizEstruturada = matriz.estruturada;

  return (
    <div className="space-y-8" data-visao-extracao="">
      {/* Navegação rápida entre as partes extraídas */}
      <nav aria-label="Partes extraídas do PPC" className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => rolarPara(refDados)}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-border bg-card px-2.5 py-1 text-micro text-foreground transition-colors hover:bg-muted"
        >
          <span>Dados gerais</span>
          <span className="text-muted-foreground tabular-nums">{quadro.secoes.length}</span>
        </button>
        <button
          type="button"
          onClick={() => rolarPara(refMatriz)}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-border bg-card px-2.5 py-1 text-micro text-foreground transition-colors hover:bg-muted"
        >
          <span>Matriz curricular</span>
          <span className="text-muted-foreground tabular-nums">{matriz.componentes.length}</span>
          {matriz.cortadaParaIa || matriz.linhas.length === 0 || (matrizEstruturada?.divergencias.length ?? 0) > 0 ? (
            <span aria-hidden className="block size-1.5 rounded-full bg-grav-conferir" />
          ) : null}
        </button>
        <button
          type="button"
          onClick={() => rolarPara(refGrafica)}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-border bg-card px-2.5 py-1 text-micro text-foreground transition-colors hover:bg-muted"
        >
          <span>Representação gráfica</span>
          {representacaoGrafica !== null && representacaoGrafica.metodo !== "bitmap" ? (
            <span aria-hidden className="block size-1.5 rounded-full bg-grav-conferir" />
          ) : null}
        </button>
        <button
          type="button"
          onClick={() => rolarPara(refEmentario)}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-border bg-card px-2.5 py-1 text-micro text-foreground transition-colors hover:bg-muted"
        >
          <span>Ementário</span>
          <span className="text-muted-foreground tabular-nums">{ementario.componentes.length}</span>
          {statsEmentario.alertasTotais > 0 || ementario.componentes.length === 0 ? (
            <span aria-hidden className="block size-1.5 rounded-full bg-grav-conferir" />
          ) : null}
        </button>
        <button
          type="button"
          onClick={() => rolarPara(refNormas)}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-border bg-card px-2.5 py-1 text-micro text-foreground transition-colors hover:bg-muted"
        >
          <span>Normas citadas</span>
          <span className="text-muted-foreground tabular-nums">{statsNormas.total}</span>
          {statsNormas.revogadas > 0 || statsNormas.naoResolvidas > 0 ? (
            <span aria-hidden className="block size-1.5 rounded-full bg-grav-corrigir" />
          ) : null}
        </button>
        <button
          type="button"
          onClick={() => rolarPara(refSecoes)}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-border bg-card px-2.5 py-1 text-micro text-foreground transition-colors hover:bg-muted"
        >
          <span>Seções</span>
          <span className="text-muted-foreground tabular-nums">
            {secoesEsperadasEncontradas}/{secoes.esperadas.length}
          </span>
          {secoesEsperadasEncontradas < secoes.esperadas.length ? (
            <span aria-hidden className="block size-1.5 rounded-full bg-grav-conferir" />
          ) : null}
        </button>
      </nav>

      {/* 1. Dados gerais */}
      <section ref={refDados} id="extracao-dados-gerais" aria-labelledby="titulo-extracao-dados" className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 id="titulo-extracao-dados" className="font-semibold text-foreground text-small">
            Dados gerais e fatos identificados
          </h3>
          {quadro.cortadoParaIa ? (
            <Badge variant="warning" size="sm">
              Quadro encurtado para a IA
            </Badge>
          ) : null}
        </div>

        {/* Curso e fatos do kb (com valores alternativos) */}
        <div className="rounded-lg border border-border bg-card">
          <dl className="divide-y divide-border text-small">
            {curso !== undefined ? (
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-3 py-2">
                <dt className="font-medium text-muted-foreground">Curso identificado</dt>
                <dd className="flex flex-wrap items-center gap-2 text-foreground">
                  <span>{descricaoCurso ?? "Não identificado no CNCT"}</span>
                  <Badge variant={curso.cnct === null ? "warning" : "secondary"} size="sm">
                    {curso.origem === "pessoa" ? "escolhido por você" : "do documento"}
                  </Badge>
                </dd>
              </div>
            ) : null}
            {quadro.fatos.map((f) => (
              <div key={`${f.fato}-${f.linha}`} className="space-y-1 px-3 py-2">
                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                  <dt className="font-medium text-muted-foreground">{ROTULO_FATO[f.fato] ?? f.fato}</dt>
                  <dd className="flex flex-wrap items-center gap-2 text-foreground">
                    <span className="font-medium tabular-nums">{formatarValorFato(f.valor, f.unidade)}</span>
                    <BotaoLinha linha={f.linha} aoVerNoTexto={aoVerNoTexto} />
                  </dd>
                </div>
                {f.alternativas.length > 0 ? (
                  <div className="flex flex-wrap items-center gap-1.5 text-micro text-warning-foreground">
                    <AlertTriangleIcon aria-hidden className="size-3 shrink-0" />
                    <span>Outros valores encontrados no texto:</span>
                    {f.alternativas.map((alt) => (
                      <BotaoLinha
                        key={`${alt.valor}-${alt.linha}`}
                        linha={alt.linha}
                        rotulo={`${alt.valor} (linha ${alt.linha})`}
                        aoVerNoTexto={aoVerNoTexto}
                      />
                    ))}
                  </div>
                ) : null}
              </div>
            ))}
            {!temCargaHoraria ? (
              <div className="flex items-center gap-2 bg-warning/8 px-3 py-2 text-micro text-warning-foreground">
                <AlertTriangleIcon aria-hidden className="size-3.5 shrink-0" />
                <span>A carga horária total não foi localizada pelo extrator automático.</span>
              </div>
            ) : null}
          </dl>
        </div>

        {/* Seções do quadro de identificação */}
        {quadro.secoes.length > 0 ? (
          <div className="rounded-lg border border-border bg-background">
            <dl className="divide-y divide-border text-small">
              {quadro.secoes.map((s) => (
                <div key={`${s.linhaInicio}-${s.titulo}`} className="space-y-1 px-3 py-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <dt className="flex flex-wrap items-center gap-1.5 font-medium text-foreground">
                      <span>{s.titulo}</span>
                      {s.cortadoParaIa ? (
                        <Badge variant="warning" size="sm">
                          cortado para a IA
                        </Badge>
                      ) : null}
                    </dt>
                    <BotaoLinha linha={s.linhaInicio} aoVerNoTexto={aoVerNoTexto} />
                  </div>
                  <dd
                    className={cn(
                      "text-small leading-relaxed",
                      s.valor ? "text-muted-foreground" : "italic text-warning-foreground",
                    )}
                  >
                    {s.valor || "(vazio — seção sem texto extraído)"}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        ) : (
          <p className="text-muted-foreground text-small">
            Nenhuma seção de identificação, oferta, carga horária, prazo ou ingresso foi reconhecida.
          </p>
        )}
      </section>

      {/* 2. Matriz curricular */}
      <section ref={refMatriz} id="extracao-matriz" aria-labelledby="titulo-extracao-matriz" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-baseline gap-2">
            <h3 id="titulo-extracao-matriz" className="font-semibold text-foreground text-small">
              Matriz curricular
            </h3>
            {matriz.componentes.length > 0 ? (
              <span className="text-micro text-muted-foreground tabular-nums">
                {plural(matriz.componentes.length, "componente", "componentes")}
                {ementario.componentes.length > 0 ? ` · ${ementario.componentes.length} no ementário` : ""}
              </span>
            ) : null}
            {matriz.origem === "organizacao_curricular" ? (
              <Badge variant="secondary" size="sm">
                lida de Organização curricular
              </Badge>
            ) : null}
          </div>
          {matriz.linhaInicio !== null ? (
            <BotaoLinha linha={matriz.linhaInicio} rotulo="Ver no texto" aoVerNoTexto={aoVerNoTexto} />
          ) : null}
        </div>

        {/* Metadados e conferência aritmética extraídos do `.docx` */}
        {matrizEstruturada !== null ? (
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge variant="secondary" size="sm">
                Modelo: {ROTULO_FORMATO_MATRIZ[matrizEstruturada.formato] ?? matrizEstruturada.formato}
              </Badge>
              {matrizEstruturada.minutosHoraAula !== null ? (
                <Badge variant="secondary" size="sm">
                  Hora-aula: {matrizEstruturada.minutosHoraAula} min
                </Badge>
              ) : null}
              {matrizEstruturada.semanasAnoLetivo !== null ? (
                <Badge variant="secondary" size="sm">
                  Ano letivo: {matrizEstruturada.semanasAnoLetivo} semanas
                </Badge>
              ) : null}
              <Badge variant="secondary" size="sm">
                {plural(matrizEstruturada.periodos.length, "período", "períodos")}
              </Badge>
              {matrizEstruturada.divergencias.length === 0 &&
              Object.keys(matrizEstruturada.totaisDeclarados).length > 0 ? (
                <Badge variant="success" size="sm">
                  Somas conferem
                </Badge>
              ) : null}
            </div>

            {matrizEstruturada.divergencias.length > 0 ? (
              <Alert variant="warning">
                <AlertTriangleIcon aria-hidden className="size-4" />
                <AlertTitle>
                  {plural(
                    matrizEstruturada.divergencias.length,
                    "Divergência aritmética na matriz",
                    "Divergências aritméticas na matriz",
                  )}
                </AlertTitle>
                <AlertDescription>
                  <ul className="list-disc space-y-0.5 pl-4 text-micro">
                    {matrizEstruturada.divergencias.map((d) => (
                      <li key={`${d.escopo}-${d.campo}`}>
                        <strong className="font-medium">{d.escopo}</strong> ({ROTULO_CAMPO_MATRIZ[d.campo] ?? d.campo}):
                        tabela declara <span className="tabular-nums font-semibold">{d.declarado}</span>, mas a soma dos
                        itens dá <span className="tabular-nums font-semibold">{d.calculado}</span>.
                      </li>
                    ))}
                  </ul>
                </AlertDescription>
              </Alert>
            ) : null}

            {/* Quadro resumido de totais declarados vs. calculados e linhas-modelo */}
            {Object.keys(matrizEstruturada.totaisDeclarados).length > 0 ||
            Object.keys(matrizEstruturada.totaisCalculados).length > 0 ||
            matrizEstruturada.linhasModelo.length > 0 ? (
              <div className="rounded-lg border border-border bg-card px-3 py-2 text-micro">
                <div className="flex flex-wrap gap-x-5 gap-y-1.5">
                  {(() => {
                    const camposDivergentes = new Set(
                      matrizEstruturada.divergencias.filter((d) => d.escopo === "Total do curso").map((d) => d.campo),
                    );
                    const campos = [
                      ...new Set([
                        ...Object.keys(matrizEstruturada.totaisDeclarados),
                        ...Object.keys(matrizEstruturada.totaisCalculados),
                      ]),
                    ];
                    return campos.map((campo) => {
                      const declarado = matrizEstruturada.totaisDeclarados[campo];
                      const calculado = matrizEstruturada.totaisCalculados[campo];
                      const divergente = camposDivergentes.has(campo);
                      return (
                        <div key={campo} className="flex items-baseline gap-1.5">
                          <span className="text-muted-foreground">{ROTULO_CAMPO_MATRIZ[campo] ?? campo}:</span>
                          <span className="font-semibold text-foreground tabular-nums">
                            {declarado !== undefined ? declarado : calculado}
                          </span>
                          {divergente && calculado !== undefined ? (
                            <span className="text-warning-foreground tabular-nums">(soma: {calculado})</span>
                          ) : declarado === undefined ? (
                            <span className="text-muted-foreground">(somado)</span>
                          ) : null}
                        </div>
                      );
                    });
                  })()}
                </div>
                {matrizEstruturada.linhasModelo.length > 0 ? (
                  <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 border-border border-t pt-2 text-muted-foreground">
                    <span className="font-medium text-foreground">Fora dos períodos:</span>
                    {chavesDoConteudo(matrizEstruturada.linhasModelo, (l) => l.nome).map(({ chave, item: l }) => {
                      const cargas = [
                        l.chHoraAula !== null ? `${l.chHoraAula} h/a` : null,
                        l.chHoraRelogio !== null ? `${l.chHoraRelogio} h` : null,
                        l.chHoraAula === null && l.chHoraRelogio === null && l.chTotal !== null ? `${l.chTotal}` : null,
                      ]
                        .filter(Boolean)
                        .join(" · ");
                      return (
                        <span key={chave}>
                          {l.nome}
                          {cargas ? ` (${cargas})` : ""}
                        </span>
                      );
                    })}
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}

        {matriz.cortadaParaIa ? (
          <Alert variant="warning">
            <AlertTriangleIcon aria-hidden className="size-4" />
            <AlertTitle>Matriz longa: parte fica de fora do pedido à IA</AlertTitle>
            <AlertDescription>
              A tabela abaixo mostra todas as linhas extraídas, mas a matriz passa do teto de caracteres enviado em
              bloco à IA e vai encurtada na conferência automática.
            </AlertDescription>
          </Alert>
        ) : null}

        {matriz.linhas.length > 0 ? (
          <div className="overflow-x-auto rounded-lg border border-border bg-background">
            <table className="w-full border-collapse text-left text-small">
              <thead>
                <tr className="border-border border-b bg-muted/60">
                  {chavesDoConteudo(matriz.linhas[0]!, (c) => c).map(({ chave, item: celula }) => (
                    <th key={chave} scope="col" className="px-2.5 py-2 font-semibold text-foreground text-micro">
                      {celula || "—"}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {chavesDoConteudo(matriz.linhas.slice(1), (l) => l.join("\t")).map(
                  ({ chave: chaveLinha, item: linha }) => (
                    <tr
                      key={chaveLinha}
                      className={cn(
                        "transition-colors hover:bg-muted/30",
                        ehLinhaTotal(linha) ? "bg-muted/40 font-semibold" : "",
                      )}
                    >
                      {chavesDoConteudo(linha, (c) => c).map(({ chave: chaveCelula, item: celula }) => (
                        <td
                          key={chaveCelula}
                          className={cn(
                            "px-2.5 py-1.5 align-top text-micro",
                            /^\d+([.,]\d+)?\s*(h|ha)?$/i.test(celula) ? "tabular-nums text-right" : "",
                          )}
                        >
                          {celula}
                        </td>
                      ))}
                    </tr>
                  ),
                )}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-muted-foreground text-small">
            Nenhuma tabela de matriz curricular foi reconhecida nas seções de matriz ou organização curricular.
          </p>
        )}
      </section>

      {/* 3. Representação gráfica */}
      <section
        ref={refGrafica}
        id="extracao-representacao-grafica"
        aria-labelledby="titulo-extracao-grafica"
        className="space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h3 id="titulo-extracao-grafica" className="font-semibold text-foreground text-small">
              Representação gráfica
            </h3>
            {representacaoGrafica !== null ? (
              <Badge variant={ROTULO_METODO_FIGURA[representacaoGrafica.metodo].variante} size="sm">
                {ROTULO_METODO_FIGURA[representacaoGrafica.metodo].rotulo}
              </Badge>
            ) : null}
          </div>
        </div>

        {representacaoGrafica !== null ? (
          <div className="space-y-3 rounded-lg border border-border bg-card p-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-micro text-muted-foreground">
              <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                <ImageIcon aria-hidden className="size-3.5 text-muted-foreground" />
                <span>{representacaoGrafica.secao}</span>
              </span>
              <span className="tabular-nums">
                {[
                  representacaoGrafica.extensao ? representacaoGrafica.extensao.toUpperCase() : null,
                  representacaoGrafica.tamanhoBytes !== null
                    ? formatarTamanhoBytes(representacaoGrafica.tamanhoBytes)
                    : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </div>

            {representacaoGrafica.dataUrl !== null && DATA_URL_IMAGEM_SEGURA.test(representacaoGrafica.dataUrl) ? (
              <figure className="space-y-1.5">
                <div className="flex justify-center overflow-auto rounded-md border border-border bg-background p-2">
                  <img
                    src={representacaoGrafica.dataUrl}
                    alt={
                      representacaoGrafica.textoAlternativo || `Representação gráfica (${representacaoGrafica.secao})`
                    }
                    className="max-h-[32rem] w-auto max-w-full object-contain"
                  />
                </div>
                {representacaoGrafica.textoAlternativo ? (
                  <figcaption className="text-micro text-muted-foreground">
                    Texto alternativo: {representacaoGrafica.textoAlternativo}
                  </figcaption>
                ) : null}
              </figure>
            ) : representacaoGrafica.imagemOmitidaPorTamanho ? (
              <p className="text-muted-foreground text-small">
                A imagem embutida foi encontrada, mas excede o limite de prévia (
                {formatarTamanhoBytes(representacaoGrafica.tamanhoBytes ?? 0)}). Consulte-a no documento original.
              </p>
            ) : representacaoGrafica.metodo === "vetorial_nao_renderizada" ? (
              <p className="text-muted-foreground text-small">
                A figura foi desenhada diretamente com formas vetoriais do Word e não pode ser convertida em imagem sem
                o Word. Confira o diagrama no arquivo `.docx` original.
              </p>
            ) : representacaoGrafica.metodo === "vetorial_arquivo_cru" ? (
              <p className="text-muted-foreground text-small">
                A figura está em formato vetorial ({representacaoGrafica.extensao?.toUpperCase() ?? "EMF/WMF"}), não
                exibível no navegador. Confira o diagrama no arquivo `.docx` original.
              </p>
            ) : (
              <p className="text-muted-foreground text-small">
                A seção foi localizada, mas nenhuma imagem legível foi encontrada dentro dela (pode estar como caixa de
                texto, objeto incorporado ou ausente no pacote).
              </p>
            )}
          </div>
        ) : (
          <p className="text-muted-foreground text-small">
            Nenhuma seção de representação gráfica ou fluxograma foi extraída na conversão do `.docx` (ou a revisão foi
            criada antes da coleta deste dado — importe novamente o arquivo para extrair).
          </p>
        )}
      </section>

      {/* 4. Ementário */}
      <section
        ref={refEmentario}
        id="extracao-ementario"
        aria-labelledby="titulo-extracao-ementario"
        className="space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 id="titulo-extracao-ementario" className="font-semibold text-foreground text-small">
            Ementário
          </h3>
          {ementario.linhaInicio !== null ? (
            <BotaoLinha linha={ementario.linhaInicio} rotulo="Ver no texto" aoVerNoTexto={aoVerNoTexto} />
          ) : null}
        </div>

        {/* Faixa de saúde do ementário */}
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge variant={statsEmentario.faltando > 0 ? "warning" : "secondary"}>
            {ementario.esperados > ementario.componentes.length
              ? `${ementario.componentes.length} de ~${ementario.esperados} reconhecidos`
              : plural(ementario.componentes.length, "componente reconhecido", "componentes reconhecidos")}
          </Badge>
          {statsEmentario.semEmenta > 0 ? (
            <Badge variant="warning">{plural(statsEmentario.semEmenta, "sem ementa", "sem ementa")}</Badge>
          ) : null}
          {!agrupada && statsEmentario.semBasica > 0 ? (
            <Badge variant="warning">
              {plural(statsEmentario.semBasica, "sem bibliografia básica", "sem bibliografia básica")}
            </Badge>
          ) : null}
          {statsEmentario.naoSeparados > 0 ? (
            <Badge variant="warning">
              {plural(statsEmentario.naoSeparados, "não separado dos vizinhos", "não separados dos vizinhos")}
            </Badge>
          ) : null}
          {statsEmentario.foraDoTeto > 0 ? (
            <Badge variant="warning">
              {plural(statsEmentario.foraDoTeto, "fora do teto da IA", "fora do teto da IA")}
            </Badge>
          ) : null}
        </div>

        {ementario.abaixoDaCoberturaMinima ? (
          <Alert variant="warning">
            <AlertTriangleIcon aria-hidden className="size-4" />
            <AlertTitle>Extração parcial do ementário</AlertTitle>
            <AlertDescription>
              O código separou {ementario.separados} de cerca de {ementario.esperados} componentes anunciados no texto
              (abaixo de 80%). Por segurança, a IA lê recortes do texto em vez de confiar só na lista abaixo.
            </AlertDescription>
          </Alert>
        ) : null}

        {ementario.bibliografiaAgrupada !== null ? (
          <Alert variant="info">
            <InfoIcon aria-hidden className="size-4" />
            <AlertTitle>Bibliografia agrupada fora dos componentes</AlertTitle>
            <AlertDescription className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  Neste PPC a bibliografia aparece agrupada por área ou eixo, fora do cartão de cada componente.
                </span>
                <BotaoLinha
                  linha={ementario.bibliografiaAgrupada.linhaInicio}
                  rotulo={`Ver na linha ${ementario.bibliografiaAgrupada.linhaInicio}`}
                  aoVerNoTexto={aoVerNoTexto}
                />
              </div>
              <details className="group/recolhivel rounded border border-border bg-background/80 px-2.5 py-1.5 text-micro">
                <summary className="flex cursor-pointer list-none items-center gap-1 font-medium text-foreground [&::-webkit-details-marker]:hidden">
                  <ChevronRightIcon
                    aria-hidden
                    className="size-3.5 shrink-0 text-muted-foreground transition-transform group-open/recolhivel:rotate-90"
                  />
                  Ver texto da bibliografia agrupada extraída
                </summary>
                <pre className="mt-2 max-h-64 overflow-y-auto whitespace-pre-wrap font-sans text-micro text-muted-foreground">
                  {ementario.bibliografiaAgrupada.texto}
                </pre>
              </details>
            </AlertDescription>
          </Alert>
        ) : null}

        {ementario.componentes.length > 0 ? (
          <>
            {statsEmentario.comAlerta > 0 ? (
              <div className="flex items-center justify-between gap-2">
                <Segmented
                  rotuloAria="Filtrar componentes do ementário"
                  valor={filtroEmentarioAtivo}
                  aoMudar={setFiltroEmentario}
                  opcoes={[
                    { valor: "todos", rotulo: `Todos (${ementario.componentes.length})` },
                    { valor: "alertas", rotulo: `Só com alerta (${statsEmentario.comAlerta})` },
                  ]}
                />
              </div>
            ) : null}

            <div className="overflow-x-auto rounded-lg border border-border bg-background">
              <table className="w-full border-collapse text-left text-small">
                <thead>
                  <tr className="border-border border-b bg-muted/60 text-micro">
                    <th scope="col" className="px-2.5 py-2 font-semibold text-foreground">
                      Componente
                    </th>
                    <th scope="col" className="w-16 px-2 py-2 text-center font-semibold text-foreground">
                      Ementa
                    </th>
                    {!agrupada ? (
                      <>
                        <th scope="col" className="w-14 px-2 py-2 text-right font-semibold text-foreground">
                          Bás.
                        </th>
                        <th scope="col" className="w-14 px-2 py-2 text-right font-semibold text-foreground">
                          Compl.
                        </th>
                      </>
                    ) : null}
                    <th scope="col" className="w-28 px-2.5 py-2 font-semibold text-foreground">
                      Leitura
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {componentesFiltrados.map(({ c, indice }) => {
                    const aberto = abertos.has(indice);
                    const status = !c.separado
                      ? { rotulo: "Não separado", variante: "warning" as const }
                      : c.foraDoTeto
                        ? { rotulo: "Fora do teto", variante: "warning" as const }
                        : c.ementa.length === 0
                          ? { rotulo: "Sem ementa", variante: "warning" as const }
                          : !agrupada && c.basicas.length === 0
                            ? { rotulo: "Sem básica", variante: "warning" as const }
                            : { rotulo: "OK", variante: "success" as const };
                    const totalColunas = agrupada ? 3 : 5;
                    return (
                      <Fragment key={`${indice}-${c.linha}-${c.nome}`}>
                        <tr className="transition-colors hover:bg-muted/30">
                          <td className="px-2.5 py-2 align-middle">
                            <button
                              type="button"
                              aria-expanded={aberto}
                              onClick={() => alternarComponente(indice)}
                              className="flex w-full cursor-pointer items-center gap-1.5 text-left font-medium text-foreground text-small"
                            >
                              <ChevronRightIcon
                                aria-hidden
                                className={cn(
                                  "size-3.5 shrink-0 text-muted-foreground transition-transform",
                                  aberto ? "rotate-90" : "",
                                )}
                              />
                              <span className="break-words">{c.nome}</span>
                            </button>
                          </td>
                          <td className="px-2 py-2 text-center align-middle">
                            {c.ementa.length > 0 ? (
                              <span className="inline-flex text-success-foreground" title="Ementa reconhecida">
                                <CheckIcon aria-label="Sim" className="size-3.5" />
                              </span>
                            ) : (
                              <span className="inline-flex text-warning-foreground" title="Ementa não reconhecida">
                                <MinusIcon aria-label="Vazia" className="size-3.5" />
                              </span>
                            )}
                          </td>
                          {!agrupada ? (
                            <>
                              <td
                                className={cn(
                                  "px-2 py-2 text-right align-middle text-micro tabular-nums",
                                  c.basicas.length === 0
                                    ? "font-medium text-warning-foreground"
                                    : "text-muted-foreground",
                                )}
                              >
                                {c.basicas.length}
                              </td>
                              <td className="px-2 py-2 text-right align-middle text-micro text-muted-foreground tabular-nums">
                                {c.complementares.length}
                              </td>
                            </>
                          ) : null}
                          <td className="px-2.5 py-2 align-middle">
                            <Badge variant={status.variante} size="sm">
                              {status.rotulo}
                            </Badge>
                          </td>
                        </tr>
                        {aberto ? (
                          <tr className="bg-muted/25">
                            <td colSpan={totalColunas} className="space-y-3 px-4 py-3 text-small">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="font-semibold text-foreground text-micro">Ementa extraída</span>
                                <BotaoLinha
                                  linha={c.linha}
                                  rotulo={`Ver na linha ${c.linha} do texto`}
                                  aoVerNoTexto={aoVerNoTexto}
                                />
                              </div>
                              {c.ementa.length > 0 ? (
                                <div className="space-y-1 text-muted-foreground text-small leading-relaxed">
                                  {chavesDoConteudo(c.ementa, (p) => p).map(({ chave, item: paragrafo }) => (
                                    <p key={chave}>{paragrafo}</p>
                                  ))}
                                </div>
                              ) : (
                                <p className="italic text-warning-foreground text-small">
                                  O código não reconheceu a ementa deste componente; confira no texto do PPC.
                                </p>
                              )}

                              {!agrupada ? (
                                <div className="grid gap-3 pt-1 @lg:grid-cols-2">
                                  <div className="space-y-1">
                                    <h4 className="font-semibold text-foreground text-micro">
                                      Bibliografia básica ({c.basicas.length})
                                    </h4>
                                    {c.basicas.length > 0 ? (
                                      <ul className="list-disc space-y-1 pl-4 text-micro text-muted-foreground">
                                        {chavesDoConteudo(c.basicas, (r) => r).map(({ chave, item: ref }) => (
                                          <li key={chave}>{ref}</li>
                                        ))}
                                      </ul>
                                    ) : (
                                      <p className="italic text-micro text-warning-foreground">
                                        Nenhuma referência reconhecida.
                                      </p>
                                    )}
                                  </div>
                                  <div className="space-y-1">
                                    <h4 className="font-semibold text-foreground text-micro">
                                      Bibliografia complementar ({c.complementares.length})
                                    </h4>
                                    {c.complementares.length > 0 ? (
                                      <ul className="list-disc space-y-1 pl-4 text-micro text-muted-foreground">
                                        {chavesDoConteudo(c.complementares, (r) => r).map(({ chave, item: ref }) => (
                                          <li key={chave}>{ref}</li>
                                        ))}
                                      </ul>
                                    ) : (
                                      <p className="italic text-micro text-muted-foreground">
                                        Nenhuma referência reconhecida.
                                      </p>
                                    )}
                                  </div>
                                </div>
                              ) : null}
                            </td>
                          </tr>
                        ) : null}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <p className="text-muted-foreground text-small">
            Nenhum componente do ementário foi reconhecido pelo extrator automático.
          </p>
        )}
      </section>

      {/* 5. Normas citadas */}
      <section ref={refNormas} id="extracao-normas" aria-labelledby="titulo-extracao-normas" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 id="titulo-extracao-normas" className="font-semibold text-foreground text-small">
            Normas citadas no PPC
          </h3>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Badge variant="secondary">{plural(statsNormas.total, "norma reconhecida", "normas reconhecidas")}</Badge>
          {statsNormas.revogadas > 0 ? (
            <Badge variant="error">{plural(statsNormas.revogadas, "revogada", "revogadas")}</Badge>
          ) : null}
          {statsNormas.naoVigentes > 0 ? (
            <Badge variant="info">
              {plural(statsNormas.naoVigentes, "aguardando vigência", "aguardando vigência")}
            </Badge>
          ) : null}
          {statsNormas.foraReferencias > 0 ? (
            <Badge variant="warning">
              {plural(statsNormas.foraReferencias, "fora das referências", "fora das referências")}
            </Badge>
          ) : null}
          {statsNormas.naoResolvidas > 0 ? (
            <Badge variant="warning">
              {plural(statsNormas.naoResolvidas, "citação incompleta", "citações incompletas")}
            </Badge>
          ) : null}
        </div>

        {normas.normas.length > 0 ? (
          <>
            {statsNormas.comAlerta > 0 ? (
              <div>
                <Segmented
                  rotuloAria="Filtrar normas citadas"
                  valor={filtroNormasAtivo}
                  aoMudar={setFiltroNormas}
                  opcoes={[
                    { valor: "todos", rotulo: `Todas (${normas.normas.length})` },
                    { valor: "alertas", rotulo: `Com alerta (${statsNormas.comAlerta})` },
                  ]}
                />
              </div>
            ) : null}

            <div className="overflow-x-auto rounded-lg border border-border bg-background">
              <table className="w-full border-collapse text-left text-small">
                <thead>
                  <tr className="border-border border-b bg-muted/60 text-micro">
                    <th scope="col" className="px-2.5 py-2 font-semibold text-foreground">
                      Norma
                    </th>
                    <th scope="col" className="w-28 px-2 py-2 font-semibold text-foreground">
                      Vigência
                    </th>
                    <th scope="col" className="w-16 px-2 py-2 text-center font-semibold text-foreground">
                      Ref.
                    </th>
                    <th scope="col" className="w-28 px-2.5 py-2 text-right font-semibold text-foreground">
                      Citações
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {normasFiltradas.map((n) => {
                    const vigenciaBadge =
                      n.situacao === "vigente"
                        ? { rotulo: "Em vigor", variante: "success" as const }
                        : n.situacao === "alterada"
                          ? { rotulo: "Em vigor (alterada)", variante: "success" as const }
                          : n.situacao === "parcialmente revogada"
                            ? { rotulo: "Revogada em parte", variante: "warning" as const }
                            : n.situacao === "revogada"
                              ? { rotulo: "Revogada", variante: "error" as const }
                              : n.situacao === "ainda-nao-vigente"
                                ? { rotulo: "Aguarda vigência", variante: "info" as const }
                                : n.origemBase === "base"
                                  ? { rotulo: "A confirmar", variante: "secondary" as const }
                                  : n.origemBase === "stub"
                                    ? { rotulo: "Catalogada (stub)", variante: "secondary" as const }
                                    : n.origemBase === "externo"
                                      ? { rotulo: "Referência externa", variante: "secondary" as const }
                                      : { rotulo: "Fora da base", variante: "secondary" as const };
                    return (
                      <tr key={n.id} className="transition-colors hover:bg-muted/30">
                        <td className="px-2.5 py-2 align-top">
                          <div className="space-y-0.5">
                            {n.origemBase === "base" ? (
                              <button
                                type="button"
                                onClick={(evento) => aoAbrirLink(`ifpr://norma/${n.id}`, ondeDoClique(evento))}
                                className="link-ifpr text-left font-medium text-small"
                              >
                                {n.titulo}
                              </button>
                            ) : (
                              <span className="font-medium text-foreground text-small">{n.titulo}</span>
                            )}
                            {!n.segura ? (
                              <p className="text-micro text-warning-foreground">
                                Resolução incerta ({ROTULO_REGRA_INCERTA[n.regra] ?? "inferida pelo contexto"}) —
                                confira no texto.
                              </p>
                            ) : null}
                          </div>
                        </td>
                        <td className="px-2 py-2 align-top">
                          <Badge variant={vigenciaBadge.variante} size="sm">
                            {vigenciaBadge.rotulo}
                          </Badge>
                        </td>
                        <td className="px-2 py-2 text-center align-top">
                          {n.nasReferencias ? (
                            <span
                              className="inline-flex text-success-foreground"
                              title="Aparece na seção de referências"
                            >
                              <CheckIcon aria-label="Nas referências" className="size-3.5" />
                            </span>
                          ) : (
                            <span
                              className="inline-flex text-warning-foreground"
                              title="Não aparece na seção de referências"
                            >
                              <MinusIcon aria-label="Fora das referências" className="size-3.5" />
                            </span>
                          )}
                        </td>
                        <td className="px-2.5 py-2 text-right align-top">
                          <div className="inline-flex items-center gap-1">
                            <span className="text-micro text-muted-foreground tabular-nums">{n.ocorrencias}×</span>
                            <BotaoLinha linha={n.primeiraLinha} aoVerNoTexto={aoVerNoTexto} />
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <p className="text-muted-foreground text-small">Nenhuma norma citada foi reconhecida neste documento.</p>
        )}

        {normas.naoResolvidas.length > 0 ? (
          <details className="group/recolhivel rounded-lg border border-border bg-card px-3 py-2 text-small">
            <summary className="flex cursor-pointer list-none items-center gap-1.5 font-medium text-warning-foreground [&::-webkit-details-marker]:hidden">
              <ChevronRightIcon
                aria-hidden
                className="size-3.5 shrink-0 transition-transform group-open/recolhivel:rotate-90"
              />
              <span>
                {plural(
                  normas.naoResolvidas.length,
                  "citação incompleta ou ambígua",
                  "citações incompletas ou ambíguas",
                )}
              </span>
            </summary>
            <ul className="mt-2 divide-y divide-border text-micro">
              {normas.naoResolvidas.map((c) => (
                <li key={`${c.linha}-${c.trecho}`} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                  <span className="min-w-0">
                    <span className="font-medium text-foreground">“{c.trecho}”</span>{" "}
                    <span className="text-muted-foreground">({ROTULO_REGRA_NAO_RESOLVIDA[c.regra] ?? c.regra})</span>
                  </span>
                  <BotaoLinha linha={c.linha} aoVerNoTexto={aoVerNoTexto} />
                </li>
              ))}
            </ul>
          </details>
        ) : null}
      </section>

      {/* 6. Mapa de seções classificadas */}
      <section ref={refSecoes} id="extracao-secoes" aria-labelledby="titulo-extracao-secoes" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 id="titulo-extracao-secoes" className="font-semibold text-foreground text-small">
            Mapa de seções classificadas
          </h3>
          <span className="text-micro text-muted-foreground tabular-nums">
            {secoesEsperadasEncontradas} de {secoes.esperadas.length} seções esperadas do modelo
          </span>
        </div>

        {/* Checklist das 14 seções esperadas do modelo PROENS */}
        {secoes.esperadas.length > 0 ? (
          <div className="rounded-lg border border-border bg-card p-3">
            <p className="mb-2 font-medium text-micro text-muted-foreground">Seções esperadas do modelo (PROENS)</p>
            <div className="flex flex-wrap gap-1.5">
              {secoes.esperadas.map((s) =>
                s.encontrada && s.linhaInicio !== null ? (
                  <button
                    key={s.tipo}
                    type="button"
                    onClick={(evento) => aoVerNoTexto(s.linhaInicio!, ondeDoClique(evento))}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-success/10 px-2.5 py-0.5 text-micro text-success-foreground transition-colors hover:bg-success/20"
                    title={`Ir para ${s.nome} (linha ${s.linhaInicio})`}
                  >
                    <CheckIcon aria-hidden className="size-3" />
                    <span>{s.nome}</span>
                  </button>
                ) : (
                  <span
                    key={s.tipo}
                    className="inline-flex items-center gap-1 rounded-full bg-warning/12 px-2.5 py-0.5 text-micro text-warning-foreground"
                    title="Seção não reconhecida pela classificação de títulos"
                  >
                    <MinusIcon aria-hidden className="size-3" />
                    <span>{s.nome}</span>
                  </span>
                ),
              )}
            </div>
          </div>
        ) : null}

        {secoes.classificadas.length > 0 ? (
          <>
            {secoesOutros > 0 ? (
              <div>
                <Segmented
                  rotuloAria="Filtrar seções classificadas"
                  valor={filtroSecoesAtivo}
                  aoMudar={setFiltroSecoes}
                  opcoes={[
                    { valor: "todas", rotulo: `Todas (${secoes.classificadas.length})` },
                    { valor: "outros", rotulo: `Classificadas como Outros (${secoesOutros})` },
                  ]}
                />
              </div>
            ) : null}

            <div className="overflow-x-auto rounded-lg border border-border bg-background">
              <table className="w-full border-collapse text-left text-small">
                <thead>
                  <tr className="border-border border-b bg-muted/60 text-micro">
                    <th scope="col" className="px-2.5 py-2 font-semibold text-foreground">
                      Título no PPC
                    </th>
                    <th scope="col" className="w-48 px-2 py-2 font-semibold text-foreground">
                      Classificação
                    </th>
                    <th scope="col" className="w-24 px-2 py-2 font-semibold text-foreground">
                      Origem
                    </th>
                    <th scope="col" className="w-24 px-2.5 py-2 text-right font-semibold text-foreground">
                      Posição
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {secoesFiltradas.map((s) => (
                    <tr key={`${s.linhaInicio}-${s.titulo}`} className="transition-colors hover:bg-muted/30">
                      <td className="px-2.5 py-1.5 align-middle font-medium text-foreground text-micro">{s.titulo}</td>
                      <td className="px-2 py-1.5 align-middle">
                        <Badge variant={s.tipo === "outros" ? "warning" : "secondary"} size="sm">
                          {s.rotuloTipo}
                        </Badge>
                      </td>
                      <td className="px-2 py-1.5 align-middle text-micro text-muted-foreground">
                        {ROTULO_ORIGEM_SECAO[s.origem] ?? s.origem}
                      </td>
                      <td className="px-2.5 py-1.5 text-right align-middle">
                        <BotaoLinha linha={s.linhaInicio} aoVerNoTexto={aoVerNoTexto} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <p className="text-muted-foreground text-small">Nenhuma seção foi segmentada neste documento.</p>
        )}
      </section>
    </div>
  );
}
