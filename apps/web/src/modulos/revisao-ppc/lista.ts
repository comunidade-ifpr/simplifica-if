/**
 * A lista de pendências da revisão de PPC como a tela a lê, em funções puras: a gravidade (corrigir ou
 * conferir), o que ainda pede trabalho, as contagens da frase-resultado, a ordem da lista, os temas da
 * coluna da esquerda, os grupos da régua e as frases curtas (localização, curso, arquivo novo).
 */
import type { CnctDoIndice } from "@simplifica-if/contratos-app";
import {
  type CriterioRevisao,
  type EscopoCriterio,
  type EstadoCriterio,
  type ListaPendencias,
  type PendenciaRevisao,
  type PendenciaViva,
  type ResultadoArquivoNovo,
  type ResultadoRevisaoPpc,
  TEMAS_UI,
} from "@simplifica-if/contratos-app/modulos/revisao-ppc";
import { normalizar } from "../../explorar/normalizar.ts";
import { plural } from "../../lib/texto.ts";

/**
 * A versão do PPC revisado para o painel de leitura: o arquivo (`sha256`) e o conjunto das pendências,
 * de que dependem o texto e as âncoras. Muda com o arquivo novo, a leitura com IA ou outro curso, e não
 * com "Feito": o painel só lê de novo quando o que ele mostra mudou.
 */
export function versaoDoPpc(lista: Pick<ListaPendencias, "sha256" | "pendencias">): string {
  let h = 0x811c9dc5;
  for (const c of lista.pendencias
    .map((p) => p.chave)
    .sort()
    .join("|")) {
    h ^= c.codePointAt(0)!;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `${lista.sha256.slice(0, 12)}-${h.toString(16).padStart(8, "0")}`;
}

/** O tipo dos links do módulo: `ifpr://revisao-ppc/<lista>/…`, registrado na composição (`linksDeModulo.ts`). */
export const TIPO_LINK = "revisao-ppc";

/** Ordem do tema transversal ("Cruzamentos entre seções") na navegação e na régua. */
export const ORDEM_CRUZAMENTOS = TEMAS_UI.length;

/** Título do grupo transversal na ordenação por documento e no relatório. */
export const TITULO_CRUZAMENTOS = "Cruzamentos entre seções";

/**
 * O link do PPC revisado (`versaoDoPpc`), para "Abrir PPC ao lado"; com `ancoraId` (`p-<chave>` ou
 * `p-<chave>~<i>`), aponta diretamente para a evidência ou seção no Markdown.
 */
export const linkDoPpc = (lista: string, versao: string, ancoraId?: string): string =>
  ancoraId === undefined
    ? `ifpr://${TIPO_LINK}/${lista}/${versao}`
    : `ifpr://${TIPO_LINK}/${lista}/${versao}#${ancoraId}`;

/** O id da âncora de uma evidência no documento revisado (`p-<chave>` nas locais de ponta única; `p-<chave>~<i>` em transversais ou múltiplas). */
export const idAncoraEvidencia = (chave: string, indice: number, total: number, escopo: EscopoCriterio): string =>
  escopo === "transversal" || total > 1 ? `p-${chave}~${indice}` : `p-${chave}`;

/** O link da ficha do critério `ficha` (`formacao-pedagogica-docente`) na revisão `lista`, aberta no painel. */
export const linkDoCriterio = (lista: string, ficha: string): string =>
  `ifpr://${TIPO_LINK}/${lista}/criterio/${ficha}`;

/** O critério de um link do módulo (`<lista>/criterio/<ID>`, sem o tipo), ou nada (o PPC). */
export function criterioDoCaminho(caminho: string): { readonly lista: string; readonly id: string } | undefined {
  const m = /^([^/]+)\/criterio\/([^/]+)$/.exec(caminho);
  return m === null ? undefined : { lista: m[1]!, id: m[2]! };
}

/** O id da linha da pendência na lista (o botão dela é `<id>-botao`). */
export const idDaLinha = (chave: string): string => `pendencia-${chave.replace(/[^\w-]/g, "_")}`;

/** A pendência da triagem não é critério da revisão: não tem ficha para abrir. */
export const temFichaDeCriterio = (ficha: string): boolean => ficha !== "TRIAGEM";

export type Gravidade = "corrigir" | "conferir";

export const gravidadeDe = (p: PendenciaRevisao): Gravidade => (p.estado === "nao_atende" ? "corrigir" : "conferir");

/** A pendência ainda pede trabalho da pessoa: aberta, ou mantida depois de ela discordar. */
export const pendente = (v: PendenciaViva): boolean => v.situacao === "aberta" || v.situacao === "contestada_mantida";

/**
 * A pendência fica no bloqueio "Qual é o curso?", fora da lista principal: depende do curso no CNCT, que
 * não foi identificado.
 */
export const noBloqueio = (resultado: ResultadoRevisaoPpc, v: PendenciaViva): boolean =>
  v.pendencia.dependeDoCurso && resultado.curso.cnct === null;

/** As pendências da lista principal (sem as do bloqueio). */
export const principais = (lista: ListaPendencias): ReadonlyArray<PendenciaViva> =>
  lista.pendencias.filter((v) => !noBloqueio(lista.resultado, v));

/** As pendências que esperam o curso. */
export const doBloqueio = (lista: ListaPendencias): ReadonlyArray<PendenciaViva> =>
  lista.pendencias.filter((v) => noBloqueio(lista.resultado, v));

export interface Contagens {
  /** Pendentes da lista principal com estado `nao_atende`. */
  readonly corrigir: number;
  /** Pendentes da lista principal com estado `a_conferir`. */
  readonly conferir: number;
  /** "Feito": as resolvidas da lista principal. */
  readonly feitas: number;
  /** As da lista principal que contam para "N de M feitas" (as retiradas ficam de fora). */
  readonly total: number;
}

export function contagens(lista: ListaPendencias): Contagens {
  const lidas = principais(lista);
  const abertas = lidas.filter(pendente);
  const corrigir = abertas.filter((v) => v.pendencia.estado === "nao_atende").length;
  return {
    corrigir,
    conferir: abertas.length - corrigir,
    feitas: lidas.filter((v) => v.situacao === "resolvida").length,
    total: lidas.filter((v) => v.situacao !== "contestada_aceita").length,
  };
}

/** O resultado passou pela leitura com IA, inteira ou em parte (mesmo que ela tenha deixado tudo para conferir). */
export const passouPelaIa = (r: ResultadoRevisaoPpc): boolean => r.leituraIa !== "nenhuma";

/** Os critérios que ninguém leu ainda (nem o código nem a IA): o que a faixa da IA oferece ler. */
export const naoLidos = (r: ResultadoRevisaoPpc): number => r.criterios.filter((c) => c.estado === "nao_lido").length;

/** As chaves que a lista nova tem e a anterior não: as pendências que chegaram com a leitura com IA. */
export const chavesNovas = (antes: ListaPendencias, depois: ListaPendencias): ReadonlyArray<string> => {
  const conhecidas = new Set(antes.pendencias.map((v) => v.chave));
  return depois.pendencias.filter((v) => !conhecidas.has(v.chave)).map((v) => v.chave);
};

/** Quantos critérios alguém decidiu (o código ou a IA): os que não estão `nao_lido`. */
export const criteriosLidos = (r: ResultadoRevisaoPpc): number =>
  r.criterios.filter((c) => c.estado !== "nao_lido").length;

/**
 * A frase-resultado, honesta sobre a cobertura: "3 pendências para corrigir e 8 para conferir, nos 12
 * critérios que o app confere sozinho." Conta pendências (as da lista principal), e a régua, critérios:
 * um critério pode dar mais de uma pendência, e uma pendência, valer para mais de um critério. Depois da
 * IA, "… em 84 critérios" (ou "em 60 de 84", se a leitura deixou critérios de fora). Sem pendências, diz
 * que nada apareceu nos critérios lidos, sem afirmar aprovação.
 */
export function fraseResultado(lista: ListaPendencias): string {
  const r = lista.resultado;
  const c = contagens(lista);
  const lidos = criteriosLidos(r);
  const onde = !passouPelaIa(r)
    ? r.conferidos === 1
      ? "no critério que o app confere sozinho"
      : `nos ${r.conferidos} critérios que o app confere sozinho`
    : lidos < r.totalCriterios
      ? `em ${lidos} de ${r.totalCriterios} critérios`
      : `em ${plural(r.totalCriterios, "critério", "critérios")}`;
  if (c.corrigir + c.conferir === 0)
    return c.total === 0
      ? `Nada apareceu para corrigir nem para conferir ${onde}.`
      : `Nada mais para corrigir nem para conferir ${onde}.`;
  const pendencias = (n: number) => plural(n, "pendência", "pendências");
  if (c.corrigir === 0) return `Nada para corrigir e ${pendencias(c.conferir)} para conferir, ${onde}.`;
  if (c.conferir === 0) return `${pendencias(c.corrigir)} para corrigir, ${onde}.`;
  return `${pendencias(c.corrigir)} para corrigir e ${c.conferir} para conferir, ${onde}.`;
}

/** "4 de 11 feitas". */
export const textoFeitas = (c: Contagens): string => `${c.feitas} de ${c.total} ${c.total === 1 ? "feita" : "feitas"}`;

export type TipoOrdenacao = "prioridade" | "documento";

/** Normaliza texto para busca rápida (sem acentos, minúsculas). */
const normalizarBusca = (texto: string): string =>
  texto
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

/** A seção principal de uma pendência (primeira evidência com seção, ou `secaoAlvo`). */
const secaoPrincipal = (p: PendenciaRevisao): string | null =>
  p.evidencias.find((e) => e.secao !== null && e.secao.trim() !== "")?.secao ?? p.secaoAlvo;

/** Confere se a pendência casa com a busca rápida (seções, evidências, papéis, título, explicação, critério ou tema). */
export function correspondeBusca(viva: PendenciaViva, consulta: string): boolean {
  const termos = normalizarBusca(consulta).trim().split(/\s+/).filter(Boolean);
  if (termos.length === 0) return true;
  const p = viva.pendencia;
  const evidencias = p.evidencias.flatMap((e) => [e.secao ?? "", e.trecho, e.papel ?? ""]);
  const alvo = normalizarBusca(
    [p.secaoAlvo ?? "", ...evidencias, p.titulo, p.explicacao ?? "", p.ficha, p.tituloFicha, p.tema].join(" "),
  );
  return termos.every((t) => alvo.includes(t));
}

/**
 * Extrai a numeração hierárquica inicial de uma seção ("2.2.1 Objetivo geral" → [2, 2, 1]).
 * Seções sem número vão depois das numeradas, ordenadas pelo nome; `null` (documento todo) vai no fim.
 */
function chaveSecaoNatural(secao: string | null): {
  readonly grupo: number;
  readonly nums: number[];
  readonly texto: string;
} {
  if (secao === null || secao.trim() === "") return { grupo: 2, nums: [], texto: "" };
  const limpo = secao.trim();
  const match = limpo.match(/^(\d+(?:\.\d+)*)\b/);
  if (match !== null) {
    return {
      grupo: 0,
      nums: match[1]!.split(".").map((n) => Number(n)),
      texto: normalizarBusca(limpo),
    };
  }
  return { grupo: 1, nums: [], texto: normalizarBusca(limpo) };
}

function compararSecoes(a: string | null, b: string | null): number {
  const ca = chaveSecaoNatural(a);
  const cb = chaveSecaoNatural(b);
  if (ca.grupo !== cb.grupo) return ca.grupo - cb.grupo;
  const tam = Math.max(ca.nums.length, cb.nums.length);
  for (let i = 0; i < tam; i++) {
    const na = ca.nums[i];
    const nb = cb.nums[i];
    if (na === undefined) return -1;
    if (nb === undefined) return 1;
    if (na !== nb) return na - nb;
  }
  return ca.texto.localeCompare(cb.texto, "pt-BR");
}

/**
 * A ordem da lista:
 * - `prioridade` (padrão): o que pede trabalho antes do que já foi feito ou retirado; dentro de cada parte,
 *   corrigir antes de conferir, e depois a ordem do parecer.
 * - `documento`: ordem real no texto do PPC (`posicoes`, linha de início de cada pendência no Markdown) com
 *   fallback pela numeração hierárquica da seção (`1.1.1` → `2.2.1` → `2.2.2` → `5.1` → `9`).
 */
export function ordenar(
  pendencias: ReadonlyArray<PendenciaViva>,
  modo: TipoOrdenacao = "prioridade",
  posicoes?: ReadonlyMap<string, number>,
): ReadonlyArray<PendenciaViva> {
  if (modo === "documento") {
    return [...pendencias].sort((a, b) => {
      const ta = a.pendencia.escopo === "transversal" ? 1 : 0;
      const tb = b.pendencia.escopo === "transversal" ? 1 : 0;
      if (ta !== tb) return ta - tb;
      if (ta === 1) {
        const ga = gravidadeDe(a.pendencia) === "corrigir" ? 0 : 1;
        const gb = gravidadeDe(b.pendencia) === "corrigir" ? 0 : 1;
        if (ga !== gb) return ga - gb;
      }
      const la = posicoes?.get(a.chave);
      const lb = posicoes?.get(b.chave);
      if (la !== undefined && lb !== undefined && la !== lb) return la - lb;
      if (la !== undefined && lb === undefined) return -1;
      if (la === undefined && lb !== undefined) return 1;
      const cmpSecao = compararSecoes(secaoPrincipal(a.pendencia), secaoPrincipal(b.pendencia));
      if (cmpSecao !== 0) return cmpSecao;
      const ga = gravidadeDe(a.pendencia) === "corrigir" ? 0 : 1;
      const gb = gravidadeDe(b.pendencia) === "corrigir" ? 0 : 1;
      return ga - gb;
    });
  }
  const chave = (v: PendenciaViva) => [
    v.situacao === "resolvida" || v.situacao === "contestada_aceita" ? 1 : 0,
    gravidadeDe(v.pendencia) === "corrigir" ? 0 : 1,
    v.pendencia.ordemTema,
  ];
  return [...pendencias].sort((a, b) => {
    const [x, y] = [chave(a), chave(b)];
    for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i]! - y[i]!;
    return 0;
  });
}

export interface GrupoSecao {
  /** Rótulo da seção no PPC ("Cruzamentos entre seções" para transversais; "Documento todo / ausências" quando sem seção). */
  readonly secao: string;
  readonly transversal: boolean;
  readonly itens: ReadonlyArray<PendenciaViva>;
}

/** Agrupa pendências já ordenadas por `ordenar(..., "documento")` preservando a ordem de aparição no texto. */
export function agruparPorSecao(pendencias: ReadonlyArray<PendenciaViva>): ReadonlyArray<GrupoSecao> {
  const grupos = new Map<string, { transversal: boolean; itens: PendenciaViva[] }>();
  for (const v of pendencias) {
    const transversal = v.pendencia.escopo === "transversal";
    const rotulo = transversal
      ? TITULO_CRUZAMENTOS
      : secaoPrincipal(v.pendencia)?.trim() || "Documento todo / ausências";
    const grupo = grupos.get(rotulo);
    if (grupo !== undefined) grupo.itens.push(v);
    else grupos.set(rotulo, { transversal, itens: [v] });
  }
  return [...grupos].map(([secao, { transversal, itens }]) => ({ secao, transversal, itens }));
}

/* ---------------------------------------------------------------- régua */

export interface GrupoRegua {
  readonly ordem: number;
  readonly tema: string;
  readonly transversal: boolean;
  readonly criterios: ReadonlyArray<CriterioRevisao>;
}

/** Os critérios por tema, na ordem do parecer (a ordem dos critérios dentro do tema fica a do servidor). */
export function gruposDaRegua(criterios: ReadonlyArray<CriterioRevisao>): ReadonlyArray<GrupoRegua> {
  const grupos = new Map<number, { tema: string; criterios: CriterioRevisao[] }>();
  for (const c of criterios) {
    const g = grupos.get(c.ordemTema) ?? { tema: c.tema, criterios: [] };
    g.criterios.push(c);
    grupos.set(c.ordemTema, g);
  }
  return [...grupos]
    .sort(([a], [b]) => a - b)
    .map(([ordem, g]) => ({
      ordem,
      ...g,
      transversal:
        ordem === ORDEM_CRUZAMENTOS || (g.criterios.length > 0 && g.criterios.every((c) => c.escopo === "transversal")),
    }));
}

const contar = (criterios: ReadonlyArray<CriterioRevisao>, estado: EstadoCriterio) =>
  criterios.filter((c) => c.estado === estado).length;

/** As partes de um resumo, só com as que existem: "2 para corrigir", "1 para conferir"… */
function partes(criterios: ReadonlyArray<CriterioRevisao>): string[] {
  const p: string[] = [];
  const n = (estado: EstadoCriterio, um: string, varios: string) => {
    const k = contar(criterios, estado);
    if (k) p.push(plural(k, um, varios));
  };
  n("nao_atende", "para corrigir", "para corrigir");
  n("a_conferir", "para conferir", "para conferir");
  n("atende", "em ordem", "em ordem");
  n("nao_se_aplica", "não se aplica", "não se aplicam");
  n("nao_lido", "ainda não lido", "ainda não lidos");
  return p;
}

/**
 * O título de um grupo da régua, que diz que conta critérios (a frase-resultado conta pendências):
 * "Estágio curricular, 8 critérios: 2 para corrigir, 1 para conferir, 5 ainda não lidos".
 */
export const resumoGrupo = (g: GrupoRegua): string =>
  `${g.tema}, ${plural(g.criterios.length, "critério", "critérios")}: ${partes(g.criterios).join(", ")}`;

/** O rótulo da régua inteira, para o leitor de tela. */
export const resumoRegua = (criterios: ReadonlyArray<CriterioRevisao>): string =>
  `${tituloRegua(criterios.length)}: ${partes(criterios).join(", ")}.`;

/** "Os 84 critérios da revisão", o que a régua mostra (na legenda e no rótulo). */
export const tituloRegua = (total: number): string =>
  total === 1 ? "O critério da revisão" : `Os ${total} critérios da revisão`;

/* ---------------------------------------------------------------- temas */

export interface TemaNavegacao {
  readonly ordem: number;
  readonly tema: string;
  /** True para o bloco de cruzamentos entre seções (separado dos temas locais na UI). */
  readonly transversal: boolean;
  /** As pendentes da lista principal no tema. */
  readonly abertas: number;
  /** A gravidade mais alta entre as pendentes; nula sem pendentes. */
  readonly gravidade: Gravidade | null;
  /** Ninguém leu nenhum critério do tema (e ele não tem pendência). */
  readonly naoLido: boolean;
}

/** Os temas da coluna da esquerda: os da régua e os que só têm pendência (a triagem), na ordem do parecer. */
export function temasDaNavegacao(lista: ListaPendencias): ReadonlyArray<TemaNavegacao> {
  const temas = new Map<number, { tema: string; criterios: CriterioRevisao[]; pendencias: PendenciaViva[] }>();
  const tema = (ordem: number, nome: string) => {
    let t = temas.get(ordem);
    if (t === undefined) temas.set(ordem, (t = { tema: nome, criterios: [], pendencias: [] }));
    return t;
  };
  for (const c of lista.resultado.criterios) tema(c.ordemTema, c.tema).criterios.push(c);
  for (const v of principais(lista)) tema(v.pendencia.ordemTema, v.pendencia.tema).pendencias.push(v);
  return [...temas]
    .sort(([a], [b]) => a - b)
    .map(([ordem, t]) => {
      const abertas = t.pendencias.filter(pendente);
      const transversal =
        ordem === ORDEM_CRUZAMENTOS ||
        (t.criterios.length > 0 && t.criterios.every((c) => c.escopo === "transversal")) ||
        (t.criterios.length === 0 &&
          t.pendencias.length > 0 &&
          t.pendencias.every((v) => v.pendencia.escopo === "transversal"));
      return {
        ordem,
        tema: t.tema,
        transversal,
        abertas: abertas.length,
        gravidade:
          abertas.length === 0
            ? null
            : abertas.some((v) => v.pendencia.estado === "nao_atende")
              ? "corrigir"
              : "conferir",
        naoLido: t.pendencias.length === 0 && t.criterios.every((c) => c.estado === "nao_lido"),
      };
    });
}

/* ---------------------------------------------------------------- frases */

/**
 * Localização resumida para o cabeçalho da linha:
 * - local: "seção 4.1" (da primeira evidência ou `secaoAlvo`), ou `null`;
 * - transversal: seções envolvidas deduplicadas separadas por ` ↔ ` (até 2 nomes + ` +N seção/seções`).
 */
export function localizacao(p: PendenciaRevisao): string | null {
  if (p.escopo === "transversal") {
    const secoes: string[] = [];
    const vistas = new Set<string>();
    for (const ev of p.evidencias) {
      const nome = ev.secao?.trim();
      if (!nome || vistas.has(nome)) continue;
      vistas.add(nome);
      secoes.push(nome);
    }
    if (secoes.length === 0 && p.secaoAlvo !== null && p.secaoAlvo.trim() !== "") {
      secoes.push(p.secaoAlvo.trim());
    }
    if (secoes.length === 0) return null;
    if (secoes.length === 1) return `seção ${secoes[0]!}`;
    const base = `${secoes[0]!} ↔ ${secoes[1]!}`;
    const resto = secoes.length - 2;
    return resto === 0 ? base : `${base} +${plural(resto, "seção", "seções")}`;
  }
  const secao = secaoPrincipal(p)?.trim();
  return secao ? `seção ${secao}` : null;
}

const FORMAS: Readonly<Record<string, string>> = {
  integrado: "integrado ao ensino médio",
  subsequente: "subsequente",
  concomitante: "concomitante",
  proeja: "PROEJA",
};

/** "Técnico em Agropecuária, subsequente"; nulo sem o curso no CNCT. */
export function descreverCurso(curso: ResultadoRevisaoPpc["curso"]): string | null {
  if (curso.cnct === null) return null;
  return curso.forma === null
    ? curso.cnct.denominacao
    : `${curso.cnct.denominacao}, ${FORMAS[curso.forma] ?? curso.forma}`;
}

/**
 * Como a revisão foi conferida, nas "Revisões recentes": é o que distingue duas revisões do mesmo PPC
 * além da hora. `nomeIa` é o nome da IA da lista ("Claude"), nulo sem ela.
 */
export function comoFoiConferida(leitura: ResultadoRevisaoPpc["leituraIa"], nomeIa: string | null): string {
  const com = nomeIa === null ? "com IA" : `com o ${nomeIa}`;
  if (leitura === "completa") return `conferida ${com}`;
  if (leitura === "parcial") return `conferida em parte ${com}`;
  return "só a conferência automática";
}

/** "3 resolvidas, 5 continuam, 1 nova", só com o que houve. */
export function textoArquivoNovo(r: Pick<ResultadoArquivoNovo, "resolvidas" | "continuam" | "novas">): string {
  const p: string[] = [];
  if (r.resolvidas) p.push(plural(r.resolvidas, "resolvida", "resolvidas"));
  if (r.continuam) p.push(plural(r.continuam, "continua", "continuam"));
  if (r.novas) p.push(plural(r.novas, "nova", "novas"));
  return p.length === 0 ? "Nada mudou na conferência automática." : `${p.join(", ")}.`;
}

/** As pendências da IA que a pessoa marcou "Feito", para reconferir com a IA sobre o texto atual do PPC. */
export const feitasDaIa = (lista: ListaPendencias): ReadonlyArray<PendenciaViva> =>
  lista.pendencias.filter(
    (v) => v.pendencia.origem === "ia" && v.aceitaIa && v.situacao === "resolvida" && v.resolvidaPor === "pessoa",
  );

/** Os cursos do CNCT cujo nome tem todas as palavras da busca (sem acento), em ordem alfabética. */
export function buscarCnct(cnct: ReadonlyArray<CnctDoIndice>, busca: string): ReadonlyArray<CnctDoIndice> {
  const palavras = normalizar(busca).split(/\s+/).filter(Boolean);
  if (palavras.length === 0) return [];
  return cnct
    .filter((c) => {
      const nome = normalizar(c.denominacao);
      return palavras.every((p) => nome.includes(p));
    })
    .toSorted((a, b) => a.denominacao.localeCompare(b.denominacao, "pt-BR"));
}
