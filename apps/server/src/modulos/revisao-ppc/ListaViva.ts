/**
 * `ListaViva`: a lista de pendências que a pessoa mantém, no servidor, e as ações dentro de cada pendência.
 *
 * - **A lista** nasce de cada revisão (a pré-conferência, `revisar`, que avisa as etapas da leitura em
 *   stream). A leitura com IA não cria outra: a `RevisaoIa` mescla cada bloco pronto nesta mesma lista,
 *   que guarda os resultados conferidos da IA (`resultados_ia`). Fica no `conversas.sqlite`
 *   (`RevisoesPpc`), com o texto do PPC em Markdown que o leitor e as ações usam; sobrevive a fechar o app
 *   e à cota. Cada revisão é independente: revisar de novo o mesmo arquivo abre outra lista, sem herdar a
 *   leitura com IA nem a situação das pendências da anterior, que continua como estava.
 * - **"Qual é o curso?"** (`trocarCurso`): a lista refeita sobre o Markdown já importado com o curso
 *   escolhido, mantendo os resultados da leitura com IA, se houve.
 * - "Qual é o curso?" e "Importar nova versão do PPC" mudam o que a leitura com IA leu: recusam com ela em
 *   andamento (a pessoa pausa antes) e apagam a pausada, na mesma operação.
 * - **"Feito" e "Desfazer"** (`marcar`): só mudam a situação, sem IA.
 * - **"Importar nova versão do PPC"** (`revisarArquivoNovo`): o `.docx` novo é convertido e pré-conferido
 *   (só o código) e decide as pendências do código da lista inteira, casadas pelo critério (`arquivo-novo.ts`);
 *   as que só ele aponta entram abertas, e o Markdown da lista passa a ser o do arquivo novo.
 * - **Reconferir uma pendência** (`revisarDeNovo`): com `arquivo`, converte e pré-confere o `.docx` novo;
 *   sem `arquivo`, reconfere diretamente sobre o Markdown já importado na lista. No código (`casarPendencias`)
 *   ou, nas da IA, num bloco de uma ficha (local ou transversal) conferido como no julgamento. A situação sai
 *   do resultado: `resolvida` só se o ponto não é mais apontado; senão volta a `aberta`, com o que ainda falta.
 * - **"Discordo…"** (`contestar`) e **"Sugerir texto"** (`sugerir`): uma sessão sem ferramentas, com o
 *   pedido e a conferência do `conversa.ts` do `packages/ppc`. Quem decide é o código (ver lá).
 * - O uso de cada ação com IA fica em `revisao_ppc_acoes_ia` e soma ao uso da revisão com IA de onde a lista veio.
 *   Uma ação com IA por vez; a estimativa vem antes (`estimar`). "Importar nova versão do PPC" e "Qual é o
 *   curso?" trocam a lista inteira: também esperam que nenhuma ação com IA esteja em andamento.
 * - As escritas sobre a mesma lista (`marcar`, o fim de `contestar`, `sugerir` e `revisarDeNovo`,
 *   `revisarArquivoNovo`, `trocarCurso` e a mesclagem da leitura com IA) esperam a vez umas das outras em
 *   `RevisoesPpc.comTravaDaLista`, sem bloquear outras listas.
 * - As ações que mandam o PPC à IA (`contestar`, `sugerir`, `revisarDeNovo`) esperam o aviso de uso
 *   aceito (M1.8): sem ele, recusam com `AvisoNaoAceito`.
 * - A lista mostra as conversas ao lado dela (`conversas`), com o título de cada uma (`Historico`): a
 *   apagada não aparece, e a que continuou com outra IA aparece pela continuação.
 */
import * as Context from "effect/Context";
import * as Duration from "effect/Duration";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Effect from "effect/Effect";
import type * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Queue from "effect/Queue";
import * as Semaphore from "effect/Semaphore";
import * as Stream from "effect/Stream";
import { type AvisoNaoAceito, type Provider } from "@simplifica-if/contratos-app";
import {
  type DocumentoRevisado,
  type EstimativaAcao,
  type EventoRevisaoPpc,
  type ExtracaoPpc,
  FalhaRevisaoPpc,
  type ListaPendencias,
  type PendenciaRevisao,
  type PendenciaViva,
  type ResultadoArquivoNovo,
  type ResultadoRevisaoPpc,
  type SituacaoPendencia,
} from "@simplifica-if/contratos-app/modulos/revisao-ppc";
import type * as FontesNormativas from "@simplifica-if/kb/FontesNormativas";
import type * as PacoteRevisaoPpc from "@simplifica-if/kb/PacoteRevisaoPpc";
import type * as Motor from "@simplifica-if/motor";
import {
  conferirContestacao,
  conferirSugestao,
  instrucoesConversa,
  MANTIDA_CODIGO,
  pedidoContestacao,
  pedidoSugestao,
  prefixoConversa,
  type TurnoAnterior,
} from "@simplifica-if/ppc/revisao-ia/conversa";
import {
  alvosPorRecorte,
  instrucoesJulgador,
  pedidoLocal,
  pedidoTransversal,
} from "@simplifica-if/ppc/revisao-ia/pedido";
import {
  type Bloco,
  dobrar,
  type FichaIa,
  retirarTextoParaIa,
  teveTextoParaIa,
} from "@simplifica-if/ppc/revisao-ia/plano";
import { type EntradaIa, estadoDaIa, type ResultadoFichaIa, textoDaPendencia } from "@simplifica-if/ppc/revisao-previa";
import * as Historico from "../../persistencia/Historico.ts";
import * as Preferencias from "../../persistencia/Preferencias.ts";
import { casarPendencias, planoArquivoNovo } from "./arquivo-novo.ts";
import { documentoRevisado } from "./documento-revisado.ts";
import { estimarAcao } from "./estimativa.ts";
import { julgarBloco, type PausaRevisao, turnoSemFerramentas } from "./julgamento.ts";
import { MODELO_PADRAO } from "./modelos.ts";
import * as RevisoesPpc from "./persistencia/RevisoesPpc.ts";
import { type ContextoDaFicha, contextoDaFicha, cursoEmTexto } from "./preparo.ts";
import * as RevisaoIa from "./RevisaoIa.ts";
import { cursoEscolhido, novoNonce } from "./RevisaoIa.ts";
import * as RevisorPpc from "./RevisorPpc.ts";

export const TEMPO_ACAO = Duration.minutes(4);
const MUDOU_NO_MEIO =
  "Este ponto mudou enquanto a ação rodava. Veja a lista atualizada e, se ainda precisar, peça de novo.";

type MudancaDaAcao = Parameters<RevisoesPpc.RevisoesPpc["Service"]["mudarPendencia"]>[2];
const LIMITE_MOTIVO = 1500;

export class ListaViva extends Context.Service<
  ListaViva,
  {
    /**
     * A pré-conferência (`RevisorPpc.revisarArquivo`) com a lista viva gravada: as etapas da leitura
     * quando cada uma começa e, no fim, `pronto`, que traz o `lista`.
     */
    readonly revisar: (entrada: RevisorPpc.EntradaRevisao) => Stream.Stream<EventoRevisaoPpc, FalhaRevisaoPpc>;
    readonly lista: (id: string) => Effect.Effect<ListaPendencias, FalhaRevisaoPpc>;
    /** Todas as listas guardadas, da mais recente para a mais antiga. */
    readonly todas: Effect.Effect<ReadonlyArray<ListaPendencias>>;
    /** O resumo de cada lista guardada, sem as pendências, na mesma ordem de `todas`. */
    readonly resumos: Effect.Effect<ReadonlyArray<RevisoesPpc.ResumoLista>>;
    /**
     * Apaga as listas sem uso desde `antesDe` (ISO), salvo as que `manter` guarda, e as leituras com IA delas.
     * Quem chama passa a origem das conversas ao lado delas a "revisão apagada" (`ConversaAoLado`).
     */
    readonly expirar: (
      antesDe: string,
      manter: (lista: string) => boolean,
    ) => Effect.Effect<ReadonlyArray<RevisoesPpc.ListaExpirada>>;
    /** "Qual é o curso?": a lista refeita com o curso escolhido, com os resultados da IA, se houve. */
    readonly trocarCurso: (
      id: string,
      cnct: string,
      forma: string | undefined,
    ) => Effect.Effect<ListaPendencias, FalhaRevisaoPpc>;
    /** Arquiva (`true`) ou desarquiva a lista; recusa arquivar com conferência com IA em andamento. */
    readonly arquivar: (id: string, arquivar: boolean) => Effect.Effect<void, FalhaRevisaoPpc>;
    /**
     * Apaga a lista (o texto do PPC, as pendências, o histórico e o uso das ações) e todas as leituras com
     * IA dela, concluídas ou não, parando a que estiver rodando. Uma ação com IA em andamento termina sem
     * gravar nada.
     */
    readonly apagar: (id: string) => Effect.Effect<void>;
    /** As discordâncias contra pendências do código, em CSV, para a curadoria das regras. */
    readonly exportarDiscordancias: Effect.Effect<string>;
    readonly marcar: (
      id: string,
      chave: string,
      situacao: "aberta" | "resolvida",
    ) => Effect.Effect<ListaPendencias, FalhaRevisaoPpc>;
    readonly estimar: (
      id: string,
      chave: string,
      acao: "contestar" | "sugerir" | "revisarDeNovo",
      provider?: Provider,
    ) => Effect.Effect<EstimativaAcao, FalhaRevisaoPpc>;
    readonly contestar: (
      id: string,
      chave: string,
      motivo: string,
      provider?: Provider,
    ) => Effect.Effect<ListaPendencias, FalhaRevisaoPpc | AvisoNaoAceito>;
    readonly sugerir: (
      id: string,
      chave: string,
      provider?: Provider,
    ) => Effect.Effect<ListaPendencias, FalhaRevisaoPpc | AvisoNaoAceito>;
    readonly revisarDeNovo: (
      id: string,
      chave: string,
      arquivo?: string,
      provider?: Provider,
    ) => Effect.Effect<ListaPendencias, FalhaRevisaoPpc | AvisoNaoAceito>;
    /** "Importar nova versão do PPC": a lista inteira reconferida em código contra o arquivo novo. */
    readonly revisarArquivoNovo: (id: string, arquivo: string) => Effect.Effect<ResultadoArquivoNovo, FalhaRevisaoPpc>;
    /** O texto do PPC da lista, com as seções e as marcações das pendências, para o painel de leitura. */
    readonly documento: (id: string) => Effect.Effect<DocumentoRevisado, FalhaRevisaoPpc>;
  }
>()("@simplifica-if/server/modulos/revisao-ppc/ListaViva") {}

/** Títulos de seção (normalizados) de um Markdown convertido. */
const titulos = (markdown: string) =>
  new Set(
    markdown
      .split("\n")
      .filter((l) => /^#{1,6}\s/.test(l))
      .map((l) => dobrar(l.replace(/^#+\s*/, "").replace(/^[\d.\s]+/, "")))
      .filter((t) => t.length >= 4),
  );

/** Linhas com texto de um Markdown. */
const linhasComTexto = (markdown: string) => markdown.split("\n").filter((l) => l.trim()).length;

/**
 * O arquivo da nova revisão comparado com o revisado: a fração dos títulos de seção **do revisado** que
 * estão no novo, e o tamanho do novo (títulos e linhas com texto) em relação ao revisado. Um arquivo
 * quase vazio, com um título só do original, não passa: tem poucas seções e poucas linhas.
 */
export function comparacaoComOriginal(original: string, novo: string) {
  const to = titulos(original);
  const tn = titulos(novo);
  return {
    titulosEmComum: to.size ? [...to].filter((t) => tn.has(t)).length / to.size : 0,
    secoes: to.size ? tn.size / to.size : 0,
    linhas: linhasComTexto(original) ? linhasComTexto(novo) / linhasComTexto(original) : 0,
  };
}

/** O arquivo da nova revisão tem de ter ao menos esta fração dos títulos do revisado, das seções e das linhas. */
export const SEMELHANCA_MINIMA = 0.6;
export const TAMANHO_MINIMO = 0.7;

/**
 * Por que o arquivo novo parece outro documento (outro curso, poucos títulos de seção em comum, tamanho
 * muito menor), ou nulo. Sem o curso no revisado, o arquivo novo que o identifica é a correção que "Qual
 * é o curso?" pede.
 */
function pareceOutroDocumento(
  revisado: { readonly markdown: string; readonly curso: ResultadoRevisaoPpc["curso"] },
  novo: { readonly markdown: string; readonly curso: ResultadoRevisaoPpc["curso"] },
): string | null {
  const comparacao = comparacaoComOriginal(revisado.markdown, novo.markdown);
  const outroCurso =
    difere(revisado.curso.cnct?.slug ?? null, novo.curso.cnct?.slug ?? null) ||
    difere(revisado.curso.forma, novo.curso.forma);
  return outroCurso
    ? "outro curso ou outra forma de oferta"
    : comparacao.titulosEmComum < SEMELHANCA_MINIMA
      ? `só ${Math.round(comparacao.titulosEmComum * 100)}% dos títulos de seção do revisado`
      : comparacao.secoes < TAMANHO_MINIMO || comparacao.linhas < TAMANHO_MINIMO
        ? `${Math.round(Math.min(comparacao.secoes, comparacao.linhas) * 100)}% do tamanho do revisado`
        : null;
}

/* ============================================================ textos */

const ROTULO_ACAO: Record<"aberta" | "resolvida", string> = {
  aberta: "Reaberta por você.",
  resolvida: "Você marcou como feita (sem nova revisão do arquivo).",
};

/** Os turnos anteriores, em frases fixas do app: o texto da IA não volta fora das marcas. */
function turnosAnteriores(eventos: readonly { acao: string; situacao: SituacaoPendencia }[]): TurnoAnterior[] {
  return eventos.flatMap((e): TurnoAnterior[] => {
    if (e.acao === "contestar")
      return [
        {
          acao: "contestar",
          resumo:
            e.situacao === "contestada_aceita"
              ? "a pessoa discordou e a pendência foi retirada com evidência conferida"
              : "a pessoa discordou e a pendência foi mantida",
        },
      ];
    if (e.acao === "sugerir") return [{ acao: "sugerir", resumo: "uma redação foi sugerida à pessoa" }];
    return [];
  });
}

const ponto = (t: string) => (/[.!?]$/.test(t.trim()) ? t.trim() : `${t.trim()}.`);

/** Os dois lados nomeiam algo e diferem (um lado sem curso não é "outro curso"). */
const difere = (a: string | null, b: string | null) => a !== null && b !== null && a !== b;

/* ============================================================ pedidos */

/** O que uma ação manda à IA: as instruções da sessão e o pedido. A estimativa mede este mesmo texto. */
interface TextoDaAcao {
  readonly instrucoes: string;
  readonly pedido: string;
}

/** O preparo de uma conversa (contestar, sugerir): o prefixo com a pendência e os turnos anteriores. */
interface Conversa {
  readonly nonce: string;
  readonly prefixo: string;
  readonly anteriores: ReadonlyArray<TurnoAnterior>;
}

const textoContestacao = (c: Conversa, motivo: string): TextoDaAcao => ({
  instrucoes: instrucoesConversa(c.nonce),
  pedido: pedidoContestacao(c.prefixo, motivo, c.anteriores, c.nonce),
});

const textoSugestao = (c: Conversa): TextoDaAcao => ({
  instrucoes: instrucoesConversa(c.nonce),
  pedido: pedidoSugestao(c.prefixo, c.anteriores),
});

/** O bloco de uma ficha só da nova revisão de uma pendência da IA (local ou transversal). */
const blocoRevisarDeNovo = (p: Pick<PendenciaRevisao, "ficha" | "tema" | "ordemTema">, ficha: FichaIa): Bloco =>
  ficha.escopo.tipo === "transversal"
    ? {
        id: `revisar-de-novo-${p.ficha}`,
        tipo: "transversal",
        subtipo: ficha.escopo.subtipo,
        tema: p.tema,
        ordemTema: p.ordemTema,
        fichas: [p.ficha],
      }
    : {
        id: `revisar-de-novo-${p.ficha}`,
        tipo: "local",
        tema: p.tema,
        ordemTema: p.ordemTema,
        fichas: [p.ficha],
      };

/** O pedido da nova revisão da ficha da pendência (`pedidoLocal` ou `pedidoTransversal`); as instruções são as do julgamento. */
const textoRevisarDeNovo = (
  p: Pick<PendenciaRevisao, "ficha" | "tema" | "ordemTema">,
  preparo: { readonly ctx: ContextoDaFicha; readonly nonce: string },
): TextoDaAcao => {
  const { ctx, nonce } = preparo;
  const bloco = blocoRevisarDeNovo(p, ctx.ficha);
  const recortes = new Map([[ctx.ficha.id, ctx.proprio]]);
  return {
    instrucoes: instrucoesJulgador(nonce),
    pedido:
      bloco.tipo === "transversal"
        ? pedidoTransversal(bloco, [ctx.ficha], recortes, ctx.contexto, nonce, { comum: ctx.comum })
        : pedidoLocal(bloco, [ctx.ficha], recortes, ctx.contexto, nonce, {
            comum: ctx.comum,
            secaoInteira: new Set(ctx.secaoInteira ? [ctx.ficha.id] : []),
          }),
  };
};

/**
 * O motivo da contestação na estimativa, que vem antes de a pessoa escrevê-lo: um tamanho típico. É o
 * único texto da estimativa que não é o do pedido.
 */
const MOTIVO_TIPICO = "x".repeat(400);

/* ============================================================ serviço */

export interface DadosNovaLista {
  readonly id: string;
  readonly arquivo: string;
  readonly revisado: RevisorPpc.RevisaoDoArquivo;
  readonly revisao: string | null;
  readonly provider: Provider | null;
  readonly modelo: string | null;
  readonly resultadosIa?: EntradaIa | null;
}

/**
 * A lista viva de um resultado, como `RevisoesPpc.criarLista` a grava: o registro e as pendências, uma
 * por chave (o script de teste real monta por aqui a lista com os resultados da IA).
 */
export function novaLista(d: DadosNovaLista): {
  readonly lista: RevisoesPpc.NovaLista;
  readonly pendencias: ReadonlyArray<{ chave: string; pendencia: PendenciaRevisao }>;
} {
  const resultado: ResultadoRevisaoPpc = RevisorPpc.resultadoParaInterface(d.arquivo, d.revisado);
  const vistas = new Set<string>();
  const pendencias = d.revisado.revisao.pendencias.flatMap((p) => {
    const chave = RevisorPpc.chaveDaPendencia(p);
    if (vistas.has(chave)) return [];
    vistas.add(chave);
    return [{ chave, pendencia: p }];
  });
  return {
    lista: {
      id: d.id,
      arquivo: d.arquivo,
      sha256: d.revisado.sha256,
      revisao: d.revisao,
      provider: d.provider,
      modelo: d.modelo,
      cnct: resultado.curso.cnct?.slug ?? null,
      forma: resultado.curso.forma,
      markdown: d.revisado.revisao.markdown,
      linhasTextoParaIa: d.revisado.revisao.linhasTextoParaIa,
      dadosConversao: d.revisado.revisao.dadosConversao ?? null,
      resultado,
      resultadosIa: d.resultadosIa ?? null,
    },
    pendencias,
  };
}

export interface OpcoesListaViva {
  /** Recebe o texto bruto de cada ação com IA (só o script de medição usa; o app não grava). */
  readonly registrarTexto?: (acao: string, chave: string, texto: string) => Effect.Effect<void>;
}

export const make = Effect.fn("ListaViva.make")(function* (opcoes: OpcoesListaViva = {}) {
  const persistencia = yield* RevisoesPpc.RevisoesPpc;
  const path = yield* Path.Path;
  const leiturasIa = yield* RevisaoIa.RevisaoIa;
  const revisor = yield* RevisorPpc.RevisorPpc;
  const { exigirAviso } = yield* Preferencias.Preferencias;
  const historico = yield* Historico.Historico;
  const contextoKb = yield* Effect.context<FontesNormativas.FontesNormativas | PacoteRevisaoPpc.PacoteRevisaoPpc>();
  const contextoMotor = yield* Effect.context<Motor.Motor | FileSystem.FileSystem>();
  const aleatorio = yield* SecureRandom.SecureRandom;
  // Uma ação com IA por vez: um clique duplo não paga duas vezes.
  const vez = yield* Semaphore.make(1);
  // Cache em memória da extração estática por `(lista, sha256, diaVigencia)`: não muda quando chegam novos blocos da IA.
  const cacheExtracao = new Map<string, ExtracaoPpc>();
  const versaoCacheExtracao = new Map<string, number>();
  const limparCacheExtracao = (listaId: string) => {
    versaoCacheExtracao.set(listaId, (versaoCacheExtracao.get(listaId) ?? 0) + 1);
    for (const chave of cacheExtracao.keys()) {
      if (chave.startsWith(`${listaId}:`)) cacheExtracao.delete(chave);
    }
  };
  const guardarCacheExtracao = (listaId: string, versaoEsperada: number, chave: string, valor: ExtracaoPpc) => {
    if ((versaoCacheExtracao.get(listaId) ?? 0) !== versaoEsperada) return;
    if (cacheExtracao.size >= 16) {
      const maisAntiga = cacheExtracao.keys().next().value;
      if (maisAntiga !== undefined) cacheExtracao.delete(maisAntiga);
    }
    cacheExtracao.set(chave, valor);
  };
  const EM_ANDAMENTO = "Já há uma ação com a IA em andamento nesta revisão. Espere ela terminar.";

  const falha = (arquivo: string, motivo: string) => new FalhaRevisaoPpc({ arquivo, motivo });

  const buscar = (id: string) =>
    persistencia.buscarLista(id).pipe(
      Effect.filterOrFail(
        (l): l is RevisoesPpc.RegistroLista => l !== null,
        () => falha("", "Esta lista de pendências não existe mais. Revise o PPC de novo."),
      ),
    );

  /** Grava a lista viva de um resultado e devolve o id dela. */
  const criarLista = Effect.fn("ListaViva.criarLista")(function* (
    d: Omit<DadosNovaLista, "id"> & { readonly id?: string },
    substitui?: string,
  ) {
    const id = d.id ?? `lista-${yield* aleatorio.uuidV4()}`;
    const { lista: nova, pendencias } = novaLista({ ...d, id });
    yield* persistencia
      .criarLista(nova, pendencias, substitui)
      .pipe(Effect.catchTags({ RevisaoEmAndamento: (e) => Effect.fail(falha(e.arquivo, e.message)) }));
    return id;
  });

  /** As conversas ao lado da lista, pela última da cadeia de continuações; as apagadas ficam de fora. */
  const conversasDa = Effect.fn("ListaViva.conversasDa")(function* (id: string) {
    const saida: Array<ListaPendencias["conversas"][number]> = [];
    for (const ligada of yield* persistencia.conversasDaLista(id)) {
      let atual = Option.getOrUndefined(yield* historico.buscar(ligada.conversa));
      while (atual?.continuadaCom !== undefined) {
        const seguinte = Option.getOrUndefined(yield* historico.buscar(atual.continuadaCom.id));
        if (seguinte === undefined) break;
        atual = seguinte;
      }
      if (atual === undefined) continue;
      saida.push({ conversa: atual.id, pasta: atual.pastaTrabalho, pendencia: ligada.pendencia, titulo: atual.titulo });
    }
    return saida;
  });

  const montar = Effect.fn("ListaViva.montar")(function* (registro: RevisoesPpc.RegistroLista) {
    const pendencias = yield* persistencia.pendencias(registro.id);
    const eventos = yield* persistencia.eventos(registro.id);
    const uso = yield* persistencia.usoLista(registro.id);
    const vivas: PendenciaViva[] = pendencias.map((p) => ({
      chave: p.chave,
      pendencia: p.pendencia,
      situacao: p.situacao,
      resolvidaPor: p.resolvidaPor,
      historico: eventos.filter((e) => e.chave === p.chave).map(({ chave: _, ...e }) => e),
      sugestao: p.sugestao,
      aceitaIa: p.pendencia.ficha !== "TRIAGEM",
      // A pendência da IA de antes da IA/modelo por bloco usa o da lista (só quando o provider bate).
      julgadaPor: p.pendencia.origem === "ia" ? (p.ia ?? registro.provider) : null,
      julgadaModelo:
        p.pendencia.origem === "ia"
          ? (p.modelo ?? (p.ia === null || p.ia === registro.provider ? registro.modelo : null))
          : null,
    }));
    return {
      id: registro.id,
      arquivoOriginal: registro.arquivo,
      sha256: registro.sha256,
      revisao: registro.revisao,
      provider: registro.provider,
      resultado: registro.resultado,
      conversas: yield* conversasDa(registro.id),
      pendencias: vivas,
      uso: { ...uso, custoUsd: Math.round(uso.custoUsd * 1000) / 1000 },
      criadaEm: registro.criadaEm,
      atualizadaEm: registro.atualizadaEm,
    } satisfies ListaPendencias;
  });

  const lista = (id: string) => buscar(id).pipe(Effect.flatMap(montar));

  const pendenciaDe = Effect.fn("ListaViva.pendencia")(function* (registro: RevisoesPpc.RegistroLista, chave: string) {
    const p = (yield* persistencia.pendencias(registro.id)).find((x) => x.chave === chave);
    if (!p) return yield* falha(registro.arquivo, "Esta pendência não está mais na lista.");
    return p;
  });

  const provedor = (registro: RevisoesPpc.RegistroLista, pedido?: Provider) => {
    const provider = pedido ?? registro.provider ?? "claude";
    const modelo = provider === registro.provider ? registro.modelo : (MODELO_PADRAO[provider] ?? null);
    return { provider, modelo };
  };

  const contextoPara = (
    registro: RevisoesPpc.RegistroLista,
    ficha: string,
    markdown = registro.markdown,
    linhas = registro.linhasTextoParaIa,
  ) =>
    contextoDaFicha({
      markdown,
      linhasTextoParaIa: linhas,
      cnct: registro.cnct,
      curso: cursoEmTexto(registro.resultado.curso),
      ficha,
    }).pipe(
      Effect.provideContext(contextoKb),
      Effect.tapError((erro) => Effect.logError("lista viva: contexto da ficha falhou", erro)),
      Effect.mapError(() =>
        falha(registro.arquivo, "Não foi possível montar o contexto deste critério. Reinicie o app e tente de novo."),
      ),
      Effect.filterOrFail(
        (c) => c !== null,
        () => falha(registro.arquivo, "Este apontamento não tem critério para a IA reavaliar."),
      ),
    );

  /** O começo de toda ação com IA: o aviso de uso aceito, a lista e a pendência. */
  const abrirAcao = Effect.fn("ListaViva.abrirAcao")(function* (id: string, chave: string) {
    yield* exigirAviso;
    const registro = yield* buscar(id);
    const p = yield* pendenciaDe(registro, chave);
    return { registro, p };
  });

  /**
   * O preparo de uma ação com IA sobre a pendência: o provider e o modelo, o contexto da ficha (do texto
   * revisado ou, na nova revisão com arquivo, do arquivo novo) e um nonce novo.
   */
  const prepararAcaoIa = Effect.fn("ListaViva.prepararAcaoIa")(function* (
    registro: RevisoesPpc.RegistroLista,
    p: RevisoesPpc.RegistroPendencia,
    pedido: Provider | undefined,
    texto?: { readonly markdown: string; readonly linhasTextoParaIa: readonly number[] },
  ) {
    const { provider, modelo } = provedor(registro, pedido);
    const ctx = yield* contextoPara(registro, p.pendencia.ficha, texto?.markdown, texto?.linhasTextoParaIa);
    const nonce = yield* novoNonce(aleatorio);
    return { provider, modelo, ctx, nonce };
  });

  /** O preparo da conversa (contestar, sugerir): mais os turnos anteriores da pendência e o prefixo. */
  const prepararConversa = Effect.fn("ListaViva.prepararConversa")(function* (
    registro: RevisoesPpc.RegistroLista,
    p: RevisoesPpc.RegistroPendencia,
    pedido: Provider | undefined,
  ) {
    const preparo = yield* prepararAcaoIa(registro, p, pedido);
    const eventos = (yield* persistencia.eventos(registro.id)).filter((e) => e.chave === p.chave);
    const prefixo = prefixoConversa({ ...preparo.ctx, pendencia: p.pendencia, nonce: preparo.nonce });
    return { ...preparo, anteriores: turnosAnteriores(eventos), prefixo };
  });

  /**
   * O fim de toda ação: a mudança da pendência e o evento no histórico (`fim`, com a pendência como está
   * agora, na trava da lista), e a lista atualizada. Se a pendência mudou enquanto a IA respondia, recusa
   * gravar por cima.
   */
  const concluirAcao = Effect.fn("ListaViva.concluirAcao")(function* (
    id: string,
    chave: string,
    fim: (atual: RevisoesPpc.RegistroPendencia) => readonly [MudancaDaAcao, RevisoesPpc.Evento],
    inicio?: RevisoesPpc.RegistroPendencia,
  ) {
    yield* persistencia.comTravaDaLista(
      id,
      Effect.gen(function* () {
        const registro = yield* buscar(id);
        const atual = (yield* persistencia.pendencias(id)).find((x) => x.chave === chave);
        const mudou =
          atual === undefined ||
          (inicio !== undefined && (atual.situacao !== inicio.situacao || atual.resolvidaPor !== inicio.resolvidaPor));
        if (mudou) return yield* falha(registro.arquivo, MUDOU_NO_MEIO);
        const [mudanca, evento] = fim(atual);
        yield* persistencia.mudarPendencia(id, chave, mudanca, evento);
      }),
    );
    return yield* lista(id);
  });

  /** Uma ação com IA por vez; a pausa do provider (limite, cota, queda) vira a frase para a pessoa. */
  const comIa = <A, R>(arquivo: string, efeito: Effect.Effect<A, FalhaRevisaoPpc | PausaRevisao | AvisoNaoAceito, R>) =>
    efeito.pipe(
      Effect.catchTags({ PausaRevisao: (pausa: PausaRevisao) => Effect.fail(falha(arquivo, pausa.motivo)) }),
      vez.withPermitsIfAvailable(1),
      Effect.flatMap((o) => (o._tag === "Some" ? Effect.succeed(o.value) : Effect.fail(falha(arquivo, EM_ANDAMENTO)))),
    );

  /* ------------------------------------------------------------ revisar, marcar */

  /**
   * Uma revisão nova, independente de qualquer outra do mesmo arquivo: só a pré-conferência, sem
   * resultados da IA nem situação herdados. As revisões anteriores do arquivo ficam como estão.
   */
  const revisarComEtapas = Effect.fn("ListaViva.revisar")(function* (
    entrada: RevisorPpc.EntradaRevisao,
    aoEtapa: RevisorPpc.AoEtapa,
  ) {
    const revisado = yield* revisor.revisarArquivo({ ...entrada, seOcupada: "recusar", aoEtapa });
    return yield* criarLista({
      arquivo: entrada.arquivo,
      revisado,
      revisao: null,
      provider: null,
      modelo: null,
      resultadosIa: null,
    });
  });

  const revisar = (entrada: RevisorPpc.EntradaRevisao) =>
    Stream.callback<EventoRevisaoPpc, FalhaRevisaoPpc>((fila) =>
      revisarComEtapas(entrada, (etapa) => {
        Queue.offerUnsafe(fila, { tipo: "etapa", etapa });
      }).pipe(
        Effect.flatMap((lista) => Queue.offer(fila, { tipo: "pronto", lista })),
        Effect.andThen(Queue.end(fila)),
      ),
    );

  const marcar = Effect.fn("ListaViva.marcar")(function* (id: string, chave: string, situacao: "aberta" | "resolvida") {
    const registro = yield* buscar(id);
    yield* pendenciaDe(registro, chave);
    return yield* concluirAcao(id, chave, () => [
      { situacao, resolvidaPor: "pessoa" },
      { acao: "marcar", situacao, texto: ROTULO_ACAO[situacao] },
    ]);
  });

  /* ------------------------------------------------------------ estimar */

  const estimar = Effect.fn("ListaViva.estimar")(function* (
    id: string,
    chave: string,
    acao: "contestar" | "sugerir" | "revisarDeNovo",
    pedido?: Provider,
  ) {
    const registro = yield* buscar(id);
    const p = yield* pendenciaDe(registro, chave);
    const { provider } = provedor(registro, pedido);
    // A nova revisão de uma ficha do código não usa IA.
    if (acao === "revisarDeNovo" && p.pendencia.origem === "codigo")
      return { provider, tokensEntrada: 0, tokensSaida: 0, segundos: 5, custoUsd: 0 } satisfies EstimativaAcao;
    // A contestação de uma pendência do código não vai à IA.
    if (acao === "contestar" && p.pendencia.origem === "codigo")
      return { provider, tokensEntrada: 0, tokensSaida: 0, segundos: 1, custoUsd: 0 } satisfies EstimativaAcao;
    // O mesmo texto que a ação manda, sobre o Markdown atual da lista.
    const texto =
      acao === "revisarDeNovo"
        ? textoRevisarDeNovo(p.pendencia, yield* prepararAcaoIa(registro, p, pedido))
        : acao === "contestar"
          ? textoContestacao(yield* prepararConversa(registro, p, pedido), MOTIVO_TIPICO)
          : textoSugestao(yield* prepararConversa(registro, p, pedido));
    return estimarAcao(texto.instrucoes.length + texto.pedido.length, acao, provider) satisfies EstimativaAcao;
  });

  /* ------------------------------------------------------------ conversa */

  /** Uma ação na conversa da pendência: uma sessão nova, sem ferramentas, com o pedido completo. */
  const conversar = (entrada: {
    registro: RevisoesPpc.RegistroLista;
    chave: string;
    acao: "contestar" | "sugerir";
    provider: Provider;
    modelo: string | null;
    texto: TextoDaAcao;
  }) =>
    turnoSemFerramentas({
      provider: entrada.provider,
      modelo: entrada.modelo,
      instrucoes: entrada.texto.instrucoes,
      texto: entrada.texto.pedido,
      tempoTurno: TEMPO_ACAO,
      numero: 1,
      registrarTentativa: (t) =>
        persistencia.gravarAcao(entrada.registro.id, entrada.chave, { acao: entrada.acao, ...t }),
      ...(opcoes.registrarTexto
        ? { registrarTexto: (_: number, texto: string) => opcoes.registrarTexto!(entrada.acao, entrada.chave, texto) }
        : {}),
    }).pipe(Effect.provideContext(contextoMotor));

  /* ------------------------------------------------------------ contestar */

  const contestar = Effect.fn("ListaViva.contestar")(
    function* (id: string, chave: string, motivo: string, pedido?: Provider) {
      const { registro, p } = yield* abrirAcao(id, chave);
      if (p.pendencia.ficha === "TRIAGEM")
        return yield* falha(
          registro.arquivo,
          "Este apontamento é da triagem: remova o trecho ou marque como resolvido.",
        );
      const limpo = motivo.trim();
      if (!limpo)
        return yield* falha(registro.arquivo, "Escreva por que você discorda. Um trecho do PPC ou uma norma ajudam.");
      if (limpo.length > LIMITE_MOTIVO)
        return yield* falha(
          registro.arquivo,
          `Escreva o motivo em até ${LIMITE_MOTIVO.toLocaleString("pt-BR")} caracteres.`,
        );
      // A pendência do código não sai por contestação: a discordância fica registrada (para a
      // curadoria das regras) e a saída é importar a nova versão do PPC corrigido. Sem IA, sem custo.
      if (p.pendencia.origem === "codigo")
        return yield* concluirAcao(
          id,
          chave,
          () => [
            { situacao: "contestada_mantida" },
            { acao: "contestar", situacao: "contestada_mantida", texto: `Mantida: ${MANTIDA_CODIGO}`, motivo: limpo },
          ],
          p,
        );
      const conversa = yield* prepararConversa(registro, p, pedido);
      const { ctx } = conversa;
      const turno = yield* conversar({
        registro,
        chave,
        acao: "contestar",
        provider: conversa.provider,
        modelo: conversa.modelo,
        texto: textoContestacao(conversa, limpo),
      });
      const decisao = turno.ferramentas.length
        ? {
            estado: "contestada_mantida" as const,
            explicacao: "A IA tentou usar uma ferramenta, o que a revisão não permite, e a resposta foi descartada.",
            trechos: [],
            problemas: [],
            iaPediuRetirar: false,
          }
        : conferirContestacao(turno.texto, {
            ficha: ctx.ficha,
            origem: "ia",
            recorte: ctx.recorte,
            secao: [ctx.proprio.texto, ctx.proprio.secaoNoComum ?? ""].filter(Boolean).join("\n\n"),
            fontes: new Set(ctx.fontes),
            trechosApontados: p.pendencia.evidencias.map((e) => e.trecho),
          });
      const texto =
        decisao.estado === "contestada_aceita"
          ? `Contestada com evidência conferida (fica para conferir): ${ponto(decisao.explicacao)} Trecho conferido: “${decisao.trechos[0]}”.`
          : `Mantida: ${ponto(decisao.explicacao)}${decisao.iaPediuRetirar && decisao.problemas.length ? ` O app não retirou porque ${decisao.problemas.join("; ")}.` : ""}`;
      return yield* concluirAcao(
        id,
        chave,
        () => [
          { situacao: decisao.estado },
          { acao: "contestar", situacao: decisao.estado, texto, motivo: limpo, uso: turno.uso },
        ],
        p,
      );
    },
    (e) => comIa("", e),
  );

  /* ------------------------------------------------------------ sugerir */

  const sugerir = Effect.fn("ListaViva.sugerir")(
    function* (id: string, chave: string, pedido?: Provider) {
      const { registro, p } = yield* abrirAcao(id, chave);
      if (p.pendencia.ficha === "TRIAGEM")
        return yield* falha(registro.arquivo, "Este apontamento é da triagem: o trecho sai do PPC, sem redação nova.");
      const conversa = yield* prepararConversa(registro, p, pedido);
      const { ctx } = conversa;
      const turno = yield* conversar({
        registro,
        chave,
        acao: "sugerir",
        provider: conversa.provider,
        modelo: conversa.modelo,
        texto: textoSugestao(conversa),
      });
      const sugestao = turno.ferramentas.length
        ? null
        : conferirSugestao(turno.texto, {
            recorte: ctx.recorte,
            contexto: ctx.contexto,
            fontes: new Set(ctx.fontes),
            pendencia: [
              textoDaPendencia(p.pendencia),
              p.pendencia.oQueFazer,
              ...p.pendencia.evidencias.map((e) => e.trecho),
            ].join("\n"),
          });
      // A sugestão não muda a situação: fica a de agora.
      if (sugestao === null) {
        yield* concluirAcao(id, chave, (atual) => [
          { situacao: atual.situacao, resolvidaPor: atual.resolvidaPor },
          {
            acao: "sugerir",
            situacao: atual.situacao,
            texto: "A IA não devolveu uma redação que o app pudesse conferir.",
            uso: turno.uso,
          },
        ]);
        return yield* falha(
          registro.arquivo,
          "A IA não devolveu uma redação que o app pudesse conferir. Tente de novo.",
        );
      }
      const n = sugestao.naoConferidos.length;
      return yield* concluirAcao(id, chave, (atual) => [
        { situacao: atual.situacao, resolvidaPor: atual.resolvidaPor, sugestao },
        {
          acao: "sugerir",
          situacao: atual.situacao,
          texto: `Redação sugerida pela IA, para você revisar${n ? `; ${n} ${n === 1 ? "fato não conferido" : "fatos não conferidos"} pelo app` : ""}.`,
          uso: turno.uso,
        },
      ]);
    },
    (e) => comIa("", e),
  );

  /* ------------------------------------------------------------ arquivo novo */

  /**
   * Converte e pré-confere (só o código) o `.docx` novo de uma lista, com o curso que a pessoa escolheu
   * (se escolheu), e recusa o mesmo arquivo e o que parece outro documento (outro curso, poucos títulos de
   * seção em comum, tamanho muito menor). `consequencia` completa a frase da recusa.
   */
  const lerArquivoNovo = Effect.fn("ListaViva.lerArquivoNovo")(function* (
    registro: RevisoesPpc.RegistroLista,
    arquivo: string,
    consequencia: string,
  ) {
    const novo = yield* revisor.revisarArquivo({ arquivo, ...cursoEscolhido(registro) });
    if (novo.sha256 === registro.sha256)
      return yield* falha(
        arquivo,
        "É o mesmo arquivo revisado. Salve as mudanças no editor e escolha o arquivo atualizado.",
      );
    const nome = path.basename(arquivo);
    const motivo = pareceOutroDocumento({ markdown: registro.markdown, curso: registro.resultado.curso }, novo.revisao);
    if (motivo !== null)
      return yield* falha(
        arquivo,
        `${nome} parece outro documento ou uma versão incompleta (${motivo}). Escolha a versão atualizada e completa deste PPC; ${consequencia}.`,
      );
    return { novo, nome };
  });

  /* ------------------------------------------------------------ revisarDeNovo */

  const revisarDeNovo = Effect.fn("ListaViva.revisarDeNovo")(
    function* (id: string, chave: string, arquivo?: string, pedido?: Provider) {
      const { registro, p } = yield* abrirAcao(id, chave);
      const atuais = yield* persistencia.pendencias(id);
      let textoBase: {
        readonly markdown: string;
        readonly linhasTextoParaIa: readonly number[];
        readonly pendencias?: ReadonlyArray<PendenciaRevisao>;
      };
      let nome: string;
      if (arquivo !== undefined) {
        const lido = yield* lerArquivoNovo(registro, arquivo, "a pendência não foi marcada como resolvida");
        nome = lido.nome;
        // O que a triagem do arquivo novo aponta (texto dirigido a IA, seções ausentes) e a lista não tem entra nela.
        const existentes = new Set(atuais.map((x) => x.chave));
        const novasTriagem = lido.novo.revisao.pendencias
          .filter((x) => x.ficha === "TRIAGEM")
          .map((x) => ({ chave: RevisorPpc.chaveDaPendencia(x), pendencia: x }))
          .filter((x) => !existentes.has(x.chave));
        if (novasTriagem.length)
          yield* persistencia.comTravaDaLista(
            id,
            persistencia.acrescentarPendencias(id, novasTriagem, `Apareceu na nova revisão de ${nome}.`),
          );
        textoBase = lido.novo.revisao;
      } else {
        nome = path.basename(registro.arquivo);
        textoBase = { markdown: registro.markdown, linhasTextoParaIa: registro.linhasTextoParaIa };
      }

      let resolvida: boolean;
      let texto: string;
      let uso = null;
      if (p.pendencia.origem === "codigo") {
        const pendenciasNovas =
          textoBase.pendencias ??
          (yield* revisor.montar({
            arquivo: registro.arquivo,
            markdown: textoBase.markdown,
            ...cursoEscolhido(registro),
          })).pendencias;
        // Casa todas as pendências do código da lista com as da nova conferência: distingue as regras da
        // triagem e os pontos distintos da mesma ficha (ex.: várias normas revogadas em referencias-vigencia-atualizada).
        const { casadas } = casarPendencias(
          atuais.filter((x) => x.pendencia.origem === "codigo"),
          pendenciasNovas.filter((x) => x.origem === "codigo"),
        );
        const ainda = casadas.get(chave) ?? null;
        resolvida = ainda === null;
        texto =
          ainda === null
            ? `Conferida na nova revisão de ${nome}: o critério não aponta mais este ponto.`
            : `A nova revisão de ${nome} ainda aponta: ${ponto(ainda.titulo)}`;
      } else {
        const preparo = yield* prepararAcaoIa(registro, p, pedido, textoBase);
        const { provider, modelo, ctx, nonce } = preparo;
        const bloco = blocoRevisarDeNovo(p.pendencia, ctx.ficha);
        // As instruções do julgamento, o `julgarBloco` as monta com o mesmo nonce.
        const julgado = yield* julgarBloco({
          provider,
          modelo,
          nonce,
          bloco,
          fichas: [ctx.ficha],
          pedido: textoRevisarDeNovo(p.pendencia, preparo).pedido,
          alvos: alvosPorRecorte([ctx.ficha], new Map([[ctx.ficha.id, ctx.proprio]]), ctx.comum),
          fontes: new Set(ctx.fontes),
          tempoTurno: TEMPO_ACAO,
          revisaoHumana: teveTextoParaIa(retirarTextoParaIa(textoBase.markdown, textoBase.linhasTextoParaIa)),
          registrarTentativa: (t) => persistencia.gravarAcao(id, chave, { acao: "revisarDeNovo", ...t }),
        }).pipe(Effect.provideContext(contextoMotor));
        const r: ResultadoFichaIa = julgado.resultado.resultados[0]!;
        uso = julgado.uso;
        resolvida = r.estado !== "FALHOU" && estadoDaIa(r) === null;
        texto = resolvida
          ? `Conferida na nova revisão de ${nome}: a IA avaliou o critério de novo e o app conferiu o trecho.`
          : r.estado === "FALHOU"
            ? `A nova revisão de ${nome} não pôde ser conferida (${r.motivoFalha ?? "resposta fora do formato"}); a pendência continua.`
            : `A nova revisão de ${nome} ainda aponta: ${ponto(r.justificativa)}`;
      }
      const situacao: SituacaoPendencia = resolvida ? "resolvida" : "aberta";
      return yield* concluirAcao(
        id,
        chave,
        () => [
          { situacao, resolvidaPor: "revisarDeNovo" },
          { acao: "revisarDeNovo", situacao, texto, uso },
        ],
        p,
      );
    },
    (e, _id, _chave, arquivo) => comIa(arquivo ?? "", e),
  );

  /* ------------------------------------------------------------ documento e verificação de leitura */

  /** Os resultados conferidos da leitura com IA que a lista guarda, para entrarem de novo na revisão. */
  const resultadosIa = (registro: RevisoesPpc.RegistroLista) => registro.resultadosIa ?? undefined;

  /** Na vez das escritas da lista: o texto e as pendências da mesma versão (nunca no meio de um arquivo novo). */
  const documento = Effect.fn("ListaViva.documento")(function* (id: string) {
    const baseNormas = yield* revisor.baseNormas;
    const { registro, pendencias, dadosConversao, chaveCache, versaoAntes, extracaoPronta } =
      yield* persistencia.comTravaDaLista(
        id,
        Effect.gen(function* () {
          const registro = yield* buscar(id);
          const versaoAntes = versaoCacheExtracao.get(registro.id) ?? 0;
          const chaveCache = baseNormas !== null ? `${registro.id}:${registro.sha256}:${baseNormas.diaVigencia}` : null;
          const extracaoPronta = chaveCache !== null ? cacheExtracao.get(chaveCache) : undefined;
          const dadosConversao =
            extracaoPronta === undefined ? yield* persistencia.dadosConversaoDaLista(registro.id) : null;
          return {
            registro,
            pendencias: yield* persistencia.pendencias(registro.id),
            dadosConversao,
            chaveCache,
            versaoAntes,
            extracaoPronta,
          };
        }),
      );
    const doc = documentoRevisado({ ...registro, pendencias, dadosConversao, baseNormas, extracaoPronta });
    if (extracaoPronta === undefined && chaveCache !== null) {
      guardarCacheExtracao(registro.id, versaoAntes, chaveCache, doc.extracao);
    }
    return doc;
  });

  /**
   * Confere a leitura com IA ligada à lista antes de trocar o que ela leu (o curso, o arquivo): recusa
   * com ela em andamento e indica se há revisão pausada/preparada para apagar depois que a troca concluir
   * (nunca antes das validações, para não perder uma leitura pausada numa ação recusada).
   */
  const verificarLeitura = Effect.fn("ListaViva.verificarLeitura")(function* (
    registro: RevisoesPpc.RegistroLista,
    acao: string,
  ) {
    if (registro.revisao === null) return { mantida: null as string | null, apagar: null as string | null };
    const revisao = yield* persistencia.resumoRevisao(registro.revisao);
    if (revisao === null) return { mantida: null as string | null, apagar: null as string | null };
    if (revisao.situacao === "em_andamento")
      return yield* falha(
        registro.arquivo,
        `A conferência com IA deste PPC está em andamento. Pause-a antes de ${acao}; o que ela já conferiu fica na lista.`,
      );
    if (revisao.situacao === "concluida") return { mantida: revisao.id, apagar: null as string | null };
    return { mantida: null as string | null, apagar: revisao.id };
  });

  /** Troca a lista inteira: espera as escritas curtas da lista e recusa se uma ação com IA está em andamento. */
  const trocandoALista = <A, E, R>(id: string, arquivo: string | undefined, efeito: Effect.Effect<A, E, R>) =>
    persistencia.comTravaDaLista(id, efeito).pipe(
      vez.withPermitsIfAvailable(1),
      Effect.flatMap((o) =>
        o._tag === "Some"
          ? Effect.succeed(o.value)
          : (arquivo !== undefined
              ? Effect.succeed(arquivo)
              : persistencia.buscarLista(id).pipe(Effect.map((r) => r?.arquivo ?? ""))
            ).pipe(Effect.flatMap((caminho) => Effect.fail(falha(caminho, EM_ANDAMENTO)))),
      ),
    );

  /* ------------------------------------------------------------ "Qual é o curso?" */

  const trocarCurso = Effect.fn("ListaViva.trocarCurso")(
    function* (id: string, cnct: string, forma: string | undefined) {
      const registro = yield* buscar(id);
      const { mantida, apagar } = yield* verificarLeitura(registro, "trocar o curso");
      const ia = resultadosIa(registro);
      const montado = yield* revisor.montar({
        arquivo: registro.arquivo,
        markdown: registro.markdown,
        cnct,
        ...(forma === undefined ? {} : { forma }),
        ...(ia ? { ia } : {}),
      });
      // A mesma revisão refeita com o curso sobre o Markdown já importado: a lista nova herda a situação,
      // o histórico e a sugestão de cada pendência, a leitura com IA e o uso das ações, e a anterior sai.
      const novaId = `lista-${yield* aleatorio.uuidV4()}`;
      const vistas = new Set<string>();
      const pendencias = montado.pendencias.flatMap((p) => {
        const chave = RevisorPpc.chaveDaPendencia(p);
        if (vistas.has(chave)) return [];
        vistas.add(chave);
        return [{ chave, pendencia: p }];
      });
      const dadosConversao = yield* persistencia.dadosConversaoDaLista(id);
      yield* persistencia
        .criarLista(
          {
            id: novaId,
            arquivo: registro.arquivo,
            sha256: registro.sha256,
            revisao: mantida,
            provider: registro.provider,
            modelo: registro.modelo,
            cnct: montado.resultado.curso.cnct?.slug ?? null,
            forma: montado.resultado.curso.forma,
            markdown: registro.markdown,
            linhasTextoParaIa: montado.linhasTextoParaIa,
            dadosConversao,
            resultado: montado.resultado,
            resultadosIa: registro.resultadosIa,
          },
          pendencias,
          id,
        )
        .pipe(Effect.catchTags({ RevisaoEmAndamento: (e) => Effect.fail(falha(e.arquivo, e.message)) }));
      limparCacheExtracao(id);
      if (apagar !== null) yield* leiturasIa.apagar(apagar);
      return yield* lista(novaId);
    },
    (efeito, id) => trocandoALista(id, undefined, efeito),
  );

  /* ------------------------------------------------------------ "Importar nova versão do PPC" */

  const revisarArquivoNovo = Effect.fn("ListaViva.revisarArquivoNovo")(
    function* (id: string, arquivo: string) {
      const registro = yield* buscar(id);
      const { apagar } = yield* verificarLeitura(registro, "importar a nova versão do PPC");
      const { novo, nome } = yield* lerArquivoNovo(registro, arquivo, "a lista não mudou");
      const pendencias = yield* persistencia.pendencias(id);
      const plano = planoArquivoNovo(pendencias, novo.revisao.pendencias, nome, novo.revisao.curso.cnct === null);
      const ia = resultadosIa(registro);
      const resultadoFinal = ia
        ? (yield* revisor.montar({
            arquivo,
            markdown: novo.revisao.markdown,
            ...cursoEscolhido(registro),
            ia,
          })).resultado
        : RevisorPpc.resultadoParaInterface(arquivo, novo);
      const curso = resultadoFinal.curso;
      yield* persistencia.aplicarArquivoNovo(id, plano.mudancas, plano.novas, `Apareceu na revisão de ${nome}.`, {
        arquivo,
        sha256: novo.sha256,
        markdown: novo.revisao.markdown,
        linhasTextoParaIa: novo.revisao.linhasTextoParaIa,
        dadosConversao: novo.revisao.dadosConversao ?? null,
        cnct: curso.cnct?.slug ?? null,
        forma: curso.forma,
        resultado: resultadoFinal,
      });
      limparCacheExtracao(id);
      if (apagar !== null) yield* leiturasIa.apagar(apagar);
      return {
        lista: yield* lista(id),
        resolvidas: plano.resolvidas,
        continuam: plano.continuam,
        novas: plano.contagemNovas,
      } satisfies ResultadoArquivoNovo;
    },
    (efeito, id, arquivo) => trocandoALista(id, arquivo, efeito),
  );

  // As leituras com IA das listas que expiram saem com elas.
  const expirar = (antesDe: string, manter: (lista: string) => boolean) =>
    persistencia.expirarListas(antesDe, manter).pipe(Effect.tap(() => leiturasIa.apagarOrfas));

  /** As discordâncias contra pendências do código, em CSV (separado por ponto e vírgula, como o Excel em português lê). */
  const exportarDiscordancias = persistencia.contestacoes.pipe(
    Effect.map((linhas) => {
      // Texto da pessoa e do PPC: o que começa como fórmula de planilha ganha um apóstrofo na frente.
      const campo = (t: string) => {
        const formula = /^[\t\r]/.test(t) || /^[=+\-@]/.test(t.trimStart());
        const limpo = t.replace(/"/g, '""').replace(/\s+/g, " ").trim();
        return `"${formula ? "'" : ""}${limpo}"`;
      };
      const cabeca = ["data", "arquivo", "ficha", "critério", "apontamento", "evidências", "motivo da coordenação"];
      const corpo = linhas
        .filter((l) => l.pendencia.origem === "codigo")
        .map((l) => {
          const evidencias = l.pendencia.evidencias
            .map((e) => {
              const rotulo = [e.papel, e.secao].filter(Boolean).join(" — ");
              return rotulo ? `[${rotulo}] ${e.trecho}` : e.trecho;
            })
            .join(" | ");
          return [
            l.em.slice(0, 10),
            l.arquivo.split(/[\\/]/).at(-1) ?? l.arquivo,
            l.pendencia.ficha,
            l.pendencia.tituloFicha,
            textoDaPendencia(l.pendencia).replaceAll("\n", " "),
            evidencias,
            l.motivo ?? "",
          ]
            .map(campo)
            .join(";");
        });
      return [cabeca.map(campo).join(";"), ...corpo].join("\r\n");
    }),
  );

  const todas = persistencia.todasListas.pipe(
    Effect.flatMap((ids) =>
      Effect.forEach(ids, (id) => lista(id).pipe(Effect.option)).pipe(
        Effect.map((achadas) => achadas.flatMap((o) => (o._tag === "Some" ? [o.value] : []))),
      ),
    ),
  );

  const resumos = persistencia.resumosListas;

  const arquivar = Effect.fn("ListaViva.arquivar")(function* (id: string, sim: boolean) {
    yield* persistencia.comTravaDaLista(
      id,
      Effect.gen(function* () {
        const registro = yield* buscar(id);
        if (sim) {
          const emAndamento = (yield* persistencia.revisoesDaLista(id)).some((r) => r.situacao === "em_andamento");
          if (emAndamento) {
            return yield* falha(registro.arquivo, "Pause a conferência com IA antes de arquivar esta revisão.");
          }
        }
        yield* persistencia.arquivarLista(id, sim);
      }),
    );
  });

  /**
   * Na vez das escritas da lista (`comTravaDaLista`): nenhuma troca de curso, arquivo novo ou revisão do
   * mesmo arquivo muda a lista no meio. A leitura com IA que espera a vez para mesclar é interrompida ali.
   */
  const apagar = Effect.fn("ListaViva.apagar")(function* (id: string) {
    yield* persistencia.comTravaDaLista(
      id,
      Effect.gen(function* () {
        const registro = yield* persistencia.buscarLista(id);
        if (registro === null) return;
        // As leituras da lista e a ligada a ela: a execução para antes, para não gravar um bloco numa lista
        // que não existe.
        const leituras = new Set((yield* persistencia.revisoesDaLista(id)).map((r) => r.id));
        if (registro.revisao !== null) leituras.add(registro.revisao);
        for (const leitura of leituras) yield* leiturasIa.apagar(leitura);
        yield* persistencia.apagarLista(id);
        limparCacheExtracao(id);
        yield* leiturasIa.apagarOrfas;
      }),
    );
  });

  return ListaViva.of({
    revisar,
    lista,
    todas,
    resumos,
    expirar,
    trocarCurso,
    arquivar,
    apagar,
    exportarDiscordancias,
    marcar,
    estimar,
    contestar,
    sugerir,
    revisarDeNovo,
    revisarArquivoNovo,
    documento,
  });
});

/**
 * Pede as `RevisoesPpc`, a `RevisaoIa`, o `RevisorPpc`, as `Preferencias`, o `Historico` (o título das
 * conversas ao lado), o `Motor`, o `FileSystem`, o `Path`, as `FontesNormativas` e o `PacoteRevisaoPpc` do `kb.sqlite`.
 */
export const layer = (opcoes: OpcoesListaViva = {}) => Layer.effect(ListaViva, make(opcoes));
