/**
 * O preparo da revisão com IA, em código e sem IA: do PPC convertido ao plano com o texto de cada pedido.
 *
 * O contexto vem do `kb.sqlite` do servidor, como na pré-conferência, pelo `PacoteRevisaoPpc` do kb: as
 * fichas e, por bloco, o pacote de contexto do PPC aberto como PPC fora da base (`abrirAvulso`): as
 * seções do PPC do escopo das fichas, as normas e os dispositivos citados pelas fichas, os marcos e
 * as regras de transição, o curso do CNCT. As linhas que a triagem apontou como texto dirigido a IA
 * saem do Markdown antes de segmentar.
 *
 * - Locais: agrupadas por `tema_ui` em lotes particionados pelo tamanho real dos recortes
 *   (`planejarBlocos` + `particionarBlocosLocais`); cada ficha recebe estritamente seu recorte
 *   (`LIMITE_RECORTE_LOCAL`) e tem `alvos[fichaId]` restrito às suas próprias seções e estruturas
 *   (`alvosPorFicha`), garantindo determinismo contra vazamento entre critérios.
 * - Transversais (`transversal-consistencia` e `transversal-coerencia`): cada ficha recebe o recorte
 *   das suas pontas (`LIMITE_RECORTE_TRANSVERSAL`) e as suas estruturas; o pedido se completa na hora
 *   da execução (`pedidoTransversal`), com os resultados já conferidos.
 */
import * as Effect from "effect/Effect";
import * as PacoteRevisaoPpc from "@simplifica-if/kb/PacoteRevisaoPpc";
import {
  comumDoBloco,
  estruturaDoPpc,
  estruturasDaFicha,
  fichasNaSecaoInteira,
  naSecaoDoComum,
  opcoesDoRecorte,
} from "@simplifica-if/ppc/revisao-ia/estrutura";
import {
  type AlvosDoBloco,
  alvosPorFicha,
  type ContextoNormativo,
  CRITERIO_PADRAO,
  type CriterioInconclusivo,
  fontesPermitidas,
  pedidoLocal,
  pedidoTransversal,
  type RecorteFicha,
} from "@simplifica-if/ppc/revisao-ia/pedido";
import {
  type Bloco,
  type FichaIa,
  fichaIa,
  fichasForaDoModo,
  LIMITE_RECORTE_LOCAL,
  LIMITE_RECORTE_TRANSVERSAL,
  type ModoRevisaoIa,
  particionarBlocosLocais,
  planejarBlocos,
  recorteDaFicha,
  retirarTextoParaIa,
  type SecaoTexto,
} from "@simplifica-if/ppc/revisao-ia/plano";
import { NOME_DA_FORMA } from "@simplifica-if/ppc/revisao-previa";

/** O curso em texto, para todo pedido: "Técnico em Agropecuária, forma de oferta Integrado"; nulo sem curso. */
export const cursoEmTexto = (curso: {
  readonly cnct: { readonly denominacao: string } | null;
  readonly forma: string | null;
}): string | null =>
  curso.cnct
    ? `${curso.cnct.denominacao}${curso.forma ? `, forma de oferta ${NOME_DA_FORMA[curso.forma] ?? curso.forma}` : ", forma de oferta não identificada"}`
    : null;

/** Um bloco do plano, com o pedido pronto (vazio nos transversais, montado na hora), as fontes permitidas e os alvos por ficha. */
export type BlocoPlano = Bloco & { pedido: string; caracteres: number; fontes: string[]; alvos: AlvosDoBloco };

/** Dados gravados de um bloco transversal para montar `pedidoTransversal` na execução com os resultados já conferidos. */
export type DadosBlocoTransversal = {
  contexto: ContextoNormativo;
  comum: string;
  recortes: Record<string, RecorteFicha>;
};

/** O plano gravado com a revisão (`revisao_ppc_revisoes_ia.plano`). */
export type PlanoRevisaoIa = {
  /**
   * O Markdown convertido sem as linhas de texto dirigido a IA: a conferência dos trechos é contra ele,
   * e um trecho que cite a própria instrução escondida não passa.
   */
  markdown: string;
  nonce: string;
  cnct: string | null;
  fichas: FichaIa[];
  /** Fichas fora do modo (para o aviso no modo rápido). */
  fora: string[];
  blocos: BlocoPlano[];
  /** Dados de cada bloco transversal (indexados por `bloco.id`), para montar `pedidoTransversal` na execução. */
  transversais: Record<string, DadosBlocoTransversal>;
  /** O critério do INCONCLUSIVO dos pedidos. */
  criterio: CriterioInconclusivo;
};

const LIMITE_CAMPO_CNCT = 700;
const CAMPOS_FORA_CNCT = new Set(["id", "path", "indice", "denominacao_normalizada"]);

/** O curso do CNCT em linhas `campo: valor` (texto tokeniza melhor que JSON acentuado). */
function cnctEmTexto(cnct: unknown): string | null {
  if (!cnct || typeof cnct !== "object") return null;
  const linhas: string[] = [];
  for (const [campo, valor] of Object.entries(cnct as Record<string, unknown>)) {
    if (CAMPOS_FORA_CNCT.has(campo) || valor === null || valor === "") continue;
    const texto = Array.isArray(valor)
      ? valor.join("; ")
      : typeof valor === "object"
        ? JSON.stringify(valor)
        : String(valor);
    linhas.push(
      `${campo}: ${texto.length > LIMITE_CAMPO_CNCT ? `${texto.slice(0, LIMITE_CAMPO_CNCT)} […]` : texto}`.replace(
        /\s+/g,
        " ",
      ),
    );
  }
  return linhas.join("\n");
}

function contextoDoPacote(pacote: PacoteRevisaoPpc.PacoteAvulso, curso: string | null): ContextoNormativo {
  return {
    // o dia em que o pacote calculou a vigência
    dataBase: pacote.vigencia_em,
    curso: curso ?? undefined,
    cnct: cnctEmTexto(pacote.cnct),
    normas: pacote.normas.map((n) => ({
      ref: n.ref,
      titulo: n.titulo ?? n.ref,
      situacao: n.status_vigencia,
      dispositivos: n.dispositivos.map((d) => ({ id: d.id.slice(d.id.indexOf("#")), texto: d.texto })),
    })),
    notas: [
      ...pacote.marcos.map(
        (m) =>
          `Marco "${m.tema}": norma vigente ${m.vigente}.${m.orientacao_analise ? ` ${m.orientacao_analise}` : ""}`,
      ),
      ...pacote.transicoes.map(
        (t) =>
          `Transição ${t.norma_id}${t.dispositivo} (${t.situacao} em ${pacote.vigencia_em}): ${t.regra}. Aplica-se a: ${t.aplica_a}.`,
      ),
    ],
  };
}

const secoesTexto = (pacote: PacoteRevisaoPpc.PacoteAvulso, soEscopo = false): SecaoTexto[] =>
  pacote.secoes
    .filter((s) => !soEscopo || s.motivo.some((m) => m.startsWith("escopo:")))
    .map((s) => ({
      titulo: s.titulo,
      linhaInicio: s.linha_inicio,
      linhaFim: s.linha_fim,
      texto: s.texto,
      tipo: s.tipo,
      doEscopo: s.motivo.some((m) => m.startsWith("escopo:")),
    }));

/** A estrutura do PPC para os pedidos: o quadro de identificação com os fatos do `kb`, a matriz em TSV e o ementário. */
function estruturaDe(markdown: string, avulso: PacoteRevisaoPpc.PpcAvulso) {
  const { secoes, fatos } = avulso.estrutura();
  return estruturaDoPpc(
    markdown,
    secoes.map((x) => ({
      titulo: x.titulo,
      linhaInicio: x.linhaInicio,
      linhaFim: x.linhaFim,
      texto: x.texto,
      tipo: x.tipo,
    })),
    fatos.map((f) => ({ fato: f.fato, valor: f.valor })),
  );
}

/** Folga aproximada (em caracteres) da lista de resultados já conferidos acrescentada na hora aos transversais. */
const FOLGA_RESULTADOS_TRANSVERSAL = 2_500;

export interface EntradaPreparo {
  readonly markdown: string;
  readonly linhasTextoParaIa: readonly number[];
  readonly cnct: string | null;
  /** O curso identificado (denominação e forma), em texto, para todo pedido. */
  readonly curso: string | null;
  readonly modo: ModoRevisaoIa;
  readonly nonce: string;
  /** O critério do INCONCLUSIVO (padrão: `conservador`). */
  readonly criterio?: CriterioInconclusivo;
  /** Só estas fichas (o script de avaliação); sem ele, as do modo. */
  readonly soFichas?: readonly string[];
  /** Fichas `hibrido` escaladas pela pré-conferência em código, com a mensagem do verificador como pista. */
  readonly escaladas?: ReadonlyMap<string, string>;
}

/** O plano da revisão: fichas, blocos e pedidos. Pede o `PacoteRevisaoPpc` do `kb.sqlite`. */
export const preparar = Effect.fn("RevisaoIa.preparar")(function* (entrada: EntradaPreparo) {
  const kb = yield* PacoteRevisaoPpc.PacoteRevisaoPpc;
  const fichasJson = yield* kb.fichas();
  const criterio = entrada.criterio ?? CRITERIO_PADRAO;
  const todasFichas = fichasJson.map((f) => fichaIa(f as Record<string, unknown>));
  const fichas = entrada.soFichas ? todasFichas.filter((f) => entrada.soFichas!.includes(f.id)) : todasFichas;
  const escaladasIds = entrada.escaladas?.size ? new Set(entrada.escaladas.keys()) : undefined;
  const porId = new Map(fichas.map((f) => [f.id, f]));
  const jsonPorId = new Map(fichasJson.map((f) => [f.id, f]));
  const limpo = retirarTextoParaIa(entrada.markdown, entrada.linhasTextoParaIa);
  const avulso = yield* kb.abrirAvulso(limpo);
  const estrutura = estruturaDe(limpo, avulso);
  const secaoInteira = fichasNaSecaoInteira(fichas, estrutura.temSecaoDoEmentario);
  const pacote = (ids: readonly string[], buscasPorFicha: number) =>
    avulso.pacote(
      ids.map((id) => jsonPorId.get(id)!),
      { cnctId: entrada.cnct, buscasPorFicha },
    );

  const blocosIniciais = planejarBlocos(fichas, entrada.modo, undefined, escaladasIds);

  // Calcula antes o recorte de cada ficha local (usando estritamente as estruturas que ela declara)
  // para particionar os lotes locais pelo tamanho real dos recortes.
  const recortesLocais = new Map<string, RecorteFicha>();
  for (const bloco of blocosIniciais) {
    if (bloco.tipo !== "local") continue;
    for (const id of bloco.fichas) {
      const ficha = porId.get(id)!;
      const proprio = yield* pacote([ficha.id], 1);
      const est = estruturasDaFicha(ficha, estrutura);
      const recorte = recorteDaFicha(ficha, secoesTexto(proprio, false), {
        ...opcoesDoRecorte(ficha, est),
        limite: LIMITE_RECORTE_LOCAL,
      });
      recortesLocais.set(ficha.id, naSecaoDoComum(ficha, recorte, est));
    }
  }

  const blocosPlanejados = particionarBlocosLocais(blocosIniciais, (id) => recortesLocais.get(id)?.texto.length ?? 0);

  const blocos: BlocoPlano[] = [];
  const transversais: Record<string, DadosBlocoTransversal> = {};
  for (const bloco of blocosPlanejados) {
    const doBloco = bloco.fichas.map((id) => porId.get(id)!);
    const geral = yield* pacote(bloco.fichas, 0);
    const contexto = contextoDoPacote(geral, entrada.curso);
    const comum = comumDoBloco(doBloco, estrutura);
    if (bloco.tipo === "local") {
      const recortes = new Map<string, RecorteFicha>(doBloco.map((f) => [f.id, recortesLocais.get(f.id)!]));
      const pedido = pedidoLocal(bloco, doBloco, recortes, contexto, entrada.nonce, {
        comum: comum.texto,
        criterio,
        notasPreConferencia: entrada.escaladas,
        secaoInteira,
      });
      const alvos = alvosPorFicha(doBloco, recortes, estrutura);
      blocos.push({ ...bloco, pedido, caracteres: pedido.length, fontes: [...fontesPermitidas(contexto)], alvos });
    } else {
      const recortes = new Map<string, RecorteFicha>();
      for (const ficha of doBloco) {
        const proprio = yield* pacote([ficha.id], 1);
        const est = estruturasDaFicha(ficha, estrutura);
        const recorte = recorteDaFicha(ficha, secoesTexto(proprio, false), {
          ...opcoesDoRecorte(ficha, est),
          limite: LIMITE_RECORTE_TRANSVERSAL,
        });
        recortes.set(ficha.id, naSecaoDoComum(ficha, recorte, est));
      }
      const alvos = alvosPorFicha(doBloco, recortes, estrutura);
      transversais[bloco.id] = {
        contexto,
        comum: comum.texto,
        recortes: Object.fromEntries(recortes),
      };
      const baseTransversal = pedidoTransversal(bloco, doBloco, recortes, contexto, entrada.nonce, {
        comum: comum.texto,
        criterio,
      });
      blocos.push({
        ...bloco,
        pedido: "",
        caracteres: baseTransversal.length + FOLGA_RESULTADOS_TRANSVERSAL,
        fontes: [...fontesPermitidas(contexto)],
        alvos,
      });
    }
  }
  const plano: PlanoRevisaoIa = {
    markdown: limpo,
    nonce: entrada.nonce,
    cnct: entrada.cnct,
    fichas: fichas.filter((f) => blocos.some((b) => b.fichas.includes(f.id))),
    fora: fichasForaDoModo(fichas, entrada.modo, escaladasIds).map((f) => f.id),
    blocos,
    transversais,
    criterio,
  };
  return plano;
}, Effect.scoped);

/** O contexto de uma ficha para a conversa por pendência e a nova revisão. */
export type ContextoDaFicha = {
  ficha: FichaIa;
  /** O PPC entregue à ficha: as estruturas que ela declara e o recorte próprio dela. */
  recorte: string;
  /** As duas partes, para montar `pedidoLocal` ou `pedidoTransversal` na nova revisão. */
  comum: string;
  proprio: RecorteFicha;
  /** A ficha pode julgar a seção inteira sem trecho (`fichasNaSecaoInteira`). */
  secaoInteira: boolean;
  contexto: ContextoNormativo;
  fontes: string[];
};

export interface EntradaContextoFicha {
  readonly markdown: string;
  readonly linhasTextoParaIa: readonly number[];
  readonly cnct: string | null;
  readonly curso: string | null;
  readonly ficha: string;
}

/**
 * O recorte e o contexto normativo de uma ficha só (local ou transversal), usando `estruturasDaFicha` e o
 * limite correspondente ao escopo. `null` se a ficha não está na base (a triagem).
 */
export const contextoDaFicha = Effect.fn("RevisaoIa.contextoDaFicha")(function* (entrada: EntradaContextoFicha) {
  const kb = yield* PacoteRevisaoPpc.PacoteRevisaoPpc;
  const json = (yield* kb.fichas()).find((f) => f.id === entrada.ficha);
  if (!json) return null;
  const ficha = fichaIa(json as Record<string, unknown>);
  const limpo = retirarTextoParaIa(entrada.markdown, entrada.linhasTextoParaIa);
  const avulso = yield* kb.abrirAvulso(limpo);
  const estrutura = estruturaDe(limpo, avulso);
  const pacote = yield* avulso.pacote([json], { cnctId: entrada.cnct, buscasPorFicha: 1 });
  const contexto = contextoDoPacote(pacote, entrada.curso);
  const est = estruturasDaFicha(ficha, estrutura);
  const limite = ficha.escopo.tipo === "transversal" ? LIMITE_RECORTE_TRANSVERSAL : LIMITE_RECORTE_LOCAL;
  const r = naSecaoDoComum(
    ficha,
    recorteDaFicha(ficha, secoesTexto(pacote, false), { ...opcoesDoRecorte(ficha, est), limite }),
    est,
  );
  const recorte = [est.texto, r.texto].filter(Boolean).join("\n\n");
  return {
    ficha,
    recorte,
    comum: est.texto,
    proprio: r,
    secaoInteira: fichasNaSecaoInteira([ficha], estrutura.temSecaoDoEmentario).has(ficha.id),
    contexto,
    fontes: [...fontesPermitidas(contexto)],
  } satisfies ContextoDaFicha;
}, Effect.scoped);
