/**
 * Revisão com IA (M1.11, etapa 4): as partes do PPC que o código extrai pela estrutura, e não por
 * termos, para os pedidos: o quadro de identificação, a matriz em TSV e o índice do ementário.
 *
 * Vieram do diagnóstico do teste real: no PPC de Enfermagem (Curitiba), o quadro de identificação é
 * uma série de seções curtas em que o rótulo está no título (`1.1.5 Modalidade` → "Presencial"), e o
 * recorte por termos não as pegava; a matriz chegava cortada; o ementário, só com três componentes.
 * Tudo aqui é "derivado pelo código": o pedido diz isso, e a IA confere no texto.
 */
import type { Registro } from "@simplifica-if/kb/normas/registro";
import { extrairCitacoes } from "@simplifica-if/kb/normas/resolver";
import { STATUS_VIGENCIA, type StatusVigencia } from "@simplifica-if/kb/normas/vigencia";
import { ehSecaoMistaConcepcaoMetodologia, type OrigemTipo, TAXONOMIAS } from "@simplifica-if/kb/ppcs/secoes";
import type { EscopoFicha, EstruturaPpc as NomeEstruturaPpc } from "@simplifica-if/kb/revisao-ppc/constantes";
import type { RepresentacaoGraficaResumo } from "../conversao-docx/figura.ts";
import type { MatrizEstruturadaPpc } from "../conversao-docx/matriz.ts";
import { SECOES_ESPERADAS } from "../pre-conferencia.ts";
import { citacaoSegura, tituloDaNorma } from "../verificadores/comum.ts";
import type { ConsultaVigencia } from "../verificadores/vigencia.ts";
import type { RecorteFicha } from "./pedido.ts";
import { dobrar, type SecaoTexto } from "./plano.ts";

/** Tipos de seção do quadro de identificação (taxonomia `tecnico` do `kb`). */
export const TIPOS_QUADRO = new Set([
  "identificacao",
  "formato_oferta",
  "carga_horaria",
  "prazo_integralizacao",
  "requisitos_acesso",
]);

const LIMITE_CAMPO_QUADRO = 450;
export const LIMITE_QUADRO = 3500;
export const LIMITE_MATRIZ = 12_000;
export const LIMITE_EMENTARIO = 10_000;

const limparCelula = (c: string) =>
  c
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/\*\*|__|`/g, "")
    .replace(/\s+/g, " ")
    .trim();

const celulas = (linha: string) => linha.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map(limparCelula);
const ehSeparador = (linha: string) => /^\|?[\s:|-]+\|?\s*$/.test(linha) && linha.includes("-");

/** Formata uma seção do quadro de identificação (corpo limpo, corte por campo e linha do pedido). */
function formatarSecaoDoQuadro(s: SecaoTexto & { tipo: string }) {
  const corpo = s.texto
    .split("\n")
    .filter((l) => !ehSeparador(l))
    .map((l) => (l.startsWith("|") ? celulas(l).filter(Boolean).join(" · ") : limparCelula(l)))
    .filter(Boolean)
    .join(" ");
  const titulo = limparCelula(s.titulo);
  const cortado = corpo.length > LIMITE_CAMPO_QUADRO;
  const valorCurto = cortado ? `${corpo.slice(0, LIMITE_CAMPO_QUADRO)} […]` : corpo;
  const linha = `- ${titulo}: ${valorCurto || "(vazio)"}`;
  return { titulo, corpo, cortado, linha };
}

/**
 * O quadro de identificação: cada seção dos tipos do quadro como "título: valor", curto, mais os fatos
 * que o `kb` extraiu (carga horária total, estágio), até `LIMITE_QUADRO`.
 */
export function quadroDeIdentificacao(
  secoes: readonly (SecaoTexto & { tipo: string })[],
  fatos: readonly { fato: string; valor: string }[] = [],
): { texto: string; inteiras: Set<number> } {
  const linhas: string[] = [];
  const inteiras = new Set<number>();
  let tamanho = 0;
  for (const s of secoes) {
    if (!TIPOS_QUADRO.has(s.tipo)) continue;
    const { cortado, linha } = formatarSecaoDoQuadro(s);
    if (tamanho + linha.length > LIMITE_QUADRO) break;
    linhas.push(linha);
    tamanho += linha.length;
    // Só a seção que coube inteira sai dos recortes; a cortada continua disponível para eles.
    if (!cortado) inteiras.add(s.linhaInicio);
  }
  for (const f of fatos) linhas.push(`- (extraído pelo código) ${f.fato}: ${f.valor}`);
  return { texto: linhas.join("\n"), inteiras };
}

const NUMERO = /^\d+([.,]\d+)?\s*(h|horas|ha)?$/i;
const CABECALHO = /^(total|subtotal|componentes? curricular|carga hor|disciplina|m[oó]dulo|semestre|per[ií]odo|ano)\b/i;

/** As linhas de tabela das seções de matriz (ou, sem elas, das de organização curricular), com a origem. */
function origemELinhasDaMatriz(secoes: readonly (SecaoTexto & { tipo: string })[]): {
  readonly origem: "matriz_curricular" | "organizacao_curricular" | null;
  readonly linhaInicio: number | null;
  readonly linhas: string[];
} {
  const de = (tipo: "matriz_curricular" | "organizacao_curricular") => {
    const correspondentes = secoes.filter((s) => s.tipo === tipo);
    const linhas: string[] = [];
    let primeiraLinha: number | null = null;
    for (const s of correspondentes) {
      const daSecao = s.texto.split("\n").filter((l) => l.trim().startsWith("|"));
      if (daSecao.length > 0 && primeiraLinha === null) primeiraLinha = s.linhaInicio;
      linhas.push(...daSecao);
    }
    return { linhaInicio: primeiraLinha, linhas };
  };
  const matriz = de("matriz_curricular");
  if (matriz.linhas.length > 0) return { origem: "matriz_curricular", ...matriz };
  const org = de("organizacao_curricular");
  if (org.linhas.length > 0) return { origem: "organizacao_curricular", ...org };
  const secaoVazia = secoes.find((s) => s.tipo === "matriz_curricular");
  return { origem: null, linhaInicio: secaoVazia?.linhaInicio ?? null, linhas: [] };
}

/** As linhas de tabela das seções de matriz (ou, sem elas, das de organização curricular). */
function linhasDaMatriz(secoes: readonly (SecaoTexto & { tipo: string })[]): string[] {
  return origemELinhasDaMatriz(secoes).linhas;
}

/** A matriz em TSV (mais barata em tokens que a tabela GFM), sem colunas vazias, até `LIMITE_MATRIZ`. */
export function matrizEmTsv(secoes: readonly (SecaoTexto & { tipo: string })[]): string {
  const saida: string[] = [];
  let tamanho = 0;
  let anterior = "";
  for (const linha of linhasDaMatriz(secoes)) {
    if (ehSeparador(linha)) continue;
    const tsv = celulas(linha).filter(Boolean).join("\t");
    if (!tsv || tsv === anterior) continue;
    anterior = tsv;
    if (tamanho + tsv.length > LIMITE_MATRIZ) {
      saida.push("[… matriz encurtada pelo Simplifica IF …]");
      break;
    }
    saida.push(tsv);
    tamanho += tsv.length + 1;
  }
  return saida.join("\n");
}

/** Os nomes dos componentes da matriz (linhas com número e um texto que não é cabeçalho). */
export function componentesDaMatriz(secoes: readonly (SecaoTexto & { tipo: string })[]): string[] {
  const nomes = new Set<string>();
  for (const linha of linhasDaMatriz(secoes)) {
    if (ehSeparador(linha)) continue;
    const cs = celulas(linha).filter(Boolean);
    if (!cs.some((c) => NUMERO.test(c))) continue;
    const texto = cs.filter((c) => !NUMERO.test(c) && /[a-zà-ú]{4}/i.test(c) && !CABECALHO.test(c));
    const nome = texto.sort((a, b) => b.length - a.length)[0];
    if (nome && nome.length <= 120) nomes.add(nome);
  }
  return [...nomes];
}

/** O rótulo do componente, inclusive com o negrito fechado antes dos dois-pontos ("**Componente Curricular**:"). */
const COMPONENTE =
  /^[|#*\s_]*(?:componente[*_\s]+(?:curricular|obrigat[oó]ri[oa]|optativ[oa])|unidade[*_\s]+curricular|eixo[*_\s]+curricular|disciplina)[*_\s]*:\s*(.+)$/i;
/** O rótulo do componente sem o nome, em qualquer lugar do texto: o componente que o tem não se separou. Não vale "Objetivos do Componente Curricular:". */
const COMPONENTE_NO_TEXTO = /(?<!\b[Dd][Oo][*_\s]+)componente[*_\s]+curricular[*_\s]*:/i;
const EMENTA = /^[|#*\s_]*ementa\b/i;
const ROTULO_EMENTA = /^[|#*\s_]*ementa[*_\s]*:?/i;
const BASICA = /^[|#*\s_]*bibliografia b[aá]sica/i;
const COMPLEMENTAR = /^[|#*\s_]*bibliografia complementar/i;
/** Metadados do componente, que a matriz já traz: não encerram a ementa, e a linha sai dos recortes. */
const METADADO = /^[|#*\s_]*(carga hor|per[ií]odo|m[oó]dulo|semestre|ano)\b/i;
/**
 * O cabeçalho do cartão de um componente ("Curso:", "Eixo Tecnológico:", "Área:"): encerra a parte em
 * curso (a lista de referências do componente anterior), e a linha sai dos recortes.
 */
const CABECALHO_DO_CARTAO =
  /^[|#*\s_]*(?:(?:curso|eixo(?: tecnol[oó]gico)?|[aá]rea(?: do conhecimento)?|n[ií]vel|forma de oferta|modalidade)[*_\s]*:|\*\*curso\*\*\s*\|)/i;
/** "**Curso** Tecnologia em …": o título do cartão em parágrafo (com maiúscula: "**Curso** de Direito" é uma referência). */
const CURSO_EM_NEGRITO = /^[|#*\s_]*\*\*Curso\*\*\s*[A-ZÀ-Ý]/;
const ehCabecalhoDoCartao = (linha: string) => CABECALHO_DO_CARTAO.test(linha) || CURSO_EM_NEGRITO.test(linha);
/**
 * O cabeçalho do câmpus ("Campus Avançado Arapongas do IFPR"), no cartão ou no alto da página do PDF:
 * não é referência, mas também não encerra a lista (no PDF, ela continua depois da quebra de página).
 */
const CABECALHO_DO_CAMPUS = /^[|#*\s_]*(?:c[aâ]mpus\b[^.:]{0,80}\bifpr\b|instituto federal do paran[aá])/i;
/** Outros rótulos curtos ("Pré-requisito: nenhum"): não encerram a ementa, e a linha fica nos recortes. */
const OUTRO_ROTULO = /^[|#*\s_]*(objetivo|pr[eé]-requisito)\b/i;
/**
 * Partes do componente que não são a ementa nem as referências (objetivos, metodologia, conteúdos): o
 * rótulo sozinho na linha, ou seguido de dois-pontos, encerra a ementa.
 */
const FIM_DA_EMENTA =
  /^[|#*\s_]*(objetivos?(\s+(gerais?|espec[ií]ficos?))?(\s+d[oa]s?\s+(componente|unidade)[*_\s]+curricular)?|metodologia|avalia[cç][aã]o|compet[eê]ncias|habilidades|conte[uú]dos?(\s+program[aá]ticos?)?|bases tecnol[oó]gicas)[*_\s]*(:|\|?\s*$)/i;

export type ComponenteDoEmentario = {
  nome: string;
  /** A ementa inteira, com as linhas juntas por espaço; vazia quando o código não a achou. */
  ementa: string;
  /**
   * A ementa como está no PPC, uma linha por parágrafo ou `<br>` da célula: o ementário inteiro a mostra
   * assim, para que um trecho copiado dele não atravesse uma quebra que o documento tem.
   */
  ementaLinhas: string[];
  /**
   * As referências, uma por item do PPC (a linha ou o `<br>` da célula), sem a marca de lista; a linha
   * que continua a anterior (o resto do título, o ISBN) vai junto dela.
   */
  basicas: string[];
  complementares: string[];
  /**
   * As linhas do Markdown (desde 1) que o componente extraído representa inteiras: o nome, a ementa, as
   * referências, os metadados que a matriz traz e os separadores de tabela. Quando o ementário vai no
   * comum do bloco, os recortes as deixam de fora; as de objetivos e outras partes ficam.
   */
  linhas: number[];
  /** A linha (desde 1) do rótulo do componente, com ou sem a linha em `linhas`. */
  linha: number;
  /**
   * `false` quando a leitura achou sinal de que o componente engoliu outro (um segundo rótulo de ementa,
   * o rótulo de componente no meio do texto): ele não vai no ementário inteiro.
   */
  separado: boolean;
  /** `true` quando o nome é o título que antecede a ementa, sem rótulo de componente (a leitura por títulos). */
  deTitulo?: true;
};

/** O `<br>` antes dos dois-pontos do rótulo ("**Componente Curricular**<br>: X") não separa o rótulo do nome. */
const BR_ANTES_DOS_DOIS_PONTOS = /<br\s*\/?>(?=[*_\s]*:)/gi;
/** Nem o `<br>` depois deles ("**COMPONENTE CURRICULAR**:<br>Arte I"). */
const BR_DEPOIS_DO_ROTULO = /((?:componente curricular|unidade curricular|disciplina)[*_\s]*:[*_\s]*)<br\s*\/?>/gi;
const BR = /<br\s*\/?>/i;
/** O rótulo das referências partido pela célula ("**Bibliografia**<br>**Complementar**", "|**Bibliografia**|**Básica**|"). */
const BR_NO_ROTULO_DA_BIBLIOGRAFIA = /(bibliografia)[*_\s]*(?:<br\s*\/?>|\|)[*_\s]*(b[aá]sica|complementar)/gi;
/** O rótulo do componente sozinho na linha ("## COMPONENTE CURRICULAR:"): o nome vem na linha seguinte. */
const ROTULO_SOLTO = /^[#*\s_]*(?:componente[*_\s]+curricular|unidade[*_\s]+curricular|disciplina)[*_\s]*:[*_\s]*$/i;

/**
 * O cartão que rotula o componente só por "Componente:" ("Campus X do IFPR Curso: … Eixo Tecnológico: …
 * Componente: Língua Portuguesa I Carga Horária: …"): o "Componente:" depois do "Curso:" da mesma linha e
 * sem "Componente Curricular" nela. A coluna "Componente: 7º período" de um cartão que já tem o rótulo inteiro não conta.
 */
const COMPONENTE_DO_CARTAO = /(?<=\b[Cc]urso[*_\s]*:.*[^\s*_][\s*_]*)\bComponente([*_\s]*:)/g;

/** O rótulo partido em duas células ("|COMPONENTE CURRICULAR|:|"): o nome vem na primeira célula da linha seguinte. */
const ROTULO_EM_CELULAS = /^\|\s*(?:componente|unidade)[*_\s]+curricular[*_\s]*\|\s*:\s*\|?\s*$/i;

/** "EMENTA" antes do rótulo do componente, na mesma linha ("**EMENTA** COMPONENTE CURRICULAR: X"): o título do cartão, não a ementa dele. */
const EMENTA_ANTES_DO_COMPONENTE = /^[|#*\s_]*ementa[*_\s]*(?=(?:componente|unidade) curricular)/i;
/** O título "## EMENTA" sozinho na linha, que antecede o cartão do componente (a ementa vem depois do rótulo dele). */
const EMENTA_SOLTA = /^[|#*\s_]*ementa[*_\s:]*\|?\s*$/i;
const ABRE_COMPONENTE = /^[|#*\s_]*(?:componente|unidade)[*_\s]+curricular/i;

/** O rótulo na célula (ou na linha), sem dois-pontos e com o nome depois dele, se houver: "COMPONENTE CURRICULAR QUÍMICA GERAL I". */
const ROTULO_SEM_DOIS_PONTOS = /^(?:componente|unidade)\s*curricular(?:\s+(\S.*))?$/i;
/** O qualificador entre o rótulo e os dois-pontos ("Componente Curricular Optativo (Possibilidades de oferta): Nome"). */
const QUALIFICADOR = /^((?:\(|optativ[oa]|obrigat[oó]ri[oa]|eletiv[oa])[^:]{0,60}):\s*(\S.*)$/i;
const semQualificador = (nome: string) => QUALIFICADOR.exec(nome)?.[2] ?? nome;
/** O que o nome achado depois do rótulo não pode ser: o cabeçalho de uma tabela ("Carga horária", "Período"). */
const NAO_E_NOME =
  /^(?:carga|per[ií]odo|h\/a|ch\b|sem\b|total|c[oó]digo|aulas?\b|n[ºo°]|pr[eé]-requisito|ementa|bibliografia)/i;
const CONECTIVO_NO_FIM = /\s(?:d[aeo]s?|e|em|para|a|o|à|com|por)$/i;
/** Quantas linhas depois do rótulo a "Ementa" do cartão pode vir. */
const JANELA_DA_EMENTA = 14;

/**
 * A "Ementa" do cartão vem logo depois do rótulo sem dois-pontos, antes de outro rótulo de componente: o que o
 * distingue do cabeçalho de uma tabela ("Componente Curricular | H/A | CH") e do cartão de extensão, que não têm ementa.
 */
function ementaAdiante(linhas: readonly string[], i: number): boolean {
  let primeira = true;
  for (let j = i + 1; j < Math.min(linhas.length, i + 1 + JANELA_DA_EMENTA); j++) {
    const l = linhas[j]!;
    // O título logo depois do rótulo sozinho é o nome ("## COMPONENTE CURRICULAR" e "## PROJETO DE EXTENSÃO I").
    const eraPrimeira = primeira && Boolean(l.trim());
    if (eraPrimeira) primeira = false;
    if (
      ABRE_COMPONENTE.test(l) ||
      COMPONENTE_NO_TEXTO.test(l) ||
      ROTULO_SEM_DOIS_PONTOS.test(celulas(l).find(Boolean) ?? "")
    )
      return false;
    if (EMENTA.test(l)) return true;
    // O título de outra seção ("## 12. EMENTAS") encerra o cartão; só os títulos dos dados do cartão ("## Carga horária em extensão") não.
    if (
      !eraPrimeira &&
      /^#{1,6}\s/.test(l) &&
      !METADADO.test(l.replace(/^#+\s*/, "")) &&
      !/carga hor|aulas|pr[eé]-requisit/i.test(l)
    )
      return false;
  }
  return false;
}

/**
 * O rótulo do componente sem dois-pontos numa tabela, com o nome na célula seguinte ("|**Unidade
 * Curricular**|**Nome**||"), depois de `<br>` na mesma célula ou duplicado ("|**Componente
 * Curricular**|**Componente Curricular**|Anatomia I|Anatomia I||"): a linha reescrita com o rótulo e os dois-pontos.
 */
function rotuloEmCelulasSemDoisPontos(
  linhas: readonly string[],
  i: number,
): { texto: string; absorvida?: number } | null {
  const linha = linhas[i]!;
  if (!linha.trimStart().startsWith("|")) return null;
  const cs = celulas(linha);
  const k = cs.findIndex(Boolean);
  const partido = /^(?:componente|unidade)$/i.test(cs[k] ?? "") ? celulas(linhas[i + 1] ?? "") : [];
  if (partido.findIndex(Boolean) >= 0 && /^curricular$/i.test(partido.find(Boolean)!)) {
    // O rótulo partido em duas linhas da tabela ("|**COMPONENTE**|**FUNDAMENTOS DE CÁLCULO E**|" e "|**CURRICULAR**|**ÁLGEBRA**|").
    const pecas = [...cs.slice(k + 1), ...partido.slice(partido.findIndex(Boolean) + 1)].filter(Boolean);
    const nome = [...new Set(pecas)].join(" ");
    if (!nome || nome.length > 140 || !temTexto(nome) || NAO_E_NOME.test(nome)) return null;
    return { texto: `Componente Curricular: ${nome}`, absorvida: i + 1 };
  }
  const m = ROTULO_SEM_DOIS_PONTOS.exec(cs[k] ?? "");
  if (!m) return null;
  let nome = m[1] === undefined ? undefined : semQualificador(m[1]);
  if (!nome) {
    const pecas: string[] = [];
    for (const c of cs.slice(k + 1)) {
      if (!c) {
        if (pecas.length) break;
        continue;
      }
      if (ROTULO_SEM_DOIS_PONTOS.test(c) && !ROTULO_SEM_DOIS_PONTOS.exec(c)?.[1]) continue;
      if (pecas.at(-1) !== c) pecas.push(c);
    }
    nome = pecas.length > 1 && CONECTIVO_NO_FIM.test(pecas[0]!) ? `${pecas[0]} ${pecas[1]}` : pecas[0];
    if (!nome) {
      // O rótulo sozinho na linha, e o nome na primeira célula com texto da linha seguinte ("||Corpo, Gênero e o Cuidado||").
      let j = i + 1;
      while (j < linhas.length && (!linhas[j]!.trim() || ehSeparador(linhas[j]!))) j++;
      const proxima = celulas(linhas[j] ?? "").find(Boolean);
      if (!proxima || j - i > 2 || proxima.length > 140 || !temTexto(proxima) || NAO_E_NOME.test(proxima)) return null;
      return { texto: `Componente Curricular: ${proxima}`, absorvida: j };
    }
  }
  if (!nome || nome.length > 140 || !temTexto(nome) || NAO_E_NOME.test(nome)) return null;
  return { texto: `Componente Curricular: ${nome}` };
}

/** O rótulo em negrito no parágrafo, sem dois-pontos ("**Componente Curricular** **Nome** **Aulas/semana:** 2 … **Ementa** Texto"). */
const ROTULO_NO_PARAGRAFO = /^[#>\s]*(\*\*)?\s*(?:componente|unidade)\s+curricular\b[*_\s]*(?![:*_\s]|$)(.*)$/i;
/** Sem negrito, o rótulo só vale com os dados do cartão na linha ("Componente Curricular Língua Portuguesa<br>Aulas/semana: 4<br>…"). */
const DADOS_DO_CARTAO = /\baulas\/semanal?\b|\bcarga hor[aá]ria\b/i;
const FIM_DO_NOME = /\s+(?:aulas\/semanal?|carga hor[aá]ria|per[ií]odo|c[oó]digo|pr[eé]-requisito|ementa)\b.*$/i;

const PERIODO_SOZINHO = /^[*_\s]*(?:\S+\s+)?(?:per[ií]odo|semestre|ano)[*_\s]*$/i;

function rotuloNoParagrafo(linha: string): string | null {
  if (linha.trimStart().startsWith("|")) return null;
  const partes = linha.split(BR);
  const normal = (p: string) => p.replace(/\s+/g, " ").trim();
  const k = partes.findIndex((p) => ROTULO_NO_PARAGRAFO.test(normal(p)));
  if (k < 0) return null;
  const m = ROTULO_NO_PARAGRAFO.exec(normal(partes[k]!))!;
  if (!m[1] && !DADOS_DO_CARTAO.test(linha)) return null;
  const resto = m[2]!
    .replace(/\*\*|__/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const nome = semQualificador(resto.replace(FIM_DO_NOME, "").trim());
  if (!nome || !/^[\p{L}\d(]/u.test(nome) || nome.length > 140 || !temTexto(nome) || NAO_E_NOME.test(nome)) return null;
  const ementa = partes.length === 1 ? /\bementa[\s:]+(\S.*)$/i.exec(resto)?.[1] : undefined;
  const rotulo = `Componente Curricular: ${nome}${ementa ? ` Ementa: ${ementa}` : ""}`;
  // O título do período colado antes do rótulo ("TERCEIRO PERÍODO<br>Componente Curricular …") não é referência do componente anterior.
  const antes = partes.slice(0, k).filter((p) => !PERIODO_SOZINHO.test(p));
  return [...antes, rotulo, ...partes.slice(k + 1)].join("<br>");
}

const ROTULO_SOLTO_SEM_DOIS_PONTOS = /^[#>*_\s]*(?:componente|unidade)\s*curricular[*_\s]*$/i;

/** O cartão do curso e da área seguido do nome do componente em itálico, sozinho ("|_Arquitetura e Organização de Computadores_||"). */
const NOME_EM_ITALICO = /^\|(?:\s*\|)*\s*_([^_|]*[^_|\s][^_|]*)_\s*(?:\|\s*)*$/;
const CURSO_DO_CARTAO = /\*\*\s*curso\s*:/i;
/** O mesmo cartão em parágrafo ("**Curso:** X **Área do Conhecimento:** Y _Algoritmos_ **Carga Horária:** 67h"). */
const NOME_EM_ITALICO_NO_PARAGRAFO =
  /(\*\*\s*curso\s*:.*?\*\*\s*[aá]rea do conhecimento\s*:\s*\*\*[^_]*?)_([^_]*[^_\s][^_]*)_(?=\s*\*\*\s*carga hor)/i;

/** O título de seção que abre o ementário ("6.2 – Ementas das UC´s"). */
const TITULO_QUE_ABRE = /^#{1,6}\s+.*\bement/i;
const TITULO_NUMERADO = /^#{1,6}\s+\d+(?:\.\d+)*(?:[.\s–-]|$)/;
const TITULO = /^#{1,6}\s+(\S.*)$/;
const NAO_E_TITULO_DE_COMPONENTE =
  /^(?:ementas?|bibliografias?|refer[eê]ncias|objetivos?|conte[uú]dos?|anexos?|meta|metodologia|avalia[cç][aã]o|justificativa|apresenta[cç][aã]o|introdu[cç][aã]o|carga hor)/i;
/** O texto que o título leva: o que vem logo abaixo é a ementa (com ou sem o rótulo "Ementa:"). */
const LIMITE_DO_TITULO = 100;

/**
 * Leitura por títulos: sem rótulo de componente, o título que antecede a ementa é o nome dele ("## Tecnologia
 * dos Materiais" e, logo abaixo, "Ementa: …"). Só vale na seção que se anuncia como ementário (o título dela
 * fala de ementa; a seguinte numerada a encerra), e o título precisa levar um parágrafo logo abaixo. O título
 * vira "Componente Curricular: Nome", e o parágrafo sem o rótulo "Ementa:" ganha o rótulo.
 */
function rotularTitulos(linhas: string[]): void {
  let naSecao = false;
  for (let i = 0; i < linhas.length; i++) {
    const l = linhas[i]!;
    if (!TITULO.test(l)) continue;
    if (TITULO_QUE_ABRE.test(l) && !TITULO.exec(l)![1]!.match(NAO_E_TITULO_DE_COMPONENTE)) {
      naSecao = true;
      continue;
    }
    if (!naSecao) continue;
    const titulo = TITULO.exec(l)![1]!
      .replace(/[*_]/g, "")
      .replace(/\s*:\s*$/, "")
      .trim();
    // "Curso: Técnico em Alimentos" e "Eixo Tecnológico: …" são o cabeçalho do cartão, não o nome do componente.
    if (TITULO_NUMERADO.test(l) || NAO_E_TITULO_DE_COMPONENTE.test(titulo) || titulo.includes(":")) {
      if (TITULO_NUMERADO.test(l)) naSecao = false;
      continue;
    }
    let j = i + 1;
    while (j < linhas.length && !linhas[j]!.trim()) j++;
    const corpo = linhas[j]?.trim() ?? "";
    if (j - i > 3 || !corpo || /^[#|>-]/.test(corpo) || titulo.length > LIMITE_DO_TITULO || !temTexto(titulo)) continue;
    if (!EMENTA.test(corpo) && corpo.length < 40) continue;
    linhas[i] = `Componente Curricular: ${titulo}`;
    if (!EMENTA.test(corpo)) linhas[j] = `Ementa: ${corpo}`;
  }
}

/**
 * As linhas do Markdown para a leitura do ementário: o rótulo do componente que está sozinho numa linha
 * ("## COMPONENTE CURRICULAR:") leva o nome da próxima linha com texto, que o PDF convertido põe depois
 * de uma linha em branco. A linha do nome fica vazia e é `absorvida`: continua sendo do componente nos recortes.
 * O "Componente:" do cartão de câmpus e curso vale como "Componente Curricular:".
 */
function linhasDoEmentario(markdown: string, porTitulos = false): { linhas: string[]; absorvidas: Set<number> } {
  const linhas = markdown.split("\n");
  const absorvidas = new Set<number>();
  if (porTitulos) rotularTitulos(linhas);
  for (let i = 0; i < linhas.length; i++) {
    const emCelulas = rotuloEmCelulasSemDoisPontos(linhas, i);
    const noParagrafo = emCelulas ? null : rotuloNoParagrafo(linhas[i]!);
    const ementaNaLinha =
      noParagrafo !== null && (noParagrafo.includes(" Ementa: ") || noParagrafo.split(BR).some((p) => EMENTA.test(p)));
    const rotulo = emCelulas?.texto ?? noParagrafo;
    if (rotulo && (ementaNaLinha || ementaAdiante(linhas, i))) {
      linhas[i] = rotulo;
      if (emCelulas?.absorvida !== undefined) {
        linhas[emCelulas.absorvida] = "";
        absorvidas.add(emCelulas.absorvida + 1);
      }
      continue;
    }
    if (NOME_EM_ITALICO.test(linhas[i]!)) {
      let k = i - 1;
      while (k >= 0 && !linhas[k]!.trim()) k--;
      if (k >= 0 && k >= i - 2 && CURSO_DO_CARTAO.test(linhas[k]!)) {
        linhas[i] = `Componente Curricular: ${NOME_EM_ITALICO.exec(linhas[i]!)![1]!.trim()}`;
        continue;
      }
    }
    linhas[i] = linhas[i]!.replace(NOME_EM_ITALICO_NO_PARAGRAFO, "$1Componente Curricular: $2");
    if (ROTULO_SOLTO_SEM_DOIS_PONTOS.test(linhas[i]!) && ementaAdiante(linhas, i)) {
      // O rótulo sozinho, sem dois-pontos, no título ou em negrito: o nome é a próxima linha com texto, mesmo que seja um título.
      let j = i + 1;
      while (j < linhas.length && !linhas[j]!.trim()) j++;
      const nome = (linhas[j] ?? "").replace(/^[#>*_\s]+|[*_\s]+$/g, "");
      if (
        j - i <= 3 &&
        nome &&
        !/^[|]/.test(nome) &&
        !EMENTA.test(nome) &&
        !BASICA.test(nome) &&
        !COMPLEMENTAR.test(nome) &&
        !METADADO.test(nome) &&
        temTexto(nome)
      ) {
        linhas[i] = `Componente Curricular: ${nome}`;
        linhas[j] = "";
        absorvidas.add(j + 1);
        continue;
      }
    }
    if (ROTULO_EM_CELULAS.test(linhas[i]!)) {
      let k = i + 1;
      while (k < linhas.length && !linhas[k]!.trim()) k++;
      const nome = /^\|\s*([^|]*[^|\s][^|]*)\|/.exec(linhas[k] ?? "")?.[1]?.trim();
      if (
        nome &&
        k - i <= 2 &&
        !EMENTA.test(nome) &&
        !BASICA.test(nome) &&
        !COMPLEMENTAR.test(nome) &&
        /[a-z]{3}/i.test(nome)
      ) {
        linhas[i] = `Componente Curricular: ${nome}`;
        linhas[k] = "";
        absorvidas.add(k + 1);
        continue;
      }
    }
    linhas[i] = linhas[i]!.replace(EMENTA_ANTES_DO_COMPONENTE, "");
    if (EMENTA_SOLTA.test(linhas[i]!)) {
      // O título "EMENTA" antes do rótulo do componente (ou de outro "EMENTA", que o PDF repete na tabela) não é uma segunda ementa.
      let j = i + 1;
      while (j < linhas.length && !linhas[j]!.trim()) j++;
      if (j - i <= 3 && (ABRE_COMPONENTE.test(linhas[j] ?? "") || EMENTA.test(linhas[j] ?? ""))) linhas[i] = "";
    }
    if (!COMPONENTE_NO_TEXTO.test(linhas[i]!))
      linhas[i] = linhas[i]!.replace(COMPONENTE_DO_CARTAO, "Componente Curricular$1");
    if (!ROTULO_SOLTO.test(linhas[i]!)) continue;
    let j = i + 1;
    while (j < linhas.length && !linhas[j]!.trim()) j++;
    const proxima = linhas[j]?.trim();
    if (!proxima || j - i > 3 || /^[|#]/.test(proxima)) continue;
    if (EMENTA.test(proxima) || BASICA.test(proxima) || COMPLEMENTAR.test(proxima) || METADADO.test(proxima)) continue;
    if (ROTULO_SOLTO.test(proxima) || COMPONENTE.test(proxima)) continue;
    // "1 º ANO LETIVO" é o período do componente, não o nome dele.
    if (/^\d+\s*[ºo°]\s*(?:ano|semestre|per[ií]odo)\b/i.test(proxima)) continue;
    linhas[i] = `${linhas[i]!.trimEnd()} ${proxima}`;
    linhas[j] = "";
    absorvidas.add(j + 1);
  }
  return { linhas, absorvidas };
}
/** O rótulo das referências no meio do parágrafo ("… Ementa: … **Bibliografia Básica:** AUTOR…"), comum no PDF convertido. */
const ANTES_DA_BIBLIOGRAFIA =
  /(?<=[^\s|#*_][\s*_]*)(?<![*_])(?=[*_]*(?:bibliografia (?:b[aá]sica|complementar)(?:[*_\s]*:|\*\*|__)|(?-i:BIBLIOGRAFIA (?:BÁSICA|COMPLEMENTAR))\b|(?-i:Bibliografia (?:Básica|Complementar))(?=\s+[A-ZÀ-Ý]{2,}\b)))/i;
/**
 * O rótulo do componente no meio da linha ("Curso: … Eixo Tecnológico: … Componente Curricular: X"), no
 * PDF convertido. Só com maiúscula: "conforme o componente curricular: …" no meio de uma frase não abre
 * componente (e marca o atual como não separado). Nem "CARÁTER DO COMPONENTE CURRICULAR: Obrigatório",
 * que o cartão traz entre os dados do componente.
 */
const ANTES_DO_COMPONENTE =
  /(?<=[^\s|#*_][\s*_]*)(?<![*_])(?<!\b[Dd][Oo][*_\s]+)(?=[*_]*(?:C(?:omponente|OMPONENTE) [Cc](?:urricular|URRICULAR)|U(?:nidade|NIDADE) [Cc](?:urricular|URRICULAR)|E(?:ixo|IXO) [Cc](?:urricular|URRICULAR))[*_\s]*:)/;

/** "Objetivos do Componente Curricular:" no meio do parágrafo, depois da ementa: encerra a ementa, e o componente continua o mesmo. */
const ANTES_DOS_OBJETIVOS = /(?<=[^\s|#*_][\s*_]*)(?<![*_])(?=[*_]*Objetivos do Componente Curricular)/;

/**
 * A célula de tabela que traz o rótulo do componente depois de outra ("|**Área: Linguagens**|**Componente
 * Curricular: Artes I**|"), no cartão do componente desenhado como tabela: abre o componente como o rótulo no começo da linha.
 */
const CELULA_DO_COMPONENTE = /(?<=\|)(?=[*_\s]*(?:componente|unidade)[*_\s]+curricular[*_\s]*:)/i;

/** Os pedaços de uma linha do Markdown: cada `<br>` da célula do DOCX e cada rótulo no meio do parágrafo. */
const pedacos = (linha: string) =>
  linha
    .replace(BR_NO_ROTULO_DA_BIBLIOGRAFIA, "$1 $2")
    .replace(BR_ANTES_DOS_DOIS_PONTOS, " ")
    .replace(BR_DEPOIS_DO_ROTULO, "$1 ")
    .split(BR)
    .flatMap((p) => p.split(ANTES_DA_BIBLIOGRAFIA))
    .flatMap((p) => p.split(ANTES_DO_COMPONENTE))
    .flatMap((p) => p.split(CELULA_DO_COMPONENTE))
    .flatMap((p) => p.split(ANTES_DOS_OBJETIVOS));

const temTexto = (s: string) => /[a-z]{3}/i.test(s);
/** A célula sem as bordas: as células mescladas do DOCX deixam `| texto |  |`. */
const semBorda = (s: string) =>
  limparCelula(s)
    .replace(/^[|\s]+/, "")
    .replace(/[|\s]+$/, "");
const referencia = (s: string) => semBorda(s).replace(/^(?:[-*•]|\d{1,2}[.)])\s+/, "");
/** O começo de uma referência: o sobrenome (ou a entidade) em maiúsculas, seguido de pontuação. */
const INICIO_DE_REFERENCIA = /^[*_]*[A-ZÀ-Ý][A-ZÀ-Ý'’ -]{1,}[,.;]/;
/**
 * A linha continua a referência anterior (e não começa outra): começa em minúscula, pelo ISBN, pelo endereço, pela edição ou
 * pelas páginas, ou a anterior terminou em vírgula, ponto e vírgula ou dois-pontos.
 */
const continuaReferencia = (anterior: string, linha: string) =>
  !INICIO_DE_REFERENCIA.test(linha) &&
  (/^[a-zà-ú]/.test(linha) ||
    /^(?:isbn|issn|doi|dispon[ií]vel|acesso|in:|p\.|v\.|n\.|ed\.|\(|\d)/i.test(linha) ||
    /[,;:–-]$/.test(anterior));

/**
 * O texto é a repetição do que a ementa já tem (o PDF convertido repete a linha da tabela no parágrafo
 * seguinte): o começo dele (ou, com `doComeco` falso, ele inteiro) está na ementa.
 */
function ementaRepetida(ementa: string, texto: string, doComeco = true): boolean {
  const a = dobrar(ementa);
  const b = dobrar(texto);
  if (!a || b.length < 15) return false;
  const pedaco = doComeco ? b.slice(0, 40) : b;
  return a.startsWith(pedaco) || pedaco.startsWith(a.slice(0, 40)) || (!doComeco && a.includes(pedaco));
}

/**
 * O ementário, componente a componente (o rótulo "Componente curricular:" abre cada um): a ementa e as
 * referências básicas e complementares (as linhas com texto depois de cada rótulo). O DOCX convertido
 * põe o rótulo e as referências numa célula só, separadas por `<br>`: cada `<br>` conta como quebra de
 * linha. Um título que não é rótulo do componente (o do semestre, o da seção seguinte) fecha as linhas
 * dele (`linhas`), mas não a contagem, como antes.
 */
export function componentesDoEmentario(markdown: string): ComponenteDoEmentario[] {
  const lidos = lerComponentes(markdown, false);
  if (lidos.length) return lidos;
  // Sem nenhum rótulo, só vale a leitura por títulos que acha vários: um ou dois ("META:") são o acaso.
  const porTitulos = lerComponentes(markdown, true);
  return porTitulos.length >= MINIMO_POR_TITULOS ? porTitulos : [];
}

const MINIMO_POR_TITULOS = 5;

function lerComponentes(markdown: string, porTitulos: boolean): ComponenteDoEmentario[] {
  const saida: ComponenteDoEmentario[] = [];
  let atual: ComponenteDoEmentario | null = null;
  let aberto = false;
  let parte: "ementa" | "basica" | "complementar" | null = null;
  let rotulosDeEmenta = 0;
  let ementaDuplicada = false;
  const { linhas: linhasDoArquivo, absorvidas } = linhasDoEmentario(markdown, porTitulos);
  for (let indice = 0; indice < linhasDoArquivo.length; indice++) {
    const doArquivo = linhasDoArquivo[indice]!;
    // A linha sai dos recortes só se tudo nela está no que o código extraiu.
    let inteira = true;
    for (const bruta of pedacos(doArquivo)) {
      const linha = bruta.trim();
      const componente = COMPONENTE.exec(linha);
      if (componente) {
        // O rótulo da carga horária ou a ementa podem vir na mesma linha do nome (comum no DOCX convertido).
        // O nome pode estar na célula seguinte à do rótulo ("|**COMPONENTE CURRICULAR:**|Física I|").
        const resto = limparCelula(componente[1]!)
          .replace(/^[|\s]+/, "")
          .replace(/\|.*$/, "");
        const ementaNaLinha = /\bementa[*_\s]*:?\s*(.*)$/i.exec(resto);
        const nome = resto
          .replace(/^[*_:\s]+/, "")
          .replace(/\s+(carga hor[aá]ria|ementa|c[oó]digo|per[ií]odo|m[oó]dulo)\b.*$/i, "")
          .trim();
        const ementa = (ementaNaLinha?.[1] ?? "").replace(/^[:\s]+/, "").trim();
        atual = {
          nome,
          ementa: "",
          ementaLinhas: ementa ? [ementa] : [],
          basicas: [],
          complementares: [],
          linhas: [],
          linha: indice + 1,
          separado: true,
          ...(porTitulos ? { deTitulo: true as const } : {}),
        };
        saida.push(atual);
        aberto = true;
        parte = ementaNaLinha ? "ementa" : null;
        rotulosDeEmenta = ementaNaLinha ? 1 : 0;
        ementaDuplicada = false;
        continue;
      }
      if (!atual || !linha || ehSeparador(linha) || !semBorda(linha)) continue;
      if (EMENTA.test(linha)) {
        parte = "ementa";
        const resto = semBorda(linha.replace(ROTULO_EMENTA, "")).replace(/^[:\s]+/, "");
        rotulosDeEmenta += 1;
        const ate = atual.ementaLinhas.join(" ");
        if (rotulosDeEmenta > 1 && ementaRepetida(ate, resto)) {
          // O PDF convertido repete a ementa (a linha da tabela e o parágrafo): vale a mais longa.
          if (resto.length > ate.length) atual.ementaLinhas = [resto];
          ementaDuplicada = true;
          continue;
        }
        if (rotulosDeEmenta > 1) atual.separado = false;
        if (resto) atual.ementaLinhas.push(resto);
        continue;
      }
      const basica = BASICA.exec(linha);
      const complementar = basica ? null : COMPLEMENTAR.exec(linha);
      if (basica || complementar) {
        // Na leitura por títulos a bibliografia é da área, não do componente: nenhum componente a recebe.
        if (porTitulos) {
          parte = null;
          aberto = false;
          inteira = false;
          atual = null;
          continue;
        }
        parte = basica ? "basica" : "complementar";
        // A primeira referência pode vir na linha do rótulo ("Bibliografia básica: AUTOR. Título…").
        const resto = referencia(linha.slice((basica ?? complementar)![0].length).replace(/^[*_\s]*:?/, ""));
        if (temTexto(resto) && resto.length >= 20) atual[parte === "basica" ? "basicas" : "complementares"].push(resto);
        continue;
      }
      if (FIM_DA_EMENTA.test(linha)) {
        parte = null;
        inteira = false;
        continue;
      }
      if (ehCabecalhoDoCartao(linha)) {
        parte = null;
        continue;
      }
      if (CABECALHO_DO_CAMPUS.test(linha)) continue;
      // A linha-cabeçalho de um cartão que não é componente ("|**Componente Curricular**|**Bases Biológicas**|", sem ementa) encerra as referências.
      if (ROTULO_SEM_DOIS_PONTOS.test(celulas(linha).find(Boolean) ?? "") && linha.startsWith("|")) {
        parte = null;
        continue;
      }
      const metadado = METADADO.test(linha);
      if (metadado || OUTRO_ROTULO.test(linha)) {
        if (parte !== "ementa") parte = null;
        if (!metadado) inteira = false;
        continue;
      }
      if (/^#{1,6}\s/.test(linha)) {
        parte = null;
        aberto = false;
        inteira = false;
        continue;
      }
      if (parte !== null && COMPONENTE_NO_TEXTO.test(linha)) atual.separado = false;
      if (parte === "ementa") {
        // Sem a marca de lista, que o documento não tem como texto.
        const texto = semBorda(linha)
          .replace(/^[-*•]\s+/, "")
          .replace(atual.ementaLinhas.length ? /^$/ : /^[:\s]+/, "");
        if (ementaDuplicada && ementaRepetida(atual.ementaLinhas.join(" "), texto, false)) continue;
        if (texto) atual.ementaLinhas.push(texto);
      } else if ((parte === "basica" || parte === "complementar") && temTexto(linha)) {
        const lista = atual[parte === "basica" ? "basicas" : "complementares"];
        const nova = referencia(linha);
        // A continuação vai como está: "1. ed. Rio de Janeiro" não é a marca de uma lista numerada.
        const continuacao = semBorda(linha);
        const anterior = lista.at(-1);
        if (anterior !== undefined && !INICIO_DE_REFERENCIA.test(nova) && continuaReferencia(anterior, continuacao))
          lista[lista.length - 1] = `${anterior} ${continuacao}`;
        else lista.push(nova);
      } else if (parte === null) inteira = false;
    }
    if (atual && aberto && inteira && (doArquivo.trim() || absorvidas.has(indice + 1))) atual.linhas.push(indice + 1);
  }
  return saida
    .filter((c) => c.nome.length >= 3)
    .map((c) => ({ ...c, ementa: c.ementaLinhas.join(" ").replace(/\s+/g, " ").trim() }));
}

/** O título de seção que anuncia o ementário ("5.7 EMENTÁRIO", "Ementas dos componentes curriculares"). */
const TITULO_DE_EMENTARIO = /\bement/;
/** O título de seção que pode abrir o ementário ("3.11.1 Componentes curriculares", "Programa do curso"). */
const TITULO_DE_COMPONENTES = /componentes curriculares|unidades curriculares|programas? d[aeo]s?/;
/** Onde "componentes curriculares" no título é a matriz, não o ementário. */
const TIPOS_FORA_DO_EMENTARIO = new Set(["matriz_curricular", "carga_horaria", "organizacao_curricular"]);

/**
 * A seção do ementário no PPC: entre as que se anunciam como ementário (o título fala de ementa, ou dos
 * componentes, fora da matriz), a que contém a maioria dos
 * componentes (de onde começa até a candidata seguinte que não é subseção dela). Não vale o rótulo de um componente, o cabeçalho
 * do câmpus nem o subtítulo do semestre. `null` sem ementário reconhecido ou sem candidata que contenha
 * a maioria: sem saber onde está o ementário, a pendência não se ancora nele.
 */
export function secaoDoEmentario<
  S extends { readonly titulo: string; readonly linhaInicio: number; readonly tipo: string },
>(markdown: string, secoes: readonly S[]): S | null {
  const inicios = componentesDoEmentario(markdown).map((c) => c.linha);
  if (!inicios.length) return null;
  const candidatas = secoes.filter((s) => {
    // O cartão de um componente (rótulo, cabeçalho, carga horária, "Ementa:") não é o título do ementário.
    if (COMPONENTE.test(s.titulo) || /^[|#*\s_]*componente curricular/i.test(s.titulo)) return false;
    if (CABECALHO_DO_CAMPUS.test(s.titulo) || ehCabecalhoDoCartao(s.titulo) || METADADO.test(s.titulo)) return false;
    const titulo = dobrar(s.titulo);
    if (/\bementa\s*:|^ementa$/.test(titulo)) return false;
    return (
      TITULO_DE_EMENTARIO.test(titulo) || (!TIPOS_FORA_DO_EMENTARIO.has(s.tipo) && TITULO_DE_COMPONENTES.test(titulo))
    );
  });
  // A candidata vai até a seguinte que não é subseção dela ("6.7.1 Ementas do 1º semestre" é de "6.7").
  const numeracao = (titulo: string) => /^\s*(\d+(?:\.\d+)*)/.exec(titulo)?.[1] ?? null;
  const subsecao = (pai: S, filha: S) => {
    const p = numeracao(pai.titulo);
    const f = numeracao(filha.titulo);
    return p !== null && (f === null || f.startsWith(`${p}.`));
  };
  let melhor: S | null = null;
  let contidos = 0;
  candidatas.forEach((s, i) => {
    const fim = candidatas.slice(i + 1).find((outra) => !subsecao(s, outra))?.linhaInicio ?? Number.POSITIVE_INFINITY;
    const dentro = inicios.filter((l) => l > s.linhaInicio && l < fim).length;
    if (dentro > contidos) {
      melhor = s;
      contidos = dentro;
    }
  });
  return contidos * 2 > inicios.length ? melhor : null;
}

/** Nenhum componente com referência própria: a bibliografia pode estar agrupada fora deles. */
const semReferenciaPorComponente = (componentes: readonly ComponenteDoEmentario[]): boolean =>
  componentes.length >= MINIMO_POR_TITULOS &&
  componentes.every((c) => c.basicas.length + c.complementares.length === 0);

/**
 * A bibliografia que o PPC agrupa por área ou eixo, fora dos cartões dos componentes (os técnicos de
 * Jacarezinho, de 2017 e 2019), ou `null` quando ela vem por componente. Só conta quando nenhum
 * componente tem referência própria e há bloco de bibliografia fora deles: contar zero por componente
 * levaria a IA a apontar componente sem bibliografia.
 */
export function bibliografiaAgrupada(
  markdown: string,
  componentes: readonly ComponenteDoEmentario[],
): { texto: string; linhas: number[] } | null {
  if (!semReferenciaPorComponente(componentes)) return null;
  const fora = bibliografiaForaDosComponentes(markdown, componentes);
  return fora.texto ? fora : null;
}

/** Teto da bibliografia agrupada no comum do bloco (a de Jacarezinho tem de 6 a 14 mil caracteres). */
export const LIMITE_BIBLIOGRAFIA_AGRUPADA = 20_000;

/**
 * A bibliografia que o PPC agrupa fora dos componentes (`bibliografiaAgrupada`): cada bloco que começa
 * num rótulo de bibliografia básica ou complementar e vai até o título, o componente ou a ementa
 * seguinte, com o título que o antecede (a área). Fora as linhas dos componentes. `linhas` são as linhas
 * do Markdown (desde 1) que o texto traz, para os recortes não as repetirem.
 */
export function bibliografiaForaDosComponentes(
  markdown: string,
  componentes: readonly ComponenteDoEmentario[],
  limite = LIMITE_BIBLIOGRAFIA_AGRUPADA,
): { texto: string; linhas: number[] } {
  const dosComponentes = new Set(componentes.flatMap((c) => c.linhas));
  const blocos: string[] = [];
  const linhas: number[] = [];
  let titulo: string | null = null;
  let dentro = false;
  let tamanho = 0;
  let encurtado = false;
  markdown.split("\n").forEach((bruta, i) => {
    if (encurtado) return;
    const numero = i + 1;
    const linha = bruta.trim();
    const rotulo = BASICA.test(linha) || COMPLEMENTAR.test(linha);
    if (!rotulo && /^#{1,6}\s/.test(linha)) {
      titulo = linha;
      dentro = false;
      return;
    }
    if (!rotulo && (COMPONENTE.test(linha) || EMENTA.test(linha))) {
      dentro = false;
      return;
    }
    if (rotulo && !dentro && titulo !== null) {
      blocos.push(titulo);
      titulo = null;
    }
    dentro ||= rotulo;
    if (!dentro || !linha || dosComponentes.has(numero)) return;
    if (tamanho + linha.length > limite) {
      blocos.push("[… bibliografia encurtada pelo Simplifica IF …]");
      encurtado = true;
      return;
    }
    blocos.push(linha);
    linhas.push(numero);
    tamanho += linha.length + 1;
  });
  return linhas.length ? { texto: blocos.join("\n"), linhas } : { texto: "", linhas: [] };
}

function indiceDosComponentes(componentes: readonly ComponenteDoEmentario[], agrupada = false): string {
  const linhas = [
    agrupada
      ? "componente\tementa (começo)\t(a bibliografia não vem por componente: o PPC a agrupa fora dos componentes)"
      : "componente\tementa (começo)\tref. básicas\tref. complementares",
  ];
  let tamanho = linhas[0]!.length;
  for (const c of componentes) {
    const ementa = c.ementa ? `${c.ementa.slice(0, 90)}${c.ementa.length > 90 ? "…" : ""}` : "(sem ementa)";
    const linha = agrupada
      ? `${c.nome}\t${ementa}`
      : `${c.nome}\t${ementa}\t${c.basicas.length}\t${c.complementares.length}`;
    if (tamanho + linha.length > LIMITE_EMENTARIO) {
      linhas.push("[… índice encurtado pelo Simplifica IF …]");
      break;
    }
    linhas.push(linha);
    tamanho += linha.length + 1;
  }
  return linhas.length > 1 ? linhas.join("\n") : "";
}

/** O índice do ementário em TSV: componente, começo da ementa, nº de referências básicas e complementares. */
export function indiceDoEmentario(markdown: string): string {
  const componentes = componentesDoEmentario(markdown);
  return indiceDosComponentes(componentes, bibliografiaAgrupada(markdown, componentes) !== null);
}

/**
 * Teto do ementário inteiro no comum do bloco. Nos 67 PPCs técnicos da base com ementário reconhecido
 * (5 componentes ou mais), o ementário extraído tem mediana de 69 mil caracteres e p75 de 93 mil: os
 * integrados ao ensino médio passam de 40 componentes. Com 40 mil, o ementário iria inteiro em 23 dos 67
 * e, em média, com 60% dos componentes, a amostra que deixou a revisão sem resposta no teste real; com
 * 80 mil, inteiro em 41 e com 85% dos componentes. São até 40 mil tokens a mais (2 caracteres por token,
 * medido), num bloco só por revisão, e só nos PPCs de ementário longo.
 */
export const LIMITE_EMENTARIO_INTEIRO = 80_000;

/**
 * Acima disto, o componente provavelmente engoliu outros (o rótulo "Componente curricular:" faltou nos
 * seguintes): no p99 da base, 73 referências e 3 mil caracteres de ementa num componente só. Ele não vai
 * no ementário inteiro, onde a IA leria as referências de um componente como se fossem de outro.
 */
const MAXIMO_REFERENCIAS = 40;
const MAXIMO_EMENTA = 4000;

/**
 * O que vem depois do essencial da referência: o endereço eletrônico, a data de acesso e o ISBN. "Acesso em"
 * só com os dois-pontos: no título ("Políticas de acesso em saúde"), não é a cauda.
 */
const CAUDA_DA_REFERENCIA = /\s*(?:\bdispon[ií]vel em\b|\bacess(?:o|ado) em\s*:|\bisbn\b|<?\bhttps?:\/\/).*$/i;
/** A paginação no fim ("263 p.", "p. 45-67."). */
const PAGINACAO_FINAL = /\s+(?:\d+\s*p\.?|p\.\s*\d+(?:\s*-\s*\d+)?\.?)$/i;
/** Mais que isto depois do "Disponível em" não é a cauda de uma referência, é o parágrafo com várias. */
const CAUDA_MAXIMA = 250;

/**
 * A referência encurtada sem deixar de ser cópia do PPC: o começo dela, até antes de "Disponível em",
 * "Acesso em", "ISBN" ou do endereço, e sem a paginação final. Um trecho copiado dela ainda se acha no
 * documento. Num parágrafo com várias referências, não corta (a cauda seria o resto delas).
 */
export function referenciaEnxuta(referencia: string): string {
  const cauda = CAUDA_DA_REFERENCIA.exec(referencia);
  const semCauda =
    cauda && referencia.length - cauda.index <= CAUDA_MAXIMA ? referencia.slice(0, cauda.index) : referencia;
  const enxuta = semCauda.replace(PAGINACAO_FINAL, "").trim();
  return enxuta.length >= 20 ? enxuta : referencia.trim();
}

/** O componente que o código separou com segurança dos vizinhos (vai no ementário inteiro). */
const componenteSeparado = (c: ComponenteDoEmentario) =>
  c.separado && c.basicas.length + c.complementares.length <= MAXIMO_REFERENCIAS && c.ementa.length <= MAXIMO_EMENTA;

/**
 * Abaixo disto (dos componentes que o texto anuncia), o código não entendeu o formato do ementário: ele
 * não vai inteiro, e as fichas recebem o recorte, como antes. Na base, 9 PPCs ficam abaixo (de 176 com
 * componente reconhecido), todos com o rótulo do componente num formato que a leitura não separa.
 */
export const COBERTURA_MINIMA = 0.8;

/**
 * Quantos componentes o ementário anuncia e quantos o código separou: os rótulos de componente e os de
 * ementa (os repetidos pelo PDF contam uma vez), contra os que vão no ementário inteiro.
 */
export function coberturaDoEmentario(
  markdown: string,
  componentes: readonly ComponenteDoEmentario[],
): { separados: number; esperados: number } {
  let rotulos = 0;
  const ementas = new Set<string>();
  let semTexto = 0;
  for (const linha of linhasDoEmentario(
    markdown,
    componentes.some((c) => c.deTitulo),
  ).linhas)
    for (const bruta of pedacos(linha)) {
      const pedaco = bruta.trim();
      if (COMPONENTE.test(pedaco)) rotulos += 1;
      else if (EMENTA.test(pedaco) && /^[|#*\s_]*ementa[*_\s]*(?::|$)/i.test(pedaco)) {
        const chave = dobrar(semBorda(pedaco.replace(ROTULO_EMENTA, ""))).slice(0, 40);
        if (chave) ementas.add(chave);
        else semTexto += 1;
      }
    }
  return {
    separados: componentes.filter(componenteSeparado).length,
    esperados: Math.max(componentes.length, rotulos, ementas.size + semTexto),
  };
}

/** Bloco de texto de um componente no ementário inteiro enviado à IA (usado também para medir o teto). */
function blocoComponenteEmentario(c: ComponenteDoEmentario, agrupada: boolean): string {
  const referencias = (rotulo: string, lista: readonly string[]) =>
    agrupada
      ? []
      : lista.length
        ? [`${rotulo}:`, ...lista.map((r) => `- ${referenciaEnxuta(r)}`)]
        : [`${rotulo}: (nenhuma referência reconhecida pelo código; confira no PPC)`];
  return [
    `#### ${c.nome}`,
    ...(c.ementaLinhas.length
      ? ["Ementa:", ...c.ementaLinhas]
      : ["Ementa: (o código não reconheceu a ementa; confira no PPC)"]),
    ...referencias("Bibliografia básica", c.basicas),
    ...referencias("Bibliografia complementar", c.complementares),
  ].join("\n");
}

/**
 * O ementário inteiro para a IA, componente a componente, até `limite`: o nome, a ementa literal e as
 * referências básicas e complementares, uma por linha (`referenciaEnxuta`). O componente que o código
 * não separou com segurança fica de fora; os que não cabem também, inteiros, a partir do primeiro que
 * passa do teto. As últimas linhas listam uns e outros pelo nome, para a IA saber o que não recebeu.
 * `linhas` são as linhas do Markdown que os componentes incluídos representam (os recortes não as
 * repetem).
 */
export function ementarioInteiro(
  componentes: readonly ComponenteDoEmentario[],
  limite = LIMITE_EMENTARIO_INTEIRO,
  esperados = componentes.length,
  agrupada = false,
): { texto: string; doPpc: string; linhas: number[]; incluidos: number } {
  const blocos: string[] = [];
  const doPpc: string[] = [];
  const linhas: number[] = [];
  const naoSeparados: string[] = [];
  const foraDoTeto: string[] = [];
  let tamanho = 0;
  for (const c of componentes) {
    if (!componenteSeparado(c)) {
      naoSeparados.push(c.nome);
      continue;
    }
    const bloco = blocoComponenteEmentario(c, agrupada);
    if (foraDoTeto.length || tamanho + bloco.length > limite) {
      foraDoTeto.push(c.nome);
      continue;
    }
    blocos.push(bloco);
    doPpc.push([c.nome, ...c.ementaLinhas, ...[...c.basicas, ...c.complementares].map(referenciaEnxuta)].join("\n"));
    linhas.push(...c.linhas);
    tamanho += bloco.length + 2;
  }
  if (!blocos.length) return { texto: "", doPpc: "", linhas: [], incluidos: 0 };
  if (agrupada) blocos.push(NOTA_BIBLIOGRAFIA_AGRUPADA);
  if (esperados > componentes.length)
    blocos.push(
      `[O código reconheceu ${componentes.length} de cerca de ${esperados} componentes no ementário: os outros estão no PPC, mas não vieram aqui.]`,
    );
  if (foraDoTeto.length)
    blocos.push(
      `[Componentes que não couberam neste pedido (estão no PPC, mas não vieram): ${foraDoTeto.join("; ")}.]`,
    );
  if (naoSeparados.length)
    blocos.push(
      `[Componentes que o código não conseguiu separar dos vizinhos (estão no PPC, mas não vieram aqui): ${naoSeparados.join("; ")}.]`,
    );
  return {
    texto: blocos.join("\n\n"),
    doPpc: doPpc.join("\n\n"),
    linhas,
    incluidos: componentes.length - foraDoTeto.length - naoSeparados.length,
  };
}

const NOTA_BIBLIOGRAFIA_AGRUPADA =
  '[Neste PPC a bibliografia não vem por componente: o PPC a agrupa por área ou eixo, na parte "Bibliografia fora dos componentes". É escolha do curso, não falta: não aponte componente sem bibliografia por isso.]';

/** A presença de cada nome no texto (ignorando acento, caixa e marcação). */
export function fracaoPresente(nomes: readonly string[], texto: string): number {
  if (!nomes.length) return 0;
  const alvo = dobrar(texto);
  return nomes.filter((n) => alvo.includes(dobrar(n))).length / nomes.length;
}

export type SecaoQuadroExtraida = {
  readonly titulo: string;
  readonly tipo: string;
  readonly valor: string;
  readonly linhaInicio: number;
  readonly cortadoParaIa: boolean;
};

export type AlternativaFatoPpc = {
  readonly valor: string;
  readonly linha: number;
};

export type FatoExtraidoPpc = {
  readonly fato: string;
  readonly valor: string;
  readonly unidade: string | null;
  readonly linha: number;
  readonly trechoFonte: string;
  readonly regra?: string;
  readonly alternativas?: readonly AlternativaFatoPpc[];
};

export type MatrizExtraida = {
  readonly origem: "matriz_curricular" | "organizacao_curricular" | null;
  readonly linhaInicio: number | null;
  readonly linhas: string[][];
  readonly componentes: string[];
  readonly cortadaParaIa: boolean;
  /** Metadados ricos extraídos na conversão do `.docx` (períodos, linhas-modelo, totais declarados vs. calculados). */
  readonly estruturada: MatrizEstruturadaPpc | null;
};

export type SecaoClassificadaExtraida = {
  readonly titulo: string;
  readonly tipo: string;
  readonly rotuloTipo: string;
  readonly origem: OrigemTipo;
  readonly linhaInicio: number;
  readonly linhaFim: number;
};

export type SecaoEsperadaExtraida = {
  readonly tipo: string;
  readonly nome: string;
  readonly encontrada: boolean;
  readonly linhaInicio: number | null;
};

export type SecoesExtraidas = {
  readonly classificadas: SecaoClassificadaExtraida[];
  readonly esperadas: SecaoEsperadaExtraida[];
};

export type OrigemNormaBase = "base" | "stub" | "externo" | "fora";

export type NormaCitadaExtraida = {
  readonly id: string;
  readonly titulo: string;
  readonly situacao: StatusVigencia;
  /** Onde a norma está registrada na base: texto integral (`base`), `stubs.yaml` (`stub` / `externo`) ou ausente (`fora`). */
  readonly origemBase: OrigemNormaBase;
  readonly ocorrencias: number;
  readonly primeiraLinha: number;
  readonly nasReferencias: boolean;
  readonly segura: boolean;
  readonly regra: string;
};

export type CitacaoNaoResolvidaExtraida = {
  readonly trecho: string;
  readonly linha: number;
  readonly regra: string;
};

export type NormasExtraidas = {
  readonly normas: NormaCitadaExtraida[];
  readonly naoResolvidas: CitacaoNaoResolvidaExtraida[];
};

export type ComponenteEmentarioExtraido = {
  readonly nome: string;
  readonly linha: number;
  readonly ementa: string[];
  readonly basicas: string[];
  readonly complementares: string[];
  readonly separado: boolean;
  readonly foraDoTeto: boolean;
};

export type EmentarioExtraido = {
  readonly linhaInicio: number | null;
  readonly esperados: number;
  readonly separados: number;
  readonly abaixoDaCoberturaMinima: boolean;
  readonly bibliografiaAgrupada: { readonly texto: string; readonly linhaInicio: number } | null;
  readonly componentes: ComponenteEmentarioExtraido[];
};

/**
 * Dados estruturados que o código extrai do PPC (dados gerais, matriz curricular, representação gráfica,
 * ementário, normas citadas e mapa de seções classificadas), com os mesmos cortes, limites e sinais de
 * cobertura usados nos pedidos à IA e na pré-conferência.
 */
export type ExtracaoPpc = {
  readonly quadro: {
    readonly secoes: SecaoQuadroExtraida[];
    readonly fatos: Array<{
      readonly fato: string;
      readonly valor: string;
      readonly unidade: string | null;
      readonly linha: number;
      readonly trechoFonte: string;
      readonly regra: string;
      readonly alternativas: AlternativaFatoPpc[];
    }>;
    readonly cortadoParaIa: boolean;
  };
  readonly matriz: MatrizExtraida;
  readonly representacaoGrafica: RepresentacaoGraficaResumo | null;
  readonly ementario: EmentarioExtraido;
  readonly normas: NormasExtraidas;
  readonly secoes: SecoesExtraidas;
};

const ROTULO_TIPO_TECNICO = new Map<string, string>(TAXONOMIAS.tecnico.tipos.map((t) => [t.tipo, t.rotulo]));

const ORDEM_SITUACAO_NORMA: Readonly<Record<StatusVigencia, number>> = {
  revogada: 0,
  "parcialmente revogada": 1,
  "ainda-nao-vigente": 2,
  "a confirmar": 3,
  alterada: 4,
  vigente: 5,
};

const STATUS_VIGENCIA_CONHECIDOS: ReadonlySet<string> = new Set(STATUS_VIGENCIA);

/** Extrai e agrupa as citações normativas do PPC com vigência e presença na seção de referências. */
export function normasExtraidasDoPpc(
  markdown: string,
  secoes: readonly (SecaoTexto & { tipo: string })[],
  registro: Registro,
  vigencia: ConsultaVigencia,
): NormasExtraidas {
  const linhasReferencias = new Set<number>();
  for (const s of secoes) {
    if (s.tipo !== "referencias") continue;
    for (let n = s.linhaInicio; n <= s.linhaFim; n += 1) linhasReferencias.add(n);
  }
  const citacoes = extrairCitacoes(markdown, registro);
  const porId = new Map<
    string,
    {
      ocorrencias: number;
      primeiraLinha: number;
      nasReferencias: boolean;
      segura: boolean;
      regra: string;
    }
  >();
  const naoResolvidas: CitacaoNaoResolvidaExtraida[] = [];
  const vistasNaoResolvidas = new Set<string>();

  for (const c of citacoes) {
    if (c.id === null) {
      const chave = `${c.linha}:${c.trecho}`;
      if (!vistasNaoResolvidas.has(chave)) {
        vistasNaoResolvidas.add(chave);
        naoResolvidas.push({ trecho: c.trecho, linha: c.linha, regra: c.regra });
      }
      continue;
    }
    const segura = citacaoSegura(c);
    const naRef = linhasReferencias.has(c.linha);
    const atual = porId.get(c.id);
    if (atual === undefined) {
      porId.set(c.id, {
        ocorrencias: 1,
        primeiraLinha: c.linha,
        nasReferencias: naRef,
        segura,
        regra: c.regra,
      });
    } else {
      atual.ocorrencias += 1;
      if (c.linha < atual.primeiraLinha) atual.primeiraLinha = c.linha;
      if (naRef) atual.nasReferencias = true;
      if (segura) {
        atual.segura = true;
        atual.regra = c.regra;
      }
    }
  }

  const normas: NormaCitadaExtraida[] = [...porId.entries()].map(([id, info]) => {
    const entrada = registro.obter(id);
    const origemBase: OrigemNormaBase = entrada?.situacao ?? "fora";
    // `statusEm` assume "vigente" para normas fora do registro ou marcadas como "externo":
    // só consultamos vigência quando a base acompanha o ato (`base` ou `stub`).
    const vigConhecida = origemBase === "base" || origemBase === "stub";
    const bruto = vigConhecida ? vigencia(id).status : "a confirmar";
    const situacao: StatusVigencia = STATUS_VIGENCIA_CONHECIDOS.has(bruto) ? (bruto as StatusVigencia) : "a confirmar";
    return {
      id,
      titulo: tituloDaNorma(registro, id),
      situacao,
      origemBase,
      ocorrencias: info.ocorrencias,
      primeiraLinha: info.primeiraLinha,
      nasReferencias: info.nasReferencias,
      segura: info.segura,
      regra: info.regra,
    };
  });
  normas.sort(
    (a, b) => ORDEM_SITUACAO_NORMA[a.situacao] - ORDEM_SITUACAO_NORMA[b.situacao] || a.primeiraLinha - b.primeiraLinha,
  );
  return { normas, naoResolvidas };
}

export type OpcoesExtracaoPpc = {
  readonly matrizEstruturada?: MatrizEstruturadaPpc | null;
  readonly representacaoGrafica?: RepresentacaoGraficaResumo | null;
  readonly baseNormas?: { readonly registro: Registro; readonly vigencia: ConsultaVigencia } | null;
};

/**
 * Monta os dados estruturados da extração determinística de um PPC (para exibição e auditoria na interface),
 * reutilizando exatamente as mesmas regras e tetos de `estruturaDoPpc`.
 */
export function extracaoDoPpc(
  markdown: string,
  secoes: readonly (SecaoTexto & { tipo: string; origem?: OrigemTipo })[],
  fatos: readonly FatoExtraidoPpc[] = [],
  opcoes: OpcoesExtracaoPpc = {},
): ExtracaoPpc {
  // 1. Quadro de identificação (dados gerais)
  const secoesQuadro: SecaoQuadroExtraida[] = [];
  let tamanhoQuadro = 0;
  let quadroCortadoParaIa = false;
  for (const s of secoes) {
    if (!TIPOS_QUADRO.has(s.tipo)) continue;
    const { titulo, corpo, cortado, linha: linhaPedido } = formatarSecaoDoQuadro(s);
    const passouDoTeto = quadroCortadoParaIa || tamanhoQuadro + linhaPedido.length > LIMITE_QUADRO;
    if (passouDoTeto) quadroCortadoParaIa = true;
    else tamanhoQuadro += linhaPedido.length;
    secoesQuadro.push({
      titulo,
      tipo: s.tipo,
      valor: corpo,
      linhaInicio: s.linhaInicio,
      cortadoParaIa: cortado || passouDoTeto,
    });
  }

  // 2. Matriz curricular (tabela estruturada preservando alinhamento das colunas)
  const matrizFonte = origemELinhasDaMatriz(secoes);
  const linhasBrutas: string[][] = [];
  let tamanhoMatriz = 0;
  let anteriorMatriz = "";
  let matrizCortadaParaIa = false;
  for (const linha of matrizFonte.linhas) {
    if (ehSeparador(linha)) continue;
    const colunas = celulas(linha);
    const tsv = colunas.filter(Boolean).join("\t");
    if (!tsv || tsv === anteriorMatriz) continue;
    anteriorMatriz = tsv;
    if (tamanhoMatriz + tsv.length > LIMITE_MATRIZ) matrizCortadaParaIa = true;
    else tamanhoMatriz += tsv.length + 1;
    linhasBrutas.push(colunas);
  }
  const maxColunas = linhasBrutas.reduce((m, l) => Math.max(m, l.length), 0);
  const colunasComConteudo: number[] = [];
  for (let c = 0; c < maxColunas; c += 1) {
    if (linhasBrutas.some((l) => (l[c] ?? "") !== "")) colunasComConteudo.push(c);
  }
  const linhasMatriz = linhasBrutas.map((l) => colunasComConteudo.map((c) => l[c] ?? ""));

  // 3. Ementário (componentes, cobertura, bibliografia agrupada e teto da IA)
  const secaoEmentas = secaoDoEmentario(markdown, secoes);
  const componentes = componentesDoEmentario(markdown);
  const cobertura = coberturaDoEmentario(markdown, componentes);
  const agrupada = bibliografiaAgrupada(markdown, componentes);
  const abaixoDaCoberturaMinima =
    cobertura.esperados > 0 && cobertura.separados < COBERTURA_MINIMA * cobertura.esperados;

  const foraDoTetoSet = new Set<number>();
  if (!abaixoDaCoberturaMinima) {
    const temAgrupada = agrupada !== null;
    let tamanhoEmentario = 0;
    let excedeu = false;
    componentes.forEach((c, idx) => {
      if (!componenteSeparado(c)) return;
      const bloco = blocoComponenteEmentario(c, temAgrupada);
      if (excedeu || tamanhoEmentario + bloco.length > LIMITE_EMENTARIO_INTEIRO) {
        excedeu = true;
        foraDoTetoSet.add(idx);
      } else {
        tamanhoEmentario += bloco.length + 2;
      }
    });
  }

  // 4. Mapa de seções classificadas e checklist das 14 seções esperadas do modelo PROENS
  const primeiraPorTipo = new Map<string, number>();
  const classificadas: SecaoClassificadaExtraida[] = secoes.map((s) => {
    if (!primeiraPorTipo.has(s.tipo)) primeiraPorTipo.set(s.tipo, s.linhaInicio);
    return {
      titulo: limparCelula(s.titulo),
      tipo: s.tipo,
      rotuloTipo: ROTULO_TIPO_TECNICO.get(s.tipo) ?? s.tipo,
      origem: s.origem ?? "titulo",
      linhaInicio: s.linhaInicio,
      linhaFim: s.linhaFim,
    };
  });
  const mistaMetodologia = secoes.find(
    (s) => s.tipo === "concepcao_pedagogica" && ehSecaoMistaConcepcaoMetodologia(s.titulo),
  );
  if (mistaMetodologia && !primeiraPorTipo.has("metodologias")) {
    primeiraPorTipo.set("metodologias", mistaMetodologia.linhaInicio);
  }
  const esperadas: SecaoEsperadaExtraida[] = Object.entries(SECOES_ESPERADAS).map(([tipo, nome]) => {
    const linha = primeiraPorTipo.get(tipo) ?? null;
    return { tipo, nome, encontrada: linha !== null, linhaInicio: linha };
  });

  // 5. Normas citadas (quando o registro e a vigência da base foram fornecidos)
  const normas = opcoes.baseNormas
    ? normasExtraidasDoPpc(markdown, secoes, opcoes.baseNormas.registro, opcoes.baseNormas.vigencia)
    : { normas: [], naoResolvidas: [] };

  return {
    quadro: {
      secoes: secoesQuadro,
      fatos: fatos.map((f) => ({
        fato: f.fato,
        valor: f.valor,
        unidade: f.unidade,
        linha: f.linha,
        trechoFonte: f.trechoFonte,
        regra: f.regra ?? "",
        alternativas: f.alternativas ? f.alternativas.map((a) => ({ valor: a.valor, linha: a.linha })) : [],
      })),
      cortadoParaIa: quadroCortadoParaIa,
    },
    matriz: {
      origem: matrizFonte.origem,
      linhaInicio: matrizFonte.linhaInicio,
      linhas: linhasMatriz,
      componentes: componentesDaMatriz(secoes),
      cortadaParaIa: matrizCortadaParaIa,
      estruturada: opcoes.matrizEstruturada ?? null,
    },
    representacaoGrafica: opcoes.representacaoGrafica ?? null,
    ementario: {
      linhaInicio: secaoEmentas?.linhaInicio ?? null,
      esperados: cobertura.esperados,
      separados: cobertura.separados,
      abaixoDaCoberturaMinima,
      bibliografiaAgrupada: agrupada === null ? null : { texto: agrupada.texto, linhaInicio: agrupada.linhas[0] ?? 1 },
      componentes: componentes.map((c, idx) => ({
        nome: c.nome,
        linha: c.linha,
        ementa: [...c.ementaLinhas],
        basicas: [...c.basicas],
        complementares: [...c.complementares],
        separado: componenteSeparado(c),
        foraDoTeto: foraDoTetoSet.has(idx),
      })),
    },
    normas,
    secoes: { classificadas, esperadas },
  };
}

/** O que o código extrai de um PPC uma vez, para todos os blocos. */
export type EstruturaPpc = {
  quadro: string;
  /** Linhas de título das seções que o quadro traz inteiras (os recortes não as repetem). */
  quadroInteiras: number[];
  matriz: string;
  /** O índice do ementário (TSV com as contagens). */
  ementario: string;
  /** O ementário inteiro, componente a componente (`ementarioInteiro`). */
  ementarioInteiro: string;
  /**
   * Só o texto do PPC que o ementário inteiro traz (nomes, ementas, referências), sem os rótulos, os
   * avisos e as notas do código: a seção das fichas do ementário para a prova de leitura.
   */
  ementarioDoPpc: string;
  /** As linhas do Markdown que o ementário inteiro traz (os recortes não as repetem). */
  ementarioLinhas: number[];
  /** O PPC tem a seção do ementário (`secaoDoEmentario`): as fichas só do ementário podem julgá-la inteira. */
  temSecaoDoEmentario: boolean;
  /** A bibliografia que o PPC agrupa fora dos componentes (`bibliografiaForaDosComponentes`), ou vazio. */
  bibliografiaAgrupada: string;
  /** As linhas do Markdown que ela traz (os recortes não as repetem). */
  bibliografiaAgrupadaLinhas: number[];
};

export function estruturaDoPpc(
  markdown: string,
  secoes: readonly (SecaoTexto & { tipo: string })[],
  fatos: readonly { fato: string; valor: string }[] = [],
): EstruturaPpc {
  const quadro = quadroDeIdentificacao(secoes, fatos);
  const componentes = componentesDoEmentario(markdown);
  const cobertura = coberturaDoEmentario(markdown, componentes);
  const agrupada = bibliografiaAgrupada(markdown, componentes);
  const inteiro =
    cobertura.separados >= COBERTURA_MINIMA * cobertura.esperados
      ? ementarioInteiro(componentes, LIMITE_EMENTARIO_INTEIRO, cobertura.esperados, agrupada !== null)
      : { texto: "", doPpc: "", linhas: [] };
  return {
    quadro: quadro.texto,
    quadroInteiras: [...quadro.inteiras],
    matriz: matrizEmTsv(secoes),
    ementario: indiceDosComponentes(componentes, agrupada !== null),
    ementarioInteiro: inteiro.texto,
    ementarioDoPpc: inteiro.doPpc,
    ementarioLinhas: inteiro.linhas,
    temSecaoDoEmentario: secaoDoEmentario(markdown, secoes) !== null,
    bibliografiaAgrupada: agrupada?.texto ?? "",
    bibliografiaAgrupadaLinhas: agrupada?.linhas ?? [],
  };
}

/** Tipos de seção da matriz, cuja tabela vai à parte em TSV. */
export const TIPOS_MATRIZ = new Set(["matriz_curricular", "organizacao_curricular"]);

/** A ficha local cujo escopo de seções é exclusivamente `["ementas"]`: julga o ementário inteiro. */
export const soDoEmentario = (escopo: EscopoFicha): boolean =>
  escopo.tipo === "local" && escopo.secoes.length > 0 && escopo.secoes.every((s) => s === "ementas");

/**
 * As fichas que podem julgar a seção inteira sem trecho (`secaoAlvo`): as locais cujo `escopo.secoes`
 * é só `["ementas"]`, quando o PPC tem a seção do ementário (`secaoDoEmentario`).
 */
export const fichasNaSecaoInteira = (
  fichas: readonly { readonly id: string; readonly escopo: EscopoFicha }[],
  temSecaoDoEmentario: boolean,
): ReadonlySet<string> =>
  new Set(temSecaoDoEmentario ? fichas.filter((f) => soDoEmentario(f.escopo)).map((f) => f.id) : []);

/** As partes estruturais extraídas pelo código para uma ficha ou um bloco e o que os recortes deixam de repetir. */
export type ComumDoBloco = {
  texto: string;
  /** Seções (pela linha do título) que o quadro traz inteiras. */
  excluirLinhas: ReadonlySet<number>;
  /** Tipos de seção cujas tabelas vão em TSV (`matriz_tsv`). */
  semTabelaEm: ReadonlySet<string>;
  /** Linhas do Markdown que o ementário inteiro / bibliografia agrupada já trazem. */
  semLinhas: ReadonlySet<number>;
  /**
   * O texto do PPC do ementário inteiro, quando incluído (sem o aviso, as notas e os rótulos do
   * código): a seção das fichas do ementário (`naSecaoDoComum`).
   */
  ementario: string;
};

const AVISO_EMENTARIO = [
  "As ementas vêm inteiras, e cada referência numa linha, copiadas do PPC; para caber, cada referência para antes de",
  '"Disponível em", "Acesso em", "ISBN" e da paginação final. Esse corte é do código: não é falta do PPC.',
].join(" ");

function montarEstruturas(
  pedidas: ReadonlySet<NomeEstruturaPpc>,
  comEmentarioInteiro: boolean,
  e: EstruturaPpc,
): ComumDoBloco {
  const partes: string[] = [];
  const comQuadro = Boolean(e.quadro) && pedidas.has("quadro_identificacao");
  if (comQuadro) partes.push(`### Quadro de identificação\n${e.quadro}`);
  const comMatriz = Boolean(e.matriz) && pedidas.has("matriz_tsv");
  if (comMatriz) partes.push(`### Matriz curricular (tabela em TSV, colunas separadas por tabulação)\n${e.matriz}`);
  const comIndice = Boolean(e.ementario) && pedidas.has("indice_ementario");
  if (comIndice)
    partes.push(`### Índice do ementário (contagens feitas pelo código; confira no texto)\n${e.ementario}`);
  const comInteiro = Boolean(e.ementarioInteiro) && comEmentarioInteiro;
  if (comInteiro) partes.push(`### Ementário, componente a componente\n${AVISO_EMENTARIO}\n\n${e.ementarioInteiro}`);
  const comAgrupada = Boolean(e.bibliografiaAgrupada) && comEmentarioInteiro;
  if (comAgrupada)
    partes.push(
      `### Bibliografia fora dos componentes (o PPC a agrupa por área ou eixo, não por componente)\n${e.bibliografiaAgrupada}`,
    );
  return {
    texto: partes.length ? `## Partes do PPC extraídas pelo código\n\n${partes.join("\n\n")}` : "",
    excluirLinhas: new Set(comQuadro ? e.quadroInteiras : []),
    semTabelaEm: comMatriz ? TIPOS_MATRIZ : new Set(),
    semLinhas: new Set([
      ...(comInteiro ? e.ementarioLinhas : []),
      ...(comAgrupada ? e.bibliografiaAgrupadaLinhas : []),
    ]),
    // Só o texto do PPC: o aviso, as notas e os rótulos do código não valem como prova de leitura.
    ementario: [comInteiro ? e.ementarioDoPpc : "", comAgrupada ? e.bibliografiaAgrupada : ""]
      .filter(Boolean)
      .join("\n\n"),
  };
}

/**
 * As estruturas declaradas por **uma única ficha** (`ficha.escopo.estruturas`, mais o ementário
 * inteiro quando `soDoEmentario(ficha.escopo)`). Usado tanto nas opções do recorte da ficha quanto
 * em `alvosPorFicha`, para impedir que uma ficha cite estruturas entregues apenas a outra do lote.
 */
export function estruturasDaFicha(ficha: { readonly escopo: EscopoFicha }, e: EstruturaPpc): ComumDoBloco {
  return montarEstruturas(new Set(ficha.escopo.estruturas ?? []), soDoEmentario(ficha.escopo), e);
}

/**
 * O comum de um bloco: a união das estruturas declaradas em `ficha.escopo.estruturas` pelas fichas
 * do bloco (e o ementário inteiro quando alguma ficha é `soDoEmentario`), impresso uma vez no pedido.
 * Cada ficha continua confinada em código ao seu próprio `estruturasDaFicha` (`alvosPorFicha`).
 */
export function comumDoBloco(fichas: readonly { readonly escopo: EscopoFicha }[], e: EstruturaPpc): ComumDoBloco {
  const pedidas = new Set<NomeEstruturaPpc>();
  let comEmentarioInteiro = false;
  for (const f of fichas) {
    for (const est of f.escopo.estruturas ?? []) pedidas.add(est);
    if (soDoEmentario(f.escopo)) comEmentarioInteiro = true;
  }
  return montarEstruturas(pedidas, comEmentarioInteiro, e);
}

/**
 * As opções do recorte de uma ficha com as estruturas dela. Quem confere a forma das referências (ABNT)
 * no ementário recebe as linhas como estão no PPC, com o endereço e a data de acesso que o ementário
 * enxuto corta; as outras fichas não as recebem de novo.
 */
export const opcoesDoRecorte = (ficha: { readonly termos: readonly string[] }, comum: ComumDoBloco): ComumDoBloco =>
  ficha.termos.some((t) => dobrar(t).includes("abnt")) ? { ...comum, semLinhas: new Set() } : comum;

/**
 * O recorte de uma ficha do ementário com o ementário inteiro do comum como a seção dela: o pedido não
 * o repete, mas a prova de leitura (a conferência da ausência, a contestação) o encontra.
 */
export const naSecaoDoComum = (
  ficha: { readonly escopo: EscopoFicha },
  recorte: RecorteFicha,
  comum: Pick<ComumDoBloco, "ementario">,
): RecorteFicha =>
  comum.ementario && soDoEmentario(ficha.escopo) ? { ...recorte, secaoNoComum: comum.ementario } : recorte;
