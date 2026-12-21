// @effect-diagnostics nodeBuiltinImport:off -- borda com o sistema de arquivos e o `worker_threads`
/**
 * `RevisorPpc`: a revisão prévia sem IA de um PPC em DOCX, atrás do RPC `revisaoPpc.revisar`.
 *
 * 1. Confere o pedido: caminho absoluto de um `.docx` que existe, até 20 MB (recusado antes de ler).
 * 2. Monta a base uma vez, do `kb.sqlite` que o servidor já serve, pela montagem única do `ppc`
 *    (`montarBaseRevisao`, sobre os serviços do kb): nada vem de arquivos do repositório, e o app
 *    empacotado, sem o checkout, faz a mesma revisão que os scripts e os testes do `ppc`.
 * 3. Roda `revisarDocx` num `Worker` (`trabalhador.ts`), com `resourceLimits` (512 MB de heap) e
 *    tempo máximo (30 s, depois `terminate()`): a conversão é síncrona e mantém o XML na memória, e o
 *    laço de eventos do servidor não pode parar. Estouro de memória, de tempo, `ErroDocx` e defeito
 *    viram uma `FalhaRevisaoPpc` com a frase em português; o servidor continua de pé.
 *
 * As etapas (`EtapaLeituraPpc`) vão para `aoEtapa` quando cada uma começa: `lendo` aqui, antes de ler os bytes, as
 * outras do Worker, como avisos de andamento (`WorkerLimitado.AvisoAndamento`).
 *
 * No app empacotado, o Worker é o `trabalhador-ppc.mjs` do bundle, ao lado do `bin.mjs`
 * (`apps/desktop/scripts/construir.ts`); no desenvolvimento, o `trabalhador.ts`.
 */
import * as NodeCrypto from "node:crypto";
import * as NodeFSP from "node:fs/promises";
import * as NodePath from "node:path";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Semaphore from "effect/Semaphore";
import {
  type EtapaLeituraPpc,
  FalhaRevisaoPpc,
  type PendenciaRevisao,
  type ResultadoRevisaoPpc,
} from "@simplifica-if/contratos-app/modulos/revisao-ppc";
import { mensagemErroDocx } from "@simplifica-if/docx/erro";
import type * as Cursos from "@simplifica-if/kb/Cursos";
import * as FontesNormativas from "@simplifica-if/kb/FontesNormativas";
import type * as Normas from "@simplifica-if/kb/Normas";
import type { Registro } from "@simplifica-if/kb/normas/registro";
import type * as PacoteRevisaoPpc from "@simplifica-if/kb/PacoteRevisaoPpc";
import { montarBaseRevisao } from "@simplifica-if/ppc/base-revisao";
import {
  chavePendencia,
  type EntradaIa,
  type PendenciaRevisao as PendenciaPpc,
  type RevisaoPrevia,
  revisarMarkdown,
  verificacaoDaBase,
} from "@simplifica-if/ppc/revisao-previa";
import type { ConsultaVigencia } from "@simplifica-if/ppc/verificadores/vigencia";
import * as ArquivosLiberados from "../../ArquivosLiberados.ts";
import { resumoDaFalha } from "../../observabilidade/resumoDaFalha.ts";
import * as WorkerLimitado from "../../WorkerLimitado.ts";
import type { AndamentoTrabalhador, PedidoTrabalhador, RespostaTrabalhador } from "./trabalho.ts";

/** Os limites da revisão (os do Worker e o do arquivo); os testes os apertam para provocar o estouro. */
export interface Limites extends WorkerLimitado.LimitesWorker {
  /** Tamanho máximo do arquivo, conferido antes de ler (o mesmo de `LIMITES_PADRAO.bytesDoArquivo`). */
  readonly bytesDoArquivo: number;
}

export const LIMITES: Limites = { bytesDoArquivo: 20 * 1024 * 1024, memoriaMb: 512, tempoMs: 30_000 };

export interface EntradaRevisao {
  readonly arquivo: string;
  readonly cnct?: string;
  readonly forma?: string;
}

/** Avisado quando cada etapa da leitura começa (síncrono: o Worker avisa por um evento do Node). */
export type AoEtapa = (etapa: EtapaLeituraPpc) => void;

/** Converte uma pendência do `ppc` para o contrato do app (sem `papel: undefined`). */
export const pendenciaParaContrato = (p: PendenciaPpc): PendenciaRevisao => ({
  ...p,
  evidencias: p.evidencias.map((e) => ({
    secao: e.secao,
    trecho: e.trecho,
    ...(e.papel === undefined ? {} : { papel: e.papel }),
  })),
});

/** A chave estável de uma pendência do contrato (adaptando `readonly evidencias` para `chavePendencia`). */
export const chaveDaPendencia = (
  p: Pick<PendenciaRevisao, "ficha" | "origem" | "evidencias" | "titulo" | "explicacao" | "faltas">,
): string => chavePendencia({ ...p, evidencias: [...p.evidencias] });

/** A revisão de um arquivo, com o Markdown convertido e o sha256 do `.docx` lido. */
export interface RevisaoDoArquivo {
  readonly revisao: Omit<RevisaoPrevia, "pendencias"> & { readonly pendencias: ReadonlyArray<PendenciaRevisao> };
  /** sha256 do `.docx` lido. */
  readonly sha256: string;
}

export interface EntradaRevisarArquivo extends EntradaRevisao {
  readonly ia?: EntradaIa;
  /** O que fazer se outra revisão já estiver rodando: `"esperar"` (padrão) ou `"recusar"`. */
  readonly seOcupada?: "esperar" | "recusar";
  /** Recusa o arquivo se o conteúdo mudou desde a preparação. */
  readonly sha256?: string;
  readonly aoEtapa?: AoEtapa;
}

/** O que a montagem leve recebe: o texto já convertido da lista e o curso escolhido, sem o `.docx`. */
export interface EntradaMontagem {
  readonly arquivo: string;
  readonly markdown: string;
  /** O curso que a pessoa escolheu ("Qual é o curso?"); sem ele, o identificado no texto. */
  readonly cnct?: string;
  readonly forma?: string;
  readonly ia?: EntradaIa;
}

export class RevisorPpc extends Context.Service<
  RevisorPpc,
  {
    /**
     * Converte o `.docx` em Markdown, identifica o curso, pré-confere e (com `ia`) junta os resultados da IA.
     * Confere arquivo liberado, extensão, tamanho e limites do Worker.
     */
    readonly revisarArquivo: (entrada: EntradaRevisarArquivo) => Effect.Effect<RevisaoDoArquivo, FalhaRevisaoPpc>;
    /**
     * O resultado e as pendências refeitos sobre o Markdown já convertido da lista, sem Worker e sem reler o
     * `.docx` (usado na mesclagem de cada bloco da leitura com IA, em "Qual é o curso?" e em `revisarDeNovo`
     * sobre o Markdown já importado).
     */
    readonly montar: (entrada: EntradaMontagem) => Effect.Effect<
      {
        readonly resultado: ResultadoRevisaoPpc;
        readonly pendencias: ReadonlyArray<PendenciaRevisao>;
        readonly linhasTextoParaIa: ReadonlyArray<number>;
      },
      FalhaRevisaoPpc
    >;
    /** Uma revisão está rodando agora? (a troca da base espera, M1.10) */
    readonly ocupada: Effect.Effect<boolean>;
    /**
     * Falha (com `escolherDeNovo`) se o arquivo não foi liberado pelo desktop nesta execução: a ação que
     * vai precisar lê-lo recusa antes de começar.
     */
    readonly exigirLiberado: (arquivo: string) => Effect.Effect<void, FalhaRevisaoPpc>;
    /** O sha256 de um `.docx` liberado, com as recusas da revisão (extensão, liberação, tamanho), sem revisá-lo. */
    readonly sha256: (arquivo: string) => Effect.Effect<string, FalhaRevisaoPpc>;
    /** Registro de normas e consulta de vigência na data atual, para a extração de normas citadas no leitor. */
    readonly baseNormas: Effect.Effect<{
      readonly registro: Registro;
      readonly vigencia: ConsultaVigencia;
      readonly diaVigencia: string;
    } | null>;
  }
>()("@simplifica-if/server/modulos/revisao-ppc/RevisorPpc") {}

/** O script do Worker: o `.ts` ao lado deste no desenvolvimento, o `trabalhador-ppc.mjs` no bundle. */
export const URL_TRABALHADOR = import.meta.url.endsWith(".ts")
  ? new URL("./trabalhador.ts", import.meta.url)
  : new URL("./trabalhador-ppc.mjs", import.meta.url);

/* ============================================================ Worker */

/** O tamanho na mensagem para a pessoa, pelo `Intl` em pt-BR (M1.14): "12,3 MB". */
const FORMATO_MB = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const megabytes = (bytes: number) => `${FORMATO_MB.format(bytes / 1024 / 1024)} MB`;

const ERRO_INTERNO = "Não foi possível revisar este arquivo por um erro interno do Simplifica IF.";

/** Roda o pedido no Worker (`WorkerLimitado`) e traduz o que não for revisão para a frase da pessoa. */
function rodarNoTrabalhador(
  executar: typeof WorkerLimitado.rodarNoWorker,
  pedido: PedidoTrabalhador,
  limites: Limites,
  falha: (motivo: string) => FalhaRevisaoPpc,
  aoEtapa?: AoEtapa,
): Effect.Effect<RevisaoPrevia, FalhaRevisaoPpc> {
  return executar<RespostaTrabalhador, AndamentoTrabalhador>(
    URL_TRABALHADOR,
    pedido,
    [pedido.bytes.buffer as ArrayBuffer],
    limites,
    aoEtapa,
  ).pipe(
    Effect.catchTags({
      FalhaWorker: (erro) => {
        switch (erro.motivo) {
          case "tempo":
            return Effect.fail(
              falha(
                `A revisão passou do tempo máximo (${Math.round(limites.tempoMs / 1000)} s) e foi interrompida. O arquivo pode ter estrutura incomum; salve-o de novo no Word como .docx e tente outra vez.`,
              ),
            );
          case "parou":
            return Effect.fail(falha("A revisão parou antes de terminar. Tente de novo."));
          case "memoria":
          case "erro":
            return Effect.logError(`revisão prévia: o Worker falhou: ${resumoDaFalha(erro)}`).pipe(
              Effect.andThen(
                Effect.fail(
                  falha(
                    erro.motivo === "memoria"
                      ? "O arquivo exigiu memória demais para ser revisado. Compacte as imagens no Word (Arquivo > Compactar imagens) ou retire anexos grandes, e tente de novo."
                      : ERRO_INTERNO,
                  ),
                ),
              ),
            );
        }
      },
    }),
    Effect.flatMap((resposta) => {
      if (resposta.ok) return Effect.succeed(resposta.revisao);
      return "arquivoInvalido" in resposta
        ? Effect.fail(falha(mensagemErroDocx(resposta.arquivoInvalido)))
        : Effect.logError(`revisão prévia: defeito no Worker: ${resumoDaFalha(resposta.defeito)}`).pipe(
            Effect.andThen(Effect.fail(falha(ERRO_INTERNO))),
          );
    }),
  );
}

/* ============================================================ serviço */

/** O resultado para a interface (sem as pendências, que vão à lista, o Markdown, as linhas da triagem e os metadados do DOCX). */
export const resultadoParaInterface = (arquivo: string, r: RevisaoDoArquivo): ResultadoRevisaoPpc => {
  const { markdown: _, linhasTextoParaIa: __, pendencias: ___, dadosConversao: ____, ...resto } = r.revisao;
  return { arquivoOriginal: arquivo, ...resto };
};

export interface OpcoesRevisao {
  readonly limites?: Partial<Limites>;
}

export const make = Effect.fn("RevisorPpc.make")(function* (opcoes: OpcoesRevisao = {}) {
  const limites = { ...LIMITES, ...opcoes.limites };
  const executar = yield* WorkerLimitado.Executor;
  const contexto = yield* Effect.context<
    FontesNormativas.FontesNormativas | Cursos.Cursos | Normas.Normas | PacoteRevisaoPpc.PacoteRevisaoPpc
  >();
  const { diaDaVigencia } = Context.get(contexto, FontesNormativas.FontesNormativas);
  // A base é montada na primeira revisão e reaproveitada (o banco é só de leitura).
  const base = yield* Effect.cached(
    montarBaseRevisao.pipe(
      Effect.provideContext(contexto),
      Effect.tapError((erro) => Effect.logError("revisão prévia: base indisponível", erro)),
    ),
  );

  // Só revisa arquivos liberados pelo desktop nesta execução: um cliente do RPC não manda o servidor ler um `.docx` qualquer.
  const liberacao = yield* ArquivosLiberados.ArquivosLiberados;
  // Uma revisão por vez: cada Worker pode usar até `memoriaMb` de heap.
  const vez = yield* Semaphore.make(1);

  const exigirLiberado = Effect.fn("RevisorPpc.exigirLiberado")(function* (arquivo: string) {
    if (yield* liberacao.liberado(arquivo)) return;
    return yield* new FalhaRevisaoPpc({
      arquivo,
      motivo: `Escolha de novo o arquivo “${NodePath.basename(arquivo)}”, pelo botão “Escolher o PPC” ou soltando-o na janela do app.`,
      escolherDeNovo: true,
    });
  });

  const lerArquivo = Effect.fn("RevisorPpc.lerArquivo")(function* (arquivo: string, aoEtapa?: AoEtapa) {
    const falha = (motivo: string) => new FalhaRevisaoPpc({ arquivo, motivo });
    if (!NodePath.isAbsolute(arquivo) || NodePath.extname(arquivo).toLowerCase() !== ".docx")
      return yield* falha("Escolha um arquivo do Word (.docx).");
    yield* exigirLiberado(arquivo);
    const info = yield* Effect.tryPromise({
      try: () => NodeFSP.stat(arquivo),
      catch: () => falha("O arquivo não foi encontrado ou não pode ser lido."),
    });
    if (!info.isFile()) return yield* falha("Escolha um arquivo do Word (.docx).");
    if (info.size > limites.bytesDoArquivo)
      return yield* falha(
        `O arquivo tem ${megabytes(info.size)}, acima do limite de ${megabytes(limites.bytesDoArquivo)}. Compacte as imagens no Word (Arquivo > Compactar imagens) e tente de novo.`,
      );
    // A leitura começa depois das recusas (extensão, liberação, tamanho): uma recusa não mostra etapa.
    aoEtapa?.("lendo");
    const bytes = yield* Effect.tryPromise({
      try: () => NodeFSP.readFile(arquivo),
      catch: () => falha("O arquivo não pode ser lido."),
    });
    const sha256 = NodeCrypto.createHash("sha256").update(bytes).digest("hex");
    return { bytes, sha256 };
  });

  const revisarUm = Effect.fn("RevisorPpc.revisarArquivo")(function* (entrada: EntradaRevisarArquivo) {
    const arquivo = entrada.arquivo;
    const falha = (motivo: string) => new FalhaRevisaoPpc({ arquivo, motivo });
    const { bytes, sha256 } = yield* lerArquivo(arquivo, entrada.aoEtapa);
    if (entrada.sha256 !== undefined && entrada.sha256 !== sha256)
      return yield* falha(
        "O arquivo mudou depois que a revisão começou. Revise o arquivo de novo para começar outra revisão.",
      );
    const dados = yield* base.pipe(
      Effect.mapError(() => falha("A base de normas do Simplifica IF não pôde ser lida. Reinicie o app.")),
    );
    const revisao = yield* rodarNoTrabalhador(
      executar,
      {
        // Cópia própria: o buffer é transferido ao Worker, e um `Buffer` do Node pode ser fatia de um pool.
        bytes: new Uint8Array(bytes),
        nome: NodePath.basename(arquivo),
        // A base fica em cache; a vigência, não: cada revisão a calcula no próprio dia.
        base: { ...dados, dataBase: yield* diaDaVigencia },
        cnct: entrada.cnct,
        forma: entrada.forma,
        ia: entrada.ia,
      },
      limites,
      falha,
      entrada.aoEtapa,
    );
    return {
      revisao: { ...revisao, pendencias: revisao.pendencias.map(pendenciaParaContrato) },
      sha256,
    } satisfies RevisaoDoArquivo;
  });

  const revisarArquivo = (entrada: EntradaRevisarArquivo) =>
    entrada.seOcupada === "recusar"
      ? revisarUm(entrada).pipe(
          vez.withPermitsIfAvailable(1),
          Effect.flatMap(
            Option.match({
              onSome: (resultado) => Effect.succeed(resultado),
              onNone: () =>
                Effect.fail(
                  new FalhaRevisaoPpc({
                    arquivo: entrada.arquivo,
                    motivo: "Já há uma revisão em andamento. Espere ela terminar e tente de novo.",
                  }),
                ),
            }),
          ),
        )
      : revisarUm(entrada).pipe(vez.withPermits(1));

  // A parte da base dos verificadores que não depende do PPC, montada uma vez (o registro e a vigência).
  const verificacao = yield* Effect.cached(base.pipe(Effect.map((dados) => ({ dados, ...verificacaoDaBase(dados) }))));

  const montar = Effect.fn("RevisorPpc.montar")(function* (entrada: EntradaMontagem) {
    const { dados, ...comum } = yield* verificacao.pipe(
      Effect.mapError(
        () =>
          new FalhaRevisaoPpc({
            arquivo: entrada.arquivo,
            motivo: "A base de normas do Simplifica IF não pôde ser lida. Reinicie o app.",
          }),
      ),
    );
    const dataAtual = yield* diaDaVigencia;
    const baseDoDia = dataAtual === dados.dataBase ? dados : { ...dados, dataBase: dataAtual };
    const texto = revisarMarkdown(entrada.markdown, baseDoDia, {
      ia: entrada.ia,
      cnct: entrada.cnct,
      forma: entrada.forma,
      verificacao: dataAtual === dados.dataBase ? comum : verificacaoDaBase(baseDoDia),
    });
    const { pendencias, linhasTextoParaIa, ...resto } = texto;
    return {
      resultado: { arquivoOriginal: entrada.arquivo, ...resto },
      pendencias: pendencias.map(pendenciaParaContrato),
      linhasTextoParaIa,
    };
  });

  const ocupada = vez.withPermitsIfAvailable(1)(Effect.void).pipe(Effect.map(Option.isNone));
  const sha256 = Effect.fn("RevisorPpc.sha256")(function* (arquivo: string) {
    return (yield* lerArquivo(arquivo)).sha256;
  });
  const baseNormas = Effect.gen(function* () {
    const { dados, ...comum } = yield* verificacao;
    const dataAtual = yield* diaDaVigencia;
    const atual = dataAtual === dados.dataBase ? comum : verificacaoDaBase({ ...dados, dataBase: dataAtual });
    return { registro: atual.registro, vigencia: atual.vigencia, diaVigencia: dataAtual };
  }).pipe(Effect.orElseSucceed(() => null));
  return RevisorPpc.of({ revisarArquivo, montar, ocupada, exigirLiberado, sha256, baseNormas });
});

/**
 * O serviço sobre os serviços do kb (`FontesNormativas`, `Cursos`, `Normas` e `PacoteRevisaoPpc` do
 * `kb.sqlite`, os do `Leitura` do servidor) e os `ArquivosLiberados`.
 */
export const layer = (opcoes: OpcoesRevisao = {}) => Layer.effect(RevisorPpc, make(opcoes));
