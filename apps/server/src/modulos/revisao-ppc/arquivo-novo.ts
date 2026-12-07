/**
 * "Importar nova versão do PPC" em funções puras (a `ListaViva` grava): as pendências do código da lista
 * casadas com as que a pré-conferência do arquivo novo aponta, e o plano do que muda.
 *
 * O casamento é pelo critério (a ficha, a origem e o título, que separa as duas regras da triagem), não
 * pela chave: a mensagem de uma pendência traz contagens ("(3 linhas)", "2 pendências; a primeira: …")
 * que mudam com a correção parcial, e a chave (o hash de ficha, primeira evidência e mensagem) muda junto.
 * Dentro do critério:
 *
 * 1. a pendência idêntica (a mesma chave) continua;
 * 2. depois, a que aponta exatamente o mesmo conjunto de evidências;
 * 3. depois, a que compartilha ao menos um trecho de evidência;
 * 4. com um ponto só de cada lado, o critério aponta o mesmo ponto com outro texto: continua (com mais
 *    de um, só as evidências distinguem um ponto do outro);
 * 5. o resto da lista o arquivo novo resolveu, e o resto do arquivo novo entra como novo.
 *
 * Uma pendência que continua com outro texto passa a ter a mensagem e as evidências do arquivo novo, com a
 * chave nova.
 */
import type { PendenciaRevisao, SituacaoPendencia } from "@simplifica-if/contratos-app/modulos/revisao-ppc";
import { chaveDaPendencia } from "./RevisorPpc.ts";
import type { MudancaPendencia } from "./persistencia/RevisoesPpc.ts";

export interface PendenciaDaLista {
  readonly chave: string;
  readonly pendencia: PendenciaRevisao;
  readonly situacao: SituacaoPendencia;
  readonly resolvidaPor: "pessoa" | "revisarDeNovo" | null;
}

const criterio = (p: PendenciaRevisao) => `${p.ficha}|${p.origem}|${p.tituloFicha}`;

const mesmasEvidencias = (a: PendenciaRevisao, n: PendenciaRevisao): boolean => {
  if (a.evidencias.length === 0 || a.evidencias.length !== n.evidencias.length) return false;
  const trechosN = new Set(n.evidencias.map((e) => e.trecho));
  return a.evidencias.every((e) => trechosN.has(e.trecho));
};

const compartilhaEvidencia = (a: PendenciaRevisao, n: PendenciaRevisao): boolean => {
  if (a.evidencias.length === 0 || n.evidencias.length === 0) return false;
  const trechosN = new Set(n.evidencias.map((e) => e.trecho));
  return a.evidencias.some((e) => trechosN.has(e.trecho));
};

/**
 * Casa as pendências da lista com as do arquivo novo, critério a critério: a pendência do arquivo novo
 * de cada uma da lista (nula se o arquivo novo não a aponta mais) e as do arquivo novo que sobram.
 */
export function casarPendencias(
  antigas: ReadonlyArray<PendenciaDaLista>,
  novas: ReadonlyArray<PendenciaRevisao>,
): {
  readonly casadas: ReadonlyMap<string, PendenciaRevisao | null>;
  readonly sobras: ReadonlyArray<PendenciaRevisao>;
} {
  const casadas = new Map<string, PendenciaRevisao | null>();
  const sobras: PendenciaRevisao[] = [];
  const grupos = new Map<string, { antigas: PendenciaDaLista[]; novas: PendenciaRevisao[] }>();
  const grupo = (p: PendenciaRevisao) => {
    const k = criterio(p);
    let g = grupos.get(k);
    if (g === undefined) grupos.set(k, (g = { antigas: [], novas: [] }));
    return g;
  };
  for (const a of antigas) grupo(a.pendencia).antigas.push(a);
  for (const n of novas) grupo(n).novas.push(n);
  for (const g of grupos.values()) {
    let restoAntigas = g.antigas;
    let restoNovas = g.novas;
    const casar = (igual: (a: PendenciaDaLista, n: PendenciaRevisao) => boolean) => {
      const livres: PendenciaDaLista[] = [];
      for (const a of restoAntigas) {
        const i = restoNovas.findIndex((n) => igual(a, n));
        if (i < 0) livres.push(a);
        else {
          casadas.set(a.chave, restoNovas[i]!);
          restoNovas = restoNovas.filter((_, j) => j !== i);
        }
      }
      restoAntigas = livres;
    };
    casar((a, n) => chaveDaPendencia(n) === a.chave);
    casar((a, n) => mesmasEvidencias(a.pendencia, n));
    casar((a, n) => compartilhaEvidencia(a.pendencia, n));
    // Um ponto só de cada lado: o mesmo ponto, com outro texto. Com mais de um, só as evidências os distinguem.
    if (g.antigas.length === 1 && g.novas.length === 1 && restoAntigas.length === 1 && restoNovas.length === 1) {
      casadas.set(restoAntigas[0]!.chave, restoNovas[0]!);
      restoAntigas = [];
      restoNovas = [];
    }
    for (const a of restoAntigas) casadas.set(a.chave, null);
    sobras.push(...restoNovas);
  }
  return { casadas, sobras };
}

export interface PlanoArquivoNovo {
  readonly mudancas: ReadonlyArray<MudancaPendencia>;
  readonly novas: ReadonlyArray<{ readonly chave: string; readonly pendencia: PendenciaRevisao }>;
  /** As contagens como a lista as mostra (sem o bloqueio do curso nem as retiradas). */
  readonly resolvidas: number;
  readonly continuam: number;
  readonly contagemNovas: number;
  /** As chaves das que contam em `resolvidas` e em `contagemNovas`. */
  readonly chavesResolvidas: ReadonlyArray<string>;
  readonly chavesNovas: ReadonlyArray<string>;
}

/**
 * O que o arquivo novo muda na lista. Só as pendências do código: as da IA ficam como estão (para elas,
 * "Reconferir" sobre o Markdown importado). `semCurso`: o arquivo novo não tem o curso no CNCT, e as
 * pendências que dependem dele ficam no bloqueio "Qual é o curso?", fora das contagens (como `noBloqueio`
 * na interface); as retiradas por contestação também ficam fora.
 */
export function planoArquivoNovo(
  lista: ReadonlyArray<PendenciaDaLista>,
  doArquivoNovo: ReadonlyArray<PendenciaRevisao>,
  nome: string,
  semCurso: boolean,
): PlanoArquivoNovo {
  const doCodigo = lista.filter((p) => p.pendencia.origem === "codigo");
  const { casadas, sobras } = casarPendencias(
    doCodigo,
    doArquivoNovo.filter((p) => p.origem === "codigo"),
  );
  const visivel = (p: PendenciaRevisao, situacao: SituacaoPendencia) =>
    !(p.dependeDoCurso && semCurso) && situacao !== "contestada_aceita";
  const chaves = new Set(lista.map((p) => p.chave));
  const mudancas: MudancaPendencia[] = [];
  const chavesResolvidas: string[] = [];
  let continuam = 0;
  for (const p of doCodigo) {
    const nova = casadas.get(p.chave) ?? null;
    if (nova === null) {
      if (p.situacao === "resolvida" && p.resolvidaPor === "revisarDeNovo") continue;
      if (visivel(p.pendencia, p.situacao)) chavesResolvidas.push(p.chave);
      mudancas.push({
        chave: p.chave,
        situacao: "resolvida",
        resolvidaPor: "revisarDeNovo",
        evento: {
          acao: "revisarDeNovo",
          situacao: "resolvida",
          texto: `Conferida na revisão de ${nome}: o critério não aponta mais este ponto.`,
        },
      });
      continue;
    }
    if (visivel(nova, p.situacao)) continuam += 1;
    const chave = chaveDaPendencia(nova);
    // A chave nova já é de outra pendência da lista (raro): a pendência fica com a dela.
    const textoNovo = chave !== p.chave && !chaves.has(chave) ? { chave, pendencia: nova } : undefined;
    const daPessoa = p.situacao === "resolvida" && p.resolvidaPor === "pessoa";
    const reabre = p.situacao === "resolvida";
    if (!reabre && textoNovo === undefined) continue;
    const situacao = reabre ? "aberta" : p.situacao;
    mudancas.push({
      chave: p.chave,
      ...(textoNovo === undefined ? {} : { nova: textoNovo }),
      situacao,
      resolvidaPor: reabre ? null : p.resolvidaPor,
      evento: {
        acao: "revisarDeNovo",
        situacao,
        texto: `A revisão de ${nome} ainda aponta este ponto${textoNovo === undefined ? "" : ", com o texto atualizado"}${reabre && daPessoa ? "; a marcação de feito foi desfeita" : ""}.`,
      },
    });
  }
  const novas: { chave: string; pendencia: PendenciaRevisao }[] = [];
  const vistas = new Set([...chaves, ...mudancas.flatMap((m) => (m.nova ? [m.nova.chave] : []))]);
  for (const pendencia of sobras) {
    const chave = chaveDaPendencia(pendencia);
    if (vistas.has(chave)) continue;
    vistas.add(chave);
    novas.push({ chave, pendencia });
  }
  const chavesNovas = novas.filter((n) => visivel(n.pendencia, "aberta")).map((n) => n.chave);
  return {
    mudancas,
    novas,
    resolvidas: chavesResolvidas.length,
    continuam,
    contagemNovas: chavesNovas.length,
    chavesResolvidas,
    chavesNovas,
  };
}
