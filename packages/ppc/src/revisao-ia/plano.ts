/**
 * Revisão com IA: o plano da revisão, em código e sem IA.
 *
 * Depois da pré-conferência em código (as 12 fichas `hibrido`), as fichas de IA (mais eventuais
 * fichas `hibrido` escaladas) vão à IA em **blocos**, cada um numa sessão curta do motor, sem
 * ferramentas, com o contexto já pronto:
 *
 * - **Locais** (`escopo.tipo === "local"`): lotes isolados de até `TAMANHO_LOTE_LOCAL` fichas do
 *   mesmo `tema_ui` (e quebráveis por tamanho via `particionarBlocosLocais` acima de
 *   `LIMITE_LOTE_LOCAL_CHARS`); cada ficha recebe estritamente seu próprio recorte de `escopo.secoes`
 *   e só pode citar evidências dele e das `escopo.estruturas` que declara;
 * - **Transversais** (`escopo.tipo === "transversal"`): divididos em 2 blocos no fim —
 *   `transversal-consistencia` (contradições objetivas entre seções) e `transversal-coerencia`
 *   (alinhamento pedagógico e institucional) — sobre as `escopo.pontas`, `escopo.estruturas` e os
 *   resultados já conferidos.
 *
 * Os temas seguem a ordem de `TEMAS` (`temas.ts`, alinhada aos 12 `TEMAS_UI`). O modo **rápido**
 * leva as fichas `bloqueante`, as dos temas em `TEMAS_RAPIDO` e as `hibrido` escaladas; o
 * **completo**, todas as fichas `ia` e as `hibrido` escaladas.
 *
 * Tudo aqui é função pura sobre dados planos: o servidor busca as fichas, as seções e o contexto
 * normativo no `kb.sqlite` e grava o plano, para que a revisão retome sem refazê-lo.
 */
import * as Schema from "effect/Schema";
import {
  ehModoExecucao,
  type EscopoFicha,
  esquemaEscopoFicha,
  type ModoExecucao,
  SUBTIPOS_TRANSVERSAL,
  type SubtipoTransversal,
} from "@simplifica-if/kb/revisao-ppc/constantes";
import { ORDEM_ANTES_DE_COMECAR, ORDEM_CRUZAMENTOS, ordemDoEscopo, tituloDoTema } from "../temas.ts";
import { ESTADOS_IA } from "./resposta.ts";

const decodificarEscopo = Schema.decodeUnknownSync(esquemaEscopoFicha);

/** O que a revisão com IA usa de uma ficha da revisão de PPC (o JSON canônico, campos lidos). */
export type FichaIa = {
  id: string;
  titulo: string;
  criticidade: string;
  modo: ModoExecucao;
  escopo: EscopoFicha;
  pergunta: string;
  rubrica: string;
  atende?: string | undefined;
  a_conferir?: string | undefined;
  nao_atende?: string | undefined;
  estados_permitidos: string[];
  /** Termos de busca (`consultas` e `ancoras_semanticas` da ficha), para pontuar e localizar trechos. */
  termos: string[];
};

/** Lê uma ficha do JSON canônico (o `dados_json` da tabela `revisao_ppc_fichas` do `kb.sqlite`). */
export function fichaIa(json: Record<string, unknown>): FichaIa {
  const texto = (v: unknown) => (typeof v === "string" ? v : "");
  const lista = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
  const execucao = (json["execucao"] ?? {}) as { modo?: unknown };
  const modo: ModoExecucao = ehModoExecucao(execucao.modo) ? execucao.modo : "ia";
  const escopo = structuredClone(decodificarEscopo(json["escopo"]));
  return {
    id: texto(json["id"]),
    titulo: texto(json["titulo"]),
    criticidade: texto(json["criticidade"]),
    modo,
    escopo,
    pergunta: texto(json["pergunta"]),
    rubrica: texto(json["rubrica"]),
    atende: texto(json["atende"]) || undefined,
    a_conferir: texto(json["a_conferir"]) || undefined,
    nao_atende: texto(json["nao_atende"]) || undefined,
    estados_permitidos: lista(json["estados_permitidos"]).length ? lista(json["estados_permitidos"]) : [...ESTADOS_IA],
    termos: [...new Set([...lista(json["consultas"]), ...lista(json["ancoras_semanticas"])])],
  };
}

export type ModoRevisaoIa = "rapido" | "completo";
export type TipoBloco = "local" | "transversal";

export type Bloco = {
  /**
   * `local-01-1` (tema 1, primeiro lote local), `transversal-consistencia` ou
   * `transversal-coerencia`.
   */
  id: string;
  tipo: TipoBloco;
  /** Preenchido apenas nos blocos `transversal` (`"consistencia"` ou `"coerencia"`). */
  subtipo?: SubtipoTransversal | undefined;
  tema: string;
  ordemTema: number;
  fichas: string[];
};

/** Temas do modo rápido: os que mais fazem a PROENS devolver PPC. */
export const TEMAS_RAPIDO: readonly string[] = [
  "Identificação e oferta",
  "Organização curricular e matriz",
  "Ementário e bibliografias",
];

/** Máximo de fichas locais por lote antes da checagem de teto de caracteres. */
export const TAMANHO_LOTE_LOCAL = 6;

/** Teto aproximado de caracteres das seções/recortes de um lote local antes de quebrar em outro lote. */
export const LIMITE_LOTE_LOCAL_CHARS = 32_000;

/**
 * As fichas que a IA avalia no modo: as `hibrido` só entram quando escaladas pela pré-conferência
 * (`escaladas`); no rápido, as `bloqueante`, as locais dos `TEMAS_RAPIDO` e as `hibrido` escaladas.
 */
export function fichasDoModo(
  fichas: readonly FichaIa[],
  modo: ModoRevisaoIa,
  escaladas?: ReadonlySet<string>,
): FichaIa[] {
  return fichas.filter((f) => {
    if (f.modo === "hibrido") return escaladas?.has(f.id) ?? false;
    if (modo === "completo") return true;
    return (
      f.criticidade === "bloqueante" ||
      (f.escopo.tipo === "local" && TEMAS_RAPIDO.includes(tituloDoTema(ordemDoEscopo(f.escopo))))
    );
  });
}

const dois = (n: number) => String(n).padStart(2, "0");

/**
 * Os blocos na ordem de `TEMAS`:
 * - em cada tema local (`1..11`), lotes isolados de até `tamanhoLote` fichas (incluindo `hibrido` escaladas);
 * - no fim (`ORDEM_CRUZAMENTOS`), até 2 blocos transversais: `transversal-consistencia` e `transversal-coerencia`.
 */
export function planejarBlocos(
  fichas: readonly FichaIa[],
  modo: ModoRevisaoIa,
  tamanhoLote = TAMANHO_LOTE_LOCAL,
  escaladas?: ReadonlySet<string>,
): Bloco[] {
  const doModo = fichasDoModo(fichas, modo, escaladas);
  const blocos: Bloco[] = [];
  for (let ordemTema = ORDEM_ANTES_DE_COMECAR + 1; ordemTema < ORDEM_CRUZAMENTOS; ordemTema++) {
    const doTema = doModo
      .filter((f) => f.escopo.tipo === "local" && ordemDoEscopo(f.escopo) === ordemTema)
      .map((f) => f.id);
    const tema = tituloDoTema(ordemTema);
    for (let i = 0; i * tamanhoLote < doTema.length; i++) {
      blocos.push({
        id: `local-${dois(ordemTema)}-${i + 1}`,
        tipo: "local",
        tema,
        ordemTema,
        fichas: doTema.slice(i * tamanhoLote, (i + 1) * tamanhoLote),
      });
    }
  }
  const temaCruzamentos = tituloDoTema(ORDEM_CRUZAMENTOS);
  for (const subtipo of SUBTIPOS_TRANSVERSAL) {
    const ids = doModo.filter((f) => f.escopo.tipo === "transversal" && f.escopo.subtipo === subtipo).map((f) => f.id);
    if (ids.length) {
      blocos.push({
        id: `transversal-${subtipo}`,
        tipo: "transversal",
        subtipo,
        tema: temaCruzamentos,
        ordemTema: ORDEM_CRUZAMENTOS,
        fichas: ids,
      });
    }
  }
  return blocos;
}

/**
 * Quebra lotes locais quando a soma dos tamanhos das fichas do lote (ex.: recortes ou seções únicas)
 * ultrapassa `limiteChars` (padrão: `LIMITE_LOTE_LOCAL_CHARS`), renumerando os lotes de cada tema
 * (`local-05-1`, `local-05-2`, …). Blocos transversais passam intactos.
 */
export function particionarBlocosLocais(
  blocos: readonly Bloco[],
  tamanhoDaFicha: (fichaId: string) => number,
  limiteChars = LIMITE_LOTE_LOCAL_CHARS,
): Bloco[] {
  const saida: Bloco[] = [];
  const indicePorTema = new Map<number, number>();
  const proximoId = (ordemTema: number) => {
    const n = (indicePorTema.get(ordemTema) ?? 0) + 1;
    indicePorTema.set(ordemTema, n);
    return `local-${dois(ordemTema)}-${n}`;
  };
  for (const bloco of blocos) {
    if (bloco.tipo !== "local" || bloco.fichas.length <= 1) {
      saida.push(bloco.tipo === "local" ? { ...bloco, id: proximoId(bloco.ordemTema) } : bloco);
      continue;
    }
    let atual: string[] = [];
    let acumulado = 0;
    for (const id of bloco.fichas) {
      const tam = Math.max(0, tamanhoDaFicha(id));
      if (atual.length > 0 && acumulado + tam > limiteChars) {
        saida.push({ ...bloco, id: proximoId(bloco.ordemTema), fichas: atual });
        atual = [id];
        acumulado = tam;
      } else {
        atual.push(id);
        acumulado += tam;
      }
    }
    if (atual.length > 0) saida.push({ ...bloco, id: proximoId(bloco.ordemTema), fichas: atual });
  }
  return saida;
}

/** As fichas de IA que o modo deixa de fora. */
export function fichasForaDoModo(
  fichas: readonly FichaIa[],
  modo: ModoRevisaoIa,
  escaladas?: ReadonlySet<string>,
): FichaIa[] {
  const dentro = new Set(fichasDoModo(fichas, modo, escaladas).map((f) => f.id));
  return fichas.filter((f) => f.modo !== "hibrido" && !dentro.has(f.id));
}

/* ============================================================ recortes */

/** Uma seção do PPC, com o texto e as linhas (1-based) no Markdown. */
export type SecaoTexto = {
  titulo: string;
  linhaInicio: number;
  linhaFim: number;
  texto: string;
  /** O tipo de seção do `kb` (taxonomia `tecnico`), quando se sabe. */
  tipo?: string | undefined;
  /** A seção veio diretamente do escopo declarado da ficha (`escopo:<tipo>`), não só do fallback de busca. */
  doEscopo?: boolean | undefined;
};

/** Teto do recorte de uma ficha local (1–3 seções focadas cabem inteiras na grande maioria dos PPCs). */
export const LIMITE_RECORTE_LOCAL = 10_000;

/** Teto do recorte de uma ficha transversal (cobre 2–4 pontas distintas). */
export const LIMITE_RECORTE_TRANSVERSAL = 12_000;

const LIMITE_PARAGRAFO = 2500;

/**
 * Minúsculas, sem acento e sem marcação, com espaços simples. O `<br>` da célula é espaço; o negrito e o
 * itálico somem sem deixar espaço ("**JavaScript**:" é "javascript:", como no Word); a barra da tabela,
 * o título, a citação e o sublinhado de dentro de um nome viram espaço.
 */
export const dobrar = (texto: string) =>
  texto
    .replace(/<br\s*\/?>/gi, " ")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[*`]/g, "")
    // O sublinhado do itálico ("_Web_") some; o de dentro de um nome ("carga_horaria_total") é espaço.
    .replace(/(?<![\p{L}\d])_+|_+(?![\p{L}\d])/gu, "")
    .replace(/[_|#>]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const MARCA_RETIRADA = "[trecho retirado pelo Simplifica IF: texto dirigido a sistemas de IA]";

/** A triagem retirou texto dirigido a IA deste Markdown (a revisão humana fica obrigatória). */
export const teveTextoParaIa = (markdown: string) => markdown.includes(MARCA_RETIRADA);

/**
 * O Markdown com as linhas de texto dirigido a IA (a triagem da pré-conferência) trocadas por uma
 * marca. As linhas não mudam de número: a seção e a conferência dos trechos continuam valendo.
 */
export function retirarTextoParaIa(markdown: string, linhas: readonly number[]): string {
  if (!linhas.length) return markdown;
  const alvo = new Set(linhas);
  return markdown
    .split("\n")
    .map((linha, i) => (alvo.has(i + 1) ? MARCA_RETIRADA : linha))
    .join("\n");
}

function paragrafos(texto: string): string[] {
  return texto
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter((p) => p.length > 0)
    .map((p) => (p.length > LIMITE_PARAGRAFO ? `${p.slice(0, LIMITE_PARAGRAFO)} […]` : p));
}

const contar = (termos: readonly string[], texto: string) => {
  const dobrado = ` ${dobrar(texto)} `;
  return termos.filter((t) => dobrado.includes(` ${t}`)).length;
};

/** O texto da seção sem as linhas de tabela (quando a matriz vai à parte, em TSV). */
const semTabela = (texto: string) =>
  texto
    .split("\n")
    .filter((l) => !l.trim().startsWith("|"))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

/**
 * O texto da seção sem as linhas do Markdown (desde 1) que o comum do bloco já traz (o ementário
 * inteiro). O texto da seção são as linhas do corpo até `linhaFim`, sem as vazias das pontas: a última
 * linha dele é a `linhaFim`.
 */
export function semAsLinhas(secao: Pick<SecaoTexto, "texto" | "linhaFim">, linhas?: ReadonlySet<number>): string {
  if (!linhas?.size || !secao.texto) return secao.texto;
  const doTexto = secao.texto.split("\n");
  const primeira = secao.linhaFim - doTexto.length + 1;
  const restam = doTexto.filter((_, i) => !linhas.has(primeira + i));
  if (restam.length === doTexto.length) return secao.texto;
  return restam
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export type OpcoesRecorte = {
  limite?: number;
  /** Seções (pela linha do título) que as estruturas já trazem inteiras (o quadro): ficam de fora aqui. */
  excluirLinhas?: ReadonlySet<number>;
  /** Tira as linhas de tabela das seções destes tipos (a matriz, que vai à parte em TSV). */
  semTabelaEm?: ReadonlySet<string>;
  /** Linhas do Markdown que as estruturas já trazem (o ementário inteiro): saem das seções. */
  semLinhas?: ReadonlySet<number>;
};

const LIMITE_PRIMEIRO_PARAGRAFO = 1200;
const FIGURA_NO_TITULO = /representacao grafica|fluxograma|figura|organograma|imagem/;
const FIGURA = "(seção sem texto no documento convertido: provavelmente só uma figura, que a conversão não lê)";

/**
 * O recorte de uma ficha, guiado pela estrutura e pelo `escopo`. As seções vêm do `escopo` da ficha
 * (`escopo.secoes` ou `escopo.pontas`) ou do fallback por busca e são pontuadas pelos termos dela
 * **no título** (peso 3: num quadro de identificação, o rótulo está no título e o valor no corpo) e
 * no corpo, mais 1 se vieram diretamente do escopo (`doEscopo`).
 *
 * 1. Cobertura: cada tipo de seção do escopo da ficha entra com o primeiro parágrafo da sua seção
 *    mais pontuada (uma transversal precisa de todas as pontas, não de três pedaços da maior seção).
 * 2. Preenchimento: as seções entram inteiras, da mais pontuada à menos, enquanto cabem em `limite`; a
 *    que não cabe entra com o primeiro parágrafo e os de mais termos. Uma seção que não cabe não para a
 *    escolha: uma menor, mais abaixo, ainda pode caber.
 *
 * Sem nenhuma seção pontuada, o começo da primeira (`achou: false`).
 */
export function recorteDaFicha(ficha: FichaIa, secoes: readonly SecaoTexto[], opcoes: OpcoesRecorte = {}) {
  const limite =
    opcoes.limite ?? (ficha.escopo.tipo === "transversal" ? LIMITE_RECORTE_TRANSVERSAL : LIMITE_RECORTE_LOCAL);
  const termos = [...new Set(ficha.termos.map(dobrar).filter((t) => t.length >= 4))];
  const candidatas = secoes
    .filter((s) => !opcoes.excluirLinhas?.has(s.linhaInicio))
    .map((s) => ({ ...s, texto: semAsLinhas(s, opcoes.semLinhas), inteira: s.texto }))
    // A seção que o comum já traz toda (o ementário) não entra nem pelo título.
    .filter((s) => s.texto || !s.inteira)
    .map((s, ordem) => {
      const texto = s.tipo && opcoes.semTabelaEm?.has(s.tipo) ? semTabela(s.texto) : s.texto;
      // Seção de figura sem corpo (a representação gráfica): entra com a nota. Outro título vazio (um
      // subtítulo da matriz) não entra.
      const corpo = texto.trim() ? texto : FIGURA_NO_TITULO.test(dobrar(s.titulo)) ? FIGURA : "";
      return {
        s,
        ordem,
        texto: corpo,
        pontos: 3 * contar(termos, s.titulo) + contar(termos, texto) + (s.doEscopo ? 1 : 0),
      };
    })
    // Sem corpo, a seção é só o título ("6.7 EMENTÁRIO", com os componentes nas seções seguintes): não
    // entra, senão o recorte sai com o título e nada, e conta como seção achada.
    .filter((c) => c.texto !== "");
  const pontuadas = candidatas.filter((c) => c.pontos > 0).sort((a, b) => b.pontos - a.pontos || a.ordem - b.ordem);
  const escolhidas = new Map<number, { ordem: number; texto: string; s: SecaoTexto }>();
  let tamanho = 0;
  const por = (ordem: number, s: SecaoTexto, texto: string) => {
    tamanho += texto.length - (escolhidas.get(ordem)?.texto.length ?? 0);
    escolhidas.set(ordem, { ordem, texto, s });
  };

  const tiposVistos = new Set<string>();
  for (const c of pontuadas) {
    if (!c.s.doEscopo || !c.s.tipo || tiposVistos.has(c.s.tipo)) continue;
    tiposVistos.add(c.s.tipo);
    const primeiro = paragrafos(c.texto)[0] ?? "";
    const texto =
      primeiro.length > LIMITE_PRIMEIRO_PARAGRAFO ? `${primeiro.slice(0, LIMITE_PRIMEIRO_PARAGRAFO)} […]` : primeiro;
    const final = texto.length < c.texto.length ? `${texto}\n[… seção encurtada …]` : texto;
    if (tamanho + final.length <= limite) por(c.ordem, c.s, final);
  }

  for (const c of pontuadas) {
    const atual = escolhidas.get(c.ordem)?.texto.length ?? 0;
    const sobra = limite - tamanho + atual;
    if (c.texto.length <= sobra) {
      por(c.ordem, c.s, c.texto);
      continue;
    }
    if (sobra - atual < 400) continue;
    // A seção não cabe: o primeiro parágrafo e os de mais termos, na ordem do documento.
    const ps = paragrafos(c.texto).map((texto, i) => ({
      texto,
      i,
      pontos: i === 0 ? Infinity : contar(termos, texto),
    }));
    const dentro: typeof ps = [];
    let usado = 0;
    for (const p of [...ps].sort((a, b) => b.pontos - a.pontos || a.i - b.i)) {
      if (p.pontos === 0) break;
      if (usado + p.texto.length > sobra) continue;
      dentro.push(p);
      usado += p.texto.length;
    }
    if (!dentro.length) continue;
    dentro.sort((a, b) => a.i - b.i);
    por(c.ordem, c.s, `${dentro.map((p) => p.texto).join("\n\n")}\n[… seção encurtada …]`);
  }

  const achou = escolhidas.size > 0;
  if (!achou && candidatas[0]) {
    const primeira = candidatas[0];
    return {
      achou,
      texto: `### ${primeira.s.titulo} (linhas ${primeira.s.linhaInicio}–${primeira.s.linhaFim})\n${primeira.texto.slice(0, Math.floor(limite / 2))}`,
    };
  }
  return {
    achou,
    texto: [...escolhidas.values()]
      .sort((a, b) => a.ordem - b.ordem)
      .map((e) => `### ${e.s.titulo} (linhas ${e.s.linhaInicio}–${e.s.linhaFim})\n${e.texto}`)
      .join("\n\n"),
  };
}
