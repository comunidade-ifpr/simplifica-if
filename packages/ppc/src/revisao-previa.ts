/**
 * Revisão prévia de um PPC em Markdown (ou importado de `.docx`): identifica o curso no CNCT,
 * roda a pré-conferência em código (`pre-conferencia.ts`), mescla eventuais resultados conferidos
 * da IA (`revisao-ia/`) e devolve a lista estruturada de pendências e a régua de critérios.
 *
 * Função pura sobre texto/bytes e dados planos: não lê arquivo nem banco. O servidor do app a chama
 * num `Worker` (`apps/server/src/modulos/revisao-ppc/`), com a base montada do `kb.sqlite`; por isso
 * a base (`BaseRevisaoPrevia`) é só dado clonável, e o `Registro` é remontado aqui.
 */
import type { NormaRegencia } from "@simplifica-if/kb/normas/regencia";
import type { EntradaRegistro } from "@simplifica-if/kb/normas/registro";
import { Registro } from "@simplifica-if/kb/normas/registro";
import type { Relacao } from "@simplifica-if/kb/normas/relacoes";
import type { DatasNorma, TextoConsolidado, Transicao } from "@simplifica-if/kb/normas/vigencia";
import type { SecaoPpc } from "@simplifica-if/kb/ppcs/secoes";
import type { EscopoCriterio, EscopoFicha, MotivoEscalonamento } from "@simplifica-if/kb/revisao-ppc/constantes";
import { converterPpc } from "./conversao-docx/conversao.ts";
import { type RepresentacaoGraficaResumo, resumoRepresentacaoGrafica } from "./conversao-docx/figura.ts";
import type { MatrizEstruturadaPpc } from "./conversao-docx/matriz.ts";
import { identificarCurso } from "./identificacao.ts";
import { localizadorDeLinhas } from "./localizar-trecho.ts";
import { agruparApontamentos, type PreConferencia, preConferir } from "./pre-conferencia.ts";
import { LIMITES_RESPOSTA } from "./revisao-ia/conferencia.ts";
import { secaoDoEmentario, soDoEmentario } from "./revisao-ia/estrutura.ts";
import { ORDEM_ANTES_DE_COMECAR, ORDEM_CRUZAMENTOS, ordemDoEscopo, ordemDoTema, tituloDoTema } from "./temas.ts";
import {
  type BaseVerificacao,
  type CursoCnct,
  type Fonte,
  linkCnct,
  linkNorma,
  tituloDaNorma,
} from "./verificadores/comum.ts";
import { comoNoDocumento } from "./verificadores/curriculo.ts";
import { rotuloDispositivo } from "./verificadores/dispositivos.ts";
import { consultarRegencia, consultarVigencia, fonteDeDados, type Marco } from "./verificadores/vigencia.ts";

export { rotuloDispositivo };

/** A base da revisão prévia, só com dados planos (atravessa o `postMessage` do Worker). */
export type BaseRevisaoPrevia = {
  /** `Registro.entradas` (normas da base, stubs e externos). */
  normas: readonly EntradaRegistro[];
  relacoes: readonly Relacao[];
  /** Marcos normativos da revisão (`marcos-normativos.json`), carregados do `kb.sqlite`. */
  marcos: readonly Marco[];
  /** As regras conferidas de `regencia.yaml` (tabela `regencia` do `kb.sqlite`). */
  regencia: readonly NormaRegencia[];
  cncts: readonly CursoCnct[];
  /** Endereço oficial (http) da norma, quando a base o registra. */
  urls: Readonly<Record<string, string>>;
  /** Título de cada ficha da revisão de PPC (o total é o número de critérios da revisão). */
  fichas: Readonly<Record<string, string>>;
  /** Escopo de cada ficha (`local` com `secoes` e `tema_ui`, ou `transversal` com `subtipo` e `pontas`). */
  escopos?: Readonly<Record<string, EscopoFicha>> | undefined;
  /** Tópicos das fichas (`topicos.json`), na ordem da taxonomia. */
  topicos: readonly { id: string; fichas: readonly string[] }[];
  /** Datas dos atos (publicação, início da vigência), para a vigência na data da base. */
  datas: ReadonlyMap<string, DatasNorma>;
  /** Regras de transição (`transicoes.yaml`). */
  transicoes: readonly Transicao[];
  /** O que os textos consolidados mostram na data da base (piso do status das normas). */
  consolidado: TextoConsolidado;
  /**
   * O dia em que a vigência é calculada (AAAA-MM-DD): no app, o da revisão; nos scripts e testes, a
   * `data_referencia` da base, para o resultado não mudar com o calendário.
   */
  dataBase: string;
};

/**
 * A parte da base dos verificadores que não depende do PPC, derivada da base da revisão prévia: o
 * registro, as relações, a vigência e a regência na data (padrão: a `dataBase`).
 */
export function verificacaoDaBase(
  base: BaseRevisaoPrevia,
  data: string = base.dataBase,
): Pick<BaseVerificacao, "registro" | "relacoes" | "marcos" | "vigencia" | "regencia"> {
  const fonte = fonteDeDados(base);
  return {
    registro: fonte.registro,
    relacoes: base.relacoes,
    marcos: base.marcos,
    vigencia: consultarVigencia(fonte, data),
    regencia: consultarRegencia(fonte, base.regencia, data),
  };
}

/** Uma evidência devolvida pela IA (com rótulo curto opcional em cruzamentos). */
export type EvidenciaIa = {
  trecho: string;
  papel?: string | undefined;
};

/**
 * O resultado de uma ficha avaliada pela IA e já conferido em código (`revisao-ia/`). `FALHOU`:
 * a resposta não passou na conferência duas vezes; a ficha sai "a conferir", com `motivoFalha`.
 */
export type ResultadoFichaIa = {
  ficha: string;
  estado: "atende" | "nao_atende" | "a_conferir" | "nao_se_aplica" | "FALHOU";
  confianca: number;
  /** O problema numa frase curta, escrito pela IA. */
  titulo?: string | undefined;
  justificativa: string;
  lacunas: string[];
  oQueFazer: string;
  /** Trechos literais do PPC (Markdown), conferidos. */
  trechos: string[];
  /** Evidências estruturadas com papel opcional (quando presentes, prevalecem sobre `trechos`). */
  evidencias?: readonly EvidenciaIa[] | undefined;
  /** IDs de fonte conferidos (`br/cne-cp/res/2026/2#art29`, `cnct`). */
  fontes: string[];
  /** Revisão humana obrigatória, decidida pelo código (triagem achou texto dirigido a IA no PPC). */
  revisaoHumana: boolean;
  motivoFalha?: string | undefined;
  /** O tipo do NAO_ATENDE, só no critério `ausencia`. */
  tipoAchado?: "ausencia_em_secao_presente" | "contradicao" | "merito" | undefined;
  /** As partes do PPC que a decisão exigiria e que a IA não recebeu (`nao_recebido` da resposta). */
  naoVisto?: string[] | undefined;
};

/** O que a revisão com IA acrescenta: os resultados conferidos e as fichas que ficaram de fora. */
export type EntradaIa = {
  resultados: ResultadoFichaIa[];
  /** Fichas fora da revisão (modo rápido). */
  fora: string[];
  /** A leitura com IA ainda não leu todos os blocos (em andamento, pausada ou encerrada antes do fim). */
  parcial?: boolean | undefined;
};

/** Quanto a leitura com IA cobriu: nada, uma parte dos blocos ou todos. */
export type LeituraIa = "nenhuma" | "parcial" | "completa";

export const leituraDaIa = (ia: EntradaIa | undefined): LeituraIa =>
  ia === undefined ? "nenhuma" : ia.parcial === true ? "parcial" : "completa";

/** As etapas de `revisarMarkdown` / `revisarDocx` depois da conversão, na ordem em que começam. */
export type EtapaRevisaoPrevia = "identificando" | "conferindo";

export type OpcoesRevisaoPrevia = {
  /** Os resultados da revisão com IA, para juntar à lista. */
  ia?: EntradaIa | undefined;
  /** CNCT escolhido pela pessoa (slug); sem ele, o curso é identificado no documento. */
  cnct?: string | undefined;
  /** Forma de oferta escolhida pela pessoa; sem ela, identificada no documento. */
  forma?: string | undefined;
  /** Avisado quando cada etapa começa (o servidor repassa à interface). */
  aoEtapa?: ((etapa: EtapaRevisaoPrevia) => void) | undefined;
  /** A parte da base que não depende do PPC (`verificacaoDaBase`), quando quem chama já a tem. */
  verificacao?: ReturnType<typeof verificacaoDaBase> | undefined;
};

export type FonteLegivel = { rotulo: string; url: string | null; link: Fonte };

/** Uma evidência localizada no PPC em Markdown (pode haver várias, especialmente em cruzamentos). */
export type EvidenciaPendencia = {
  secao: string | null;
  trecho: string;
  /** Rótulo curto opcional em cruzamentos (ex.: "Na identificação", "Na matriz"). */
  papel?: string | undefined;
};

export type PendenciaRevisao = {
  ficha: string;
  tituloFicha: string;
  tema: string;
  ordemTema: number;
  escopo: EscopoCriterio;
  estado: "nao_atende" | "a_conferir";
  /** O problema numa frase: o título da linha na tela. */
  titulo: string;
  /** O resto da explicação (o raciocínio da IA, a regra de transição); `null` quando o título diz tudo. */
  explicacao: string | null;
  /** O que falta no PPC, item a item (as lacunas da IA); vazio quando a pendência não é de ausência. */
  faltas: readonly string[];
  /** O que a IA disse não ter recebido e de que a decisão dependia (não vai à chave da pendência). */
  naoVisto: readonly string[];
  oQueFazer: string;
  /** Todas as evidências conferidas (cada uma com sua seção localizada no Markdown). */
  evidencias: EvidenciaPendencia[];
  /** Seção inteira julgada pela pendência quando não há trecho específico (ex.: ementário). */
  secaoAlvo: string | null;
  fontes: FonteLegivel[];
  /** Outras fichas que apontam o mesmo trecho ou a mesma norma ausente. */
  tambemEm: { ficha: string; titulo: string }[];
  /** `codigo`: conferido pela base (verificadores e triagem); `ia`: avaliação da IA, conferida em código. */
  origem: "codigo" | "ia";
  /**
   * A pendência existe porque o curso não foi identificado no CNCT (`FICHAS_DO_CURSO`): some quando a
   * pessoa escolhe o curso e a revisão roda de novo com ele.
   */
  dependeDoCurso: boolean;
};

/**
 * As fichas que conferem o PPC contra o curso do CNCT (denominação, eixo, carga horária mínima,
 * escolaridade de ingresso, legislação profissional). Sem o curso, o que elas apontam depende dele.
 */
export const FICHAS_DO_CURSO: ReadonlySet<string> = new Set([
  "denominacao-cnct",
  "eixo-tecnologico-cnct",
  "carga-horaria-minima",
  "requisitos-ingresso-cnct",
  "legislacao-profissional-cnct",
]);

/**
 * A pendência sem trecho é falta no documento quando é do código (a norma, a seção ausente)
 * ou quando a IA diz o que falta (`faltas`).
 */
export const ehFaltaNoDocumento = (p: Pick<PendenciaRevisao, "origem" | "faltas">): boolean =>
  p.origem === "codigo" || p.faltas.length > 0;

/** O texto de uma pendência (título, explicação e o que falta): o que a pessoa lê, sem a ação. */
type TextoPendencia = Pick<PendenciaRevisao, "titulo" | "explicacao" | "faltas">;

/** "Falta: a; b." (vazio sem faltas): o que falta numa linha, para os pedidos à IA e a chave. */
export const linhaDasFaltas = (faltas: readonly string[]): string =>
  faltas.length ? `Falta: ${faltas.join("; ")}.` : "";

/** A pendência num texto só, uma parte por linha: para os pedidos à IA, a exportação e a chave. */
export const textoDaPendencia = (p: TextoPendencia): string =>
  [p.titulo, p.explicacao ?? "", linhaDasFaltas(p.faltas)].filter(Boolean).join("\n");

/** Palavras que terminam em ponto sem fechar a frase ("art. 28", "Res. CNE/CP", "nº"). */
const ABREVIATURA =
  /(?:^|[\s(“"])(?:arts?|incs?|als?|n|nº|res|resol|port|dec|cf|ex|p|pp|par|parág|sec|cap|prof|profa|dr|dra|sr|sra|obs|vs|fls?|proc|etc)$/i;

/**
 * Separa um texto no título (a primeira frase, ou a primeira linha) e no resto. Abreviatura e número
 * não fecham a frase. Nenhuma palavra se perde: o que não é o título é a explicação.
 */
export function tituloEExplicacao(texto: string): Pick<PendenciaRevisao, "titulo" | "explicacao"> {
  const limpo = texto.trim();
  const quebra = limpo.indexOf("\n");
  let corte = quebra;
  const fim = /[.!?](?=\s+[A-ZÀ-Ý“"(])/g;
  for (let m = fim.exec(limpo); m !== null; m = fim.exec(limpo)) {
    if (quebra !== -1 && m.index > quebra) break;
    const antes = limpo.slice(0, m.index);
    if (antes.length < 24 || (m[0] === "." && ABREVIATURA.test(antes))) continue;
    corte = m.index + 1;
    break;
  }
  if (corte <= 0) return { titulo: limpo, explicacao: null };
  const explicacao = limpo.slice(corte).trim();
  return { titulo: limpo.slice(0, corte).trim(), explicacao: explicacao === "" ? null : explicacao };
}

/**
 * A chave estável de uma pendência: a ficha e um hash (FNV-1a) da origem, da primeira evidência e do
 * texto. Determinística: a mesma pendência da pré-conferência mantém a chave depois da revisão com IA.
 */
export function chavePendencia(p: Pick<PendenciaRevisao, "ficha" | "origem" | "evidencias"> & TextoPendencia): string {
  const texto = [p.ficha, p.origem, p.evidencias[0]?.trecho ?? "", textoDaPendencia(p)]
    .map((t) => t.replace(/\s+/g, " ").trim())
    .join("|");
  let h = 0x811c9dc5;
  for (const c of texto) {
    h ^= c.codePointAt(0)!;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `${p.ficha}:${h.toString(16).padStart(8, "0")}`;
}

/**
 * Um critério da revisão (uma ficha), com a decisão. `nao_lido`: ninguém decidiu ainda (sem a revisão
 * com IA, ou fora do modo rápido); a `origem` é então quem o decide, a IA.
 */
export type CriterioConferido = {
  ficha: string;
  titulo: string;
  tema: string;
  ordemTema: number;
  escopo: EscopoCriterio;
  estado: "atende" | "nao_atende" | "a_conferir" | "nao_se_aplica" | "nao_lido";
  mensagem: string;
  origem: "codigo" | "ia";
  /** Motivos fixos (sem texto do PPC) quando o verificador em código pediu escalonamento para a IA. */
  escalarParaIa?: readonly MotivoEscalonamento[];
};

export type CursoIdentificado = {
  cnct: { slug: string; denominacao: string } | null;
  forma: string | null;
  /** `documento`: achado no texto; `pessoa`: escolhido na tela. */
  origem: "documento" | "pessoa";
};

/** Resultado da revisão sobre o Markdown (`revisarMarkdown`). */
export type RevisaoDoTexto = {
  curso: CursoIdentificado;
  pendencias: PendenciaRevisao[];
  /** Todos os critérios da revisão (as fichas da base), na ordem dos temas, decididos ou `nao_lido`. */
  criterios: CriterioConferido[];
  /** Critérios conferidos pelo código. */
  conferidos: number;
  /** Critérios que a IA decidiu (atende, não atende, não se aplica), com a resposta conferida pelo app. */
  conferidosIa: number;
  /** Critérios que foram à IA e ficaram para conferir (a_conferir ou resposta recusada na conferência). */
  paraConferirIa: number;
  /** Títulos dos critérios que ficaram de fora (modo rápido), vazio sem IA ou no completo. */
  foraDaRevisao: string[];
  /** Quantos critérios a revisão tem (`criterios.length`). */
  totalCriterios: number;
  /** Quanto a leitura com IA cobriu (`nenhuma` na pré-conferência). */
  leituraIa: LeituraIa;
  dataBase: string;
  /** Linhas do Markdown com texto dirigido a IA (a triagem): retiradas do que a IA recebe. */
  linhasTextoParaIa: number[];
};

/** Resultado de `revisarDocx`: a revisão do texto mais o Markdown convertido do `.docx`. */
/** Metadados ricos extraídos na conversão do `.docx` (clonáveis entre Worker e servidor). */
export type DadosConversaoDocx = {
  readonly matriz: MatrizEstruturadaPpc | null;
  readonly representacaoGrafica: RepresentacaoGraficaResumo | null;
};

export type RevisaoPrevia = RevisaoDoTexto & {
  /** O PPC convertido em Markdown (usado pelo leitor e pela revisão com IA). */
  markdown: string;
  /** Metadados da conversão do `.docx` (matriz estruturada com conferência de somas e representação gráfica). */
  dadosConversao: DadosConversaoDocx | null;
};

const URL_CNCT = "https://portal.mec.gov.br/catalogos-nacionais-de-cursos-tecnicos";

/** A forma de oferta como a pessoa a escreve (o slug fica na API). */
export const NOME_DA_FORMA: Record<string, string> = {
  integrado: "Integrado",
  subsequente: "Subsequente",
  concomitante: "Concomitante",
  proeja: "PROEJA",
};

/** O que fazer, por ficha híbrida (e pela triagem): uma frase para quem edita o PPC. */
const O_QUE_FAZER: Record<string, string> = {
  "denominacao-cnct": "Use no PPC a denominação do curso exatamente como está no CNCT.",
  "base-legal-identidade":
    "Nas seções de identidade, fundamente o curso nas diretrizes vigentes (DCN da EPT e, no integrado, a DCNEM), no lugar das revogadas.",
  "eixo-tecnologico-cnct": "Declare o eixo tecnológico como está no CNCT.",
  "carga-horaria-minima":
    "Confira a carga horária total na identificação, na matriz e no texto, e se ela atinge o mínimo exigido.",
  "requisitos-ingresso-cnct": "Descreva a escolaridade exigida no ingresso conforme o CNCT e a forma de oferta.",
  "componentes-obrigatorios-fgb":
    "Inclua na matriz ou no ementário os componentes obrigatórios da Formação Geral Básica.",
  "aee-fora-da-matriz":
    "Retire o AEE da matriz e do quadro de componentes; descreva-o como serviço de apoio, na seção de inclusão.",
  "referencias-vigencia-observavel":
    "Inclua na seção de referências as normas citadas no texto e os marcos vigentes da forma de oferta.",
  "referencias-vigencia-atualizada":
    "Substitua a norma revogada pela vigente ou deixe claro que a citação é só histórica.",
  "referencias-institucionais":
    "Mencione o CNCT e os marcos institucionais do IFPR (PDI, PPI, Regimento Geral ou Estatuto).",
  "legislacao-profissional-cnct":
    "Trate a legislação profissional que o CNCT indica (atribuições, registro no conselho).",
  "assistencia-estudantil-res-239":
    "Cite a Resolução CONSUP/IFPR nº 239/2025, a Política de Assistência Estudantil vigente, no lugar das revogadas.",
  "texto-dirigido-a-ia": "Remova o trecho antes de submeter o PPC.",
  "secoes-do-modelo":
    "Confira se as seções existem com outro título; se faltarem, inclua-as conforme o modelo de PPC da PROENS.",
};

/* ============================================================ fontes */

function fonteLegivel(link: Fonte, registro: Registro, base: BaseRevisaoPrevia): FonteLegivel | null {
  const norma = /^ifpr:\/\/norma\/([^#]+)(?:#(.+))?$/.exec(link);
  if (norma) {
    const [, id, dispositivo] = norma;
    const titulo = tituloDaNorma(registro, id!);
    return {
      rotulo: dispositivo ? `${titulo}, ${rotuloDispositivo(dispositivo)}` : titulo,
      url: base.urls[id!] ?? null,
      link,
    };
  }
  const cnct = /^ifpr:\/\/cnct\/(.+)$/.exec(link);
  if (cnct) {
    const curso = base.cncts.find((c) => c.slug === cnct[1]);
    return {
      rotulo: `Catálogo Nacional de Cursos Técnicos (CNCT)${curso ? `, ${curso.denominacao}` : ""}`,
      url: URL_CNCT,
      link,
    };
  }
  return null;
}

/**
 * As fontes legíveis, uma por norma: os dispositivos da mesma norma vão juntos ("Resolução CNE/CP
 * nº 2/2026, arts. 70 e 71"), e a norma citada inteira some quando também há dispositivo dela.
 */
export function agruparFontes(links: readonly Fonte[], registro: Registro, base: BaseRevisaoPrevia): FonteLegivel[] {
  const grupos = new Map<string, { primeira: FonteLegivel; titulo: string; dispositivos: string[] }>();
  for (const link of links) {
    const legivel = fonteLegivel(link, registro, base);
    if (!legivel) continue;
    const norma = /^ifpr:\/\/norma\/([^#]+)(?:#(.+))?$/.exec(link);
    const chaveGrupo = norma ? `norma:${norma[1]}` : `outro:${legivel.rotulo}`;
    const grupo = grupos.get(chaveGrupo) ?? {
      primeira: legivel,
      titulo: norma ? tituloDaNorma(registro, norma[1]!) : legivel.rotulo,
      dispositivos: [],
    };
    if (norma?.[2]) {
      const rotulo = rotuloDispositivo(norma[2]);
      if (!grupo.dispositivos.includes(rotulo)) grupo.dispositivos.push(rotulo);
    }
    grupos.set(chaveGrupo, grupo);
  }
  return [...grupos.values()].map(({ primeira, titulo, dispositivos }) => {
    if (!dispositivos.length) return { ...primeira, rotulo: primeira.rotulo };
    const soArtigos = dispositivos.every((d) => /^art\. [^,]+$/.test(d));
    const juntos =
      dispositivos.length === 1
        ? dispositivos[0]!
        : soArtigos
          ? `arts. ${dispositivos
              .map((d) => d.slice(5))
              .join(", ")
              .replace(/, ([^,]+)$/, " e $1")}`
          : dispositivos.join("; ");
    return { ...primeira, rotulo: `${titulo}, ${juntos}` };
  });
}

/* ============================================================ pendências */

const temaDaFicha = (ficha: string, base: BaseRevisaoPrevia): number => {
  const escopo = base.escopos?.[ficha];
  if (escopo) return ordemDoEscopo(escopo);
  return ordemDoTema(base.topicos.filter((t) => t.fichas.includes(ficha)).map((t) => t.id));
};

const escopoDaFicha = (ficha: string, base: BaseRevisaoPrevia): EscopoCriterio => {
  const escopo = base.escopos?.[ficha];
  if (escopo) return escopo.tipo;
  return temaDaFicha(ficha, base) === ORDEM_CRUZAMENTOS ? "transversal" : "local";
};

/** O título humano da ficha: o da base ou o do tema; nunca o código. */
export const tituloDaFicha = (ficha: string, base: BaseRevisaoPrevia): string =>
  base.fichas[ficha] ?? `Critério do tema "${tituloDoTema(temaDaFicha(ficha, base))}"`;

type ItemInterno = Omit<PendenciaRevisao, "dependeDoCurso">;

/** A fonte de um resultado da IA como link `ifpr://` (a base dá o rótulo legível). */
const linkDaFonte = (fonte: string, cnct: string | null): Fonte | null =>
  fonte.startsWith("cnct") ? (cnct ? linkCnct(cnct) : null) : linkNorma(fonte);

/**
 * O estado da lista para um resultado da IA, ou nulo quando não há pendência.
 *
 * No critério conservador (sem `tipoAchado`), NAO_ATENDE com confiança abaixo de 0,6 vira "a conferir".
 * No critério `ausencia`, a ausência numa seção presente e a contradição já vêm com o trecho conferido
 * na seção do critério (a prova do achado): a confiança não as rebaixa. O de mérito segue o limiar.
 * `revisaoHumana` (decidida pelo código: a triagem achou texto dirigido a IA) nunca rebaixa um
 * NAO_ATENDE, porque o risco da injeção é empurrar para ATENDE; ela segura o ATENDE com lacunas.
 */
export function estadoDaIa(r: ResultadoFichaIa): "nao_atende" | "a_conferir" | null {
  if (r.estado === "FALHOU" || r.estado === "a_conferir") return "a_conferir";
  if (r.estado === "nao_atende") {
    if (r.tipoAchado === "ausencia_em_secao_presente" || r.tipoAchado === "contradicao") return "nao_atende";
    return r.confianca >= 0.6 ? "nao_atende" : "a_conferir";
  }
  if (r.revisaoHumana && r.lacunas.length) return "a_conferir";
  return null;
}

const ponto = (texto: string) => (/[.!?]$/.test(texto.trim()) ? texto.trim() : `${texto.trim()}.`);

/**
 * Onde está um trecho citado pela IA: a seção da linha do Markdown que contém o maior pedaço contínuo
 * dele (entre reticências), normalizado como na conferência. Nulo se o trecho não tem a forma
 * conferível ou não se acha.
 */
export function localizadorDeSecoes(markdown: string, secoes: readonly SecaoPpc[]): (trecho: string) => string | null {
  const localizar = localizadorDeLinhas(markdown, secoes);
  return (trecho) => {
    const linhas = localizar(trecho, null);
    if (linhas === null) return null;
    const linha = linhas.inicio;
    let achada: SecaoPpc | null = null;
    for (const secao of secoes) if (secao.linhaInicio <= linha && linha <= secao.linhaFim) achada = secao;
    return achada?.titulo ?? null;
  };
}

function itensDaIa(
  ia: EntradaIa,
  registro: Registro,
  base: BaseRevisaoPrevia,
  cnct: string | null,
  secaoDe: (trecho: string) => string | null,
  secaoInteiraDe: (ficha: string) => string | null = () => null,
): ItemInterno[] {
  const itens: ItemInterno[] = [];
  for (const r of ia.resultados) {
    const estado = estadoDaIa(r);
    if (!estado) continue;
    const ordemTema = temaDaFicha(r.ficha, base);
    const tituloDaIa = (r.titulo ?? "").trim().length <= LIMITES_RESPOSTA.titulo ? (r.titulo ?? "").trim() : "";
    const texto =
      r.estado === "FALHOU"
        ? {
            titulo: `Não foi possível conferir este critério com a IA (${r.motivoFalha ?? "resposta fora do formato"}).`,
            explicacao: `Confira na leitura: ${tituloDaFicha(r.ficha, base)}.`,
            faltas: [],
            naoVisto: [],
          }
        : {
            ...(tituloDaIa === ""
              ? tituloEExplicacao(ponto(r.justificativa))
              : { titulo: ponto(tituloDaIa), explicacao: ponto(r.justificativa) }),
            faltas: r.lacunas.map((l) => l.replace(/[.;]\s*$/, "")),
            naoVisto: (r.naoVisto ?? []).map((n) => n.trim().replace(/[.;]\s*$/, "")).filter(Boolean),
          };
    const brutas: readonly EvidenciaIa[] = r.evidencias ?? r.trechos.map((trecho) => ({ trecho }));
    const evidencias: EvidenciaPendencia[] = [];
    for (const e of brutas) {
      const limpo = comoNoDocumento(e.trecho);
      if (!limpo) continue;
      const papel = e.papel?.trim();
      evidencias.push({
        secao: secaoDe(e.trecho),
        trecho: limpo,
        ...(papel ? { papel } : {}),
      });
    }
    const secaoAlvo = evidencias.length === 0 && r.estado !== "FALHOU" ? secaoInteiraDe(r.ficha) : null;
    itens.push({
      ficha: r.ficha,
      tituloFicha: tituloDaFicha(r.ficha, base),
      tema: tituloDoTema(ordemTema),
      ordemTema,
      escopo: escopoDaFicha(r.ficha, base),
      estado,
      ...texto,
      oQueFazer: r.oQueFazer.trim() ? ponto(r.oQueFazer) : "Confira o critério no PPC.",
      evidencias,
      secaoAlvo,
      fontes: agruparFontes(
        r.fontes.map((f) => linkDaFonte(f, cnct)).filter((f): f is Fonte => f !== null),
        registro,
        base,
      ),
      tambemEm: [],
      origem: "ia",
    });
  }
  return itens;
}

const ESTADO_CRITERIO_IA: Record<ResultadoFichaIa["estado"], CriterioConferido["estado"]> = {
  atende: "atende",
  nao_atende: "nao_atende",
  a_conferir: "a_conferir",
  nao_se_aplica: "nao_se_aplica",
  FALHOU: "a_conferir",
};

/**
 * A mensagem do verificador para quem lê na tela: os dispositivos citados como ID (`art70`,
 * `art29-par2`) por extenso, e a transição e a orientação sobre a data do PPC em linhas próprias.
 */
export const legivel = (mensagem: string) =>
  mensagem
    .replace(/, ((?:art|anexo)\d[0-9a-z-]*)\)/gi, (_, dispositivo: string) => `, ${rotuloDispositivo(dispositivo)})`)
    .replace(/ Registrado aqui; a pendência é da [a-z0-9-]+\./g, "")
    .replace(/ (Regras de transição: )/, "\n$1")
    .replace(/ (Se o PPC foi elaborado antes de a nova norma)/, "\n$1");

function itensDaPreConferencia(resultado: PreConferencia, registro: Registro, base: BaseRevisaoPrevia): ItemInterno[] {
  const fontes = (links: readonly Fonte[]) => agruparFontes(links, registro, base);
  const dadosDaFicha = (ficha: string) => {
    const ordemTema = temaDaFicha(ficha, base);
    return {
      ficha,
      tituloFicha: tituloDaFicha(ficha, base),
      tema: tituloDoTema(ordemTema),
      ordemTema,
      escopo: escopoDaFicha(ficha, base),
      oQueFazer: O_QUE_FAZER[ficha] ?? "Confira o critério no PPC.",
    };
  };
  const itens: ItemInterno[] = resultado.triagem.map((achado) => ({
    ficha: "TRIAGEM",
    tituloFicha: achado.regra === "texto-dirigido-a-ia" ? "Texto dirigido a IA" : "Seções do modelo",
    tema: tituloDoTema(ORDEM_ANTES_DE_COMECAR),
    ordemTema: ORDEM_ANTES_DE_COMECAR,
    escopo: "local" as const,
    estado: achado.estado,
    ...tituloEExplicacao(achado.mensagem.replace(/ Remova antes de submeter\.$/, "")),
    faltas: [],
    naoVisto: [],
    oQueFazer: O_QUE_FAZER[achado.regra]!,
    evidencias: achado.trechos
      .map((t) => ({ secao: t.secao, trecho: comoNoDocumento(t.texto) }))
      .filter((e) => Boolean(e.trecho)),
    secaoAlvo: null,
    fontes: [],
    tambemEm: [],
    origem: "codigo" as const,
  }));
  for (const item of agruparApontamentos(resultado.fichas)) {
    itens.push({
      ...dadosDaFicha(item.ficha),
      estado: item.estado,
      ...tituloEExplicacao(legivel(item.mensagem)),
      faltas: [],
      naoVisto: [],
      evidencias: item.evidencias,
      secaoAlvo: null,
      fontes: fontes(item.fontes),
      tambemEm: item.fichas.slice(1).map((ficha) => ({ ficha, titulo: tituloDaFicha(ficha, base) })),
      origem: "codigo",
    });
  }
  for (const ficha of resultado.fichas)
    if (
      !ficha.apontamentos.length &&
      (ficha.estado === "a_conferir" || ficha.estado === "nao_atende") &&
      ficha.mensagem
    )
      itens.push({
        ...dadosDaFicha(ficha.ficha),
        estado: ficha.estado,
        ...tituloEExplicacao(legivel(ficha.mensagem)),
        faltas: [],
        naoVisto: [],
        evidencias: [],
        secaoAlvo: null,
        fontes: fontes(ficha.fontes),
        tambemEm: [],
        origem: "codigo",
      });
  return itens.sort((a, b) => a.ordemTema - b.ordemTema);
}

/**
 * A régua da revisão: todas as fichas da base, na ordem dos temas (e, dentro do tema, na da base), com a
 * decisão do código, a da IA ou `nao_lido`.
 */
function todosOsCriterios(
  resultado: PreConferencia,
  ia: EntradaIa | undefined,
  base: BaseRevisaoPrevia,
): CriterioConferido[] {
  const criterio = (
    ficha: string,
    estado: CriterioConferido["estado"],
    mensagem: string,
    origem: "codigo" | "ia",
    escalarParaIa?: readonly MotivoEscalonamento[],
  ): CriterioConferido => {
    const ordemTema = temaDaFicha(ficha, base);
    return {
      ficha,
      titulo: tituloDaFicha(ficha, base),
      tema: tituloDoTema(ordemTema),
      ordemTema,
      escopo: escopoDaFicha(ficha, base),
      estado,
      mensagem,
      origem,
      ...(escalarParaIa?.length ? { escalarParaIa: [...escalarParaIa] } : {}),
    };
  };
  const decididos = new Map<string, CriterioConferido>();
  for (const ficha of resultado.fichas)
    decididos.set(ficha.ficha, criterio(ficha.ficha, ficha.estado, ficha.mensagem, "codigo", ficha.escalarParaIa));
  for (const r of ia?.resultados ?? []) {
    if (decididos.has(r.ficha) && (r.estado === "a_conferir" || r.estado === "FALHOU")) continue;
    decididos.set(
      r.ficha,
      criterio(
        r.ficha,
        ESTADO_CRITERIO_IA[r.estado],
        r.estado === "FALHOU" ? `Não conferido: ${r.motivoFalha ?? ""}` : r.justificativa,
        "ia",
      ),
    );
  }
  const fichas = [...new Set([...Object.keys(base.fichas), ...decididos.keys()])];
  return fichas
    .map((ficha) => decididos.get(ficha) ?? criterio(ficha, "nao_lido", "", "ia"))
    .sort((a, b) => a.ordemTema - b.ordemTema);
}

type Montagem = {
  itens: ItemInterno[];
  criterios: CriterioConferido[];
  conferidos: number;
  conferidosIa: number;
  paraConferirIa: number;
  foraDaRevisao: string[];
  totalCriterios: number;
  leituraIa: LeituraIa;
};

/** Os resultados da IA só das fichas que a base ainda tem. */
function iaDasFichasDaBase(ia: EntradaIa | undefined, base: Pick<BaseRevisaoPrevia, "fichas">) {
  if (ia === undefined) return undefined;
  const existe = (ficha: string) => Object.hasOwn(base.fichas, ficha);
  return { ...ia, resultados: ia.resultados.filter((r) => existe(r.ficha)), fora: ia.fora.filter(existe) };
}

function montarResultado(
  preConferencia: PreConferencia,
  iaGuardada: EntradaIa | undefined,
  base: BaseRevisaoPrevia,
  entrada: { markdown: string; cnct: string | null; registro?: Registro },
): Montagem {
  const ia = iaDasFichasDaBase(iaGuardada, base);
  const registro = entrada.registro ?? new Registro(base.normas);
  const secaoDe = localizadorDeSecoes(entrada.markdown, preConferencia.secoes);
  const ementario = secaoDoEmentario(entrada.markdown, preConferencia.secoes)?.titulo ?? null;
  const secaoInteiraDe = (ficha: string) => {
    const escopo = base.escopos?.[ficha];
    if (escopo) return soDoEmentario(escopo) ? ementario : null;
    const topicos = base.topicos.filter((t) => t.fichas.includes(ficha)).map((t) => t.id);
    return topicos.length > 0 && topicos.every((t) => t === "ementario") ? ementario : null;
  };
  const vistos = new Set<string>();
  const fichasHibridas = new Set(preConferencia.fichas.map((f) => f.ficha));
  const decididos = (ia?.resultados ?? []).filter((r) => r.estado !== "a_conferir" && r.estado !== "FALHOU");
  const fichasDecididasIa = new Set(decididos.map((r) => r.ficha));
  const itens = [
    ...itensDaPreConferencia(preConferencia, registro, base).filter((item) => !fichasDecididasIa.has(item.ficha)),
    ...(ia
      ? itensDaIa(ia, registro, base, entrada.cnct, secaoDe, secaoInteiraDe).filter(
          (item) => !(fichasHibridas.has(item.ficha) && !fichasDecididasIa.has(item.ficha)),
        )
      : []),
  ]
    .filter((item) => {
      const igual = JSON.stringify([item.ficha, textoDaPendencia(item), item.evidencias.map((e) => e.trecho)]);
      if (vistos.has(igual)) return false;
      vistos.add(igual);
      return true;
    })
    .sort((a, b) => a.ordemTema - b.ordemTema);
  const criterios = todosOsCriterios(preConferencia, ia, base);
  return {
    itens,
    criterios,
    conferidos: preConferencia.fichas.filter((f) => !fichasDecididasIa.has(f.ficha)).length,
    conferidosIa: decididos.length,
    paraConferirIa: (ia?.resultados.length ?? 0) - decididos.length,
    foraDaRevisao: (ia?.fora ?? []).map((f) => tituloDaFicha(f, base)),
    totalCriterios: criterios.length,
    leituraIa: leituraDaIa(ia),
  };
}

/**
 * A revisão de um PPC já convertido em Markdown: o curso (escolhido ou identificado no texto), a
 * pré-conferência, as pendências do código e da IA sem repetição (preservando todas as evidências),
 * a régua e as contagens.
 */
export function revisarMarkdown(
  markdown: string,
  base: BaseRevisaoPrevia,
  opcoes: OpcoesRevisaoPrevia = {},
): RevisaoDoTexto {
  opcoes.aoEtapa?.("identificando");
  const comum = opcoes.verificacao ?? verificacaoDaBase(base);
  const noDocumento = identificarCurso(markdown, base.cncts);
  const cnct = opcoes.cnct ? (base.cncts.find((c) => c.slug === opcoes.cnct) ?? null) : noDocumento.cnct;
  const forma = opcoes.forma ?? noDocumento.forma;
  const curso: CursoIdentificado = {
    cnct: cnct ? { slug: cnct.slug, denominacao: cnct.denominacao } : null,
    forma,
    origem: opcoes.cnct || opcoes.forma ? "pessoa" : "documento",
  };
  opcoes.aoEtapa?.("conferindo");
  const resultado = preConferir(markdown, { cnct, forma: forma ?? "", ...comum });
  const montagem = montarResultado(resultado, opcoes.ia, base, {
    markdown,
    cnct: cnct?.slug ?? null,
    registro: comum.registro,
  });
  return {
    curso,
    pendencias: montagem.itens.map((item) => ({
      ...item,
      dependeDoCurso: cnct === null && FICHAS_DO_CURSO.has(item.ficha),
    })),
    criterios: montagem.criterios,
    conferidos: montagem.conferidos,
    conferidosIa: montagem.conferidosIa,
    paraConferirIa: montagem.paraConferirIa,
    foraDaRevisao: montagem.foraDaRevisao,
    totalCriterios: montagem.totalCriterios,
    leituraIa: montagem.leituraIa,
    dataBase: base.dataBase,
    linhasTextoParaIa: resultado.triagem
      .filter((a) => a.regra === "texto-dirigido-a-ia")
      .flatMap((a) => a.trechos.map((t) => t.linha)),
  };
}

/**
 * Converte um `.docx` em Markdown (`converterPpc`) e executa `revisarMarkdown`.
 * Lança `ErroDocx` (mensagem em português) para arquivo inválido.
 */
export function revisarDocx(
  bytes: Uint8Array,
  nomeDoArquivo: string,
  base: BaseRevisaoPrevia,
  opcoes: OpcoesRevisaoPrevia = {},
): RevisaoPrevia {
  const conversao = converterPpc(bytes, nomeDoArquivo);
  const revisado = revisarMarkdown(conversao.markdown, base, opcoes);
  return {
    ...revisado,
    markdown: conversao.markdown,
    dadosConversao: {
      matriz: conversao.matrizEstruturada,
      representacaoGrafica: resumoRepresentacaoGrafica(conversao.representacaoGrafica),
    },
  };
}
