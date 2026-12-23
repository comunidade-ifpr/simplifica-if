/** A pasta de trabalho da conversa: criar, anexar, ver e desfazer. */
import { SessaoDesconhecida, TurnoEmAndamento } from "@simplifica-if/motor/erros";
import * as Schema from "effect/Schema";
import { Rpc, RpcGroup } from "effect/rpc";

const EntradaSessao = Schema.Struct({ sessao: Schema.String });

/**
 * Uma recusa da pasta de trabalho (criar, anexar, ver, desfazer), com a frase para a pessoa em
 * `motivo`. Em `cause`, só o resumo da falha de arquivo embaixo dela (o `resumoDaFalha` do servidor:
 * tipo, motivo, método e chamada do sistema), nunca o erro original: ele traz o caminho, e o span que
 * termina com a `FalhaPasta` grava a cadeia de `cause` inteira no trace. O servidor não manda o
 * `cause` à interface.
 */
export class FalhaPasta extends Schema.TaggedError<FalhaPasta>()("FalhaPasta", {
  motivo: Schema.String,
  cause: Schema.optional(Schema.String),
}) {
  override get message(): string {
    return this.motivo;
  }
}
export const ehFalhaPasta = Schema.is(FalhaPasta);

/** Um arquivo da pasta de trabalho da conversa. */
export const ArquivoPasta = Schema.Struct({
  /** O caminho relativo à pasta, com `/`. */
  nome: Schema.String,
  /** O caminho absoluto (para "Abrir" e "Mostrar na pasta" no desktop). */
  caminho: Schema.String,
  tamanho: Schema.Number,
  /** ISO 8601. */
  alteradoEm: Schema.String,
  /** `anexado`: entrou pelo app ("Anexar"); `pasta`: criado ou alterado na pasta (pela IA ou pela pessoa). */
  origem: Schema.Literals(["anexado", "pasta"]),
});
export type ArquivoPasta = typeof ArquivoPasta.Type;

/** O tamanho máximo de um arquivo anexado. */
export const ANEXO_MAXIMO_BYTES = 50 * 1024 * 1024;

/**
 * Um anexo da conversa como está agora na pasta, para a miniatura ou o cartão abaixo da mensagem. A pasta é
 * a fonte: o arquivo trocado depois do envio aparece na versão atual.
 */
export const AnexoDaConversa = Schema.Union([
  /** Um PNG ou JPEG que cabe na prévia. */
  Schema.TaggedStruct("Imagem", { caminho: Schema.String, tamanho: Schema.Number, dataUrl: Schema.String }),
  /** Outro documento, ou a imagem que não dá para mostrar, com o motivo em `semPrevia`. */
  Schema.TaggedStruct("Documento", {
    caminho: Schema.String,
    tamanho: Schema.Number,
    semPrevia: Schema.optionalKey(Schema.String),
  }),
  /** O arquivo saiu da pasta, ou o nome não é de um anexo dela. */
  Schema.TaggedStruct("Ausente", {}),
]);
export type AnexoDaConversa = typeof AnexoDaConversa.Type;

/** Um arquivo que a pessoa pôs ou mudou na pasta fora da conversa, com a versão em texto, quando há. */
export const ArquivoMudado = Schema.Struct({
  /** O caminho relativo à pasta, com `/`. */
  nome: Schema.String,
  texto: Schema.optionalKey(Schema.String),
  semTexto: Schema.optionalKey(Schema.String),
});
export type ArquivoMudado = typeof ArquivoMudado.Type;

/**
 * O que entrou ou mudou na pasta da tarefa sem a IA saber, avisado a ela junto com a mensagem do turno:
 * os arquivos anexados pelo app (`pasta.anexar`, pela caixa da conversa ou pelo painel da pasta) e o que
 * a pessoa mexeu fora da conversa (pelo Finder, pelo Word) desde o fim do último turno que chegou à IA.
 * Não entram o que a IA fez (ela sabe) nem a pasta oculta. A conversa o mostra numa linha abaixo da
 * mensagem.
 */
export const MudancasPasta = Schema.TaggedStruct("MudancasPasta", {
  anexados: Schema.Array(ArquivoMudado),
  novos: Schema.Array(ArquivoMudado),
  mudados: Schema.Array(ArquivoMudado),
  removidos: Schema.Array(Schema.String),
});
export type MudancasPasta = typeof MudancasPasta.Type;

/**
 * O que "Desfazer o que a IA fez nesta pasta" faria agora: só o que mudou **dentro** do turno mais
 * recente que mudou a pasta (o retrato de antes e o de depois do turno), não as mudanças feitas fora da
 * conversa depois dele.
 */
export const PrevisaoDesfazer = Schema.Struct({
  /** Há uma cópia diferente do estado atual para restaurar. */
  disponivel: Schema.Boolean,
  /** O turno cuja cópia (o estado de antes dele) seria restaurada. */
  turno: Schema.optionalKey(Schema.Number),
  /** Quando a cópia foi feita (ISO 8601). */
  copiaEm: Schema.optionalKey(Schema.String),
  /** Arquivos que sairiam (criados depois da cópia). */
  criados: Schema.Array(Schema.String),
  /** Arquivos que voltariam ao conteúdo da cópia. */
  alterados: Schema.Array(Schema.String),
  /** Arquivos que voltariam (apagados depois da cópia). */
  apagados: Schema.Array(Schema.String),
  /**
   * Dos arquivos acima, os que também mudaram fora da conversa depois do turno (a pessoa os editou no
   * Word, por exemplo). Sem `incluirForaDaConversa`, o Desfazer os deixa como estão.
   */
  foraDaConversa: Schema.Array(Schema.String),
  /** Por que não há cópia de algum turno (pasta grande demais), em linguagem simples. */
  aviso: Schema.optionalKey(Schema.String),
});
export type PrevisaoDesfazer = typeof PrevisaoDesfazer.Type;

/** A pasta de trabalho de uma conversa. */
export const PastaConversa = Schema.Struct({
  pasta: Schema.String,
  /** A pasta foi criada pelo app em `Documentos/Simplifica IF` (só essas têm arquivos listados e "Desfazer"). */
  gerida: Schema.Boolean,
  arquivos: Schema.Array(ArquivoPasta),
  desfazer: PrevisaoDesfazer,
});
export type PastaConversa = typeof PastaConversa.Type;

export class GrupoPasta extends RpcGroup.make(
  /**
   * Cria a pasta de uma tarefa em `Documentos/Simplifica IF/<titulo>` (nome seguro, sem colisão:
   * ` (2)`, ` (3)`…) e devolve o caminho, para anexar e depois `conversa.iniciar`.
   */
  Rpc.make("pasta.criar", {
    payload: Schema.Struct({ titulo: Schema.String }),
    success: Schema.Struct({ pasta: Schema.String }),
    error: FalhaPasta,
  }),
  /**
   * Copia para a pasta (criada por `pasta.criar`) um arquivo escolhido no diálogo do desktop, que o
   * processo principal liberou (`CAMINHO_LIBERAR_ARQUIVO`); nome repetido ganha ` (2)`. O documento
   * que a IA não lê sozinha ganha a versão em texto, e o próximo turno avisa a IA do anexo
   * (`MudancasPasta.anexados`).
   */
  Rpc.make("pasta.anexar", {
    payload: Schema.Struct({ pasta: Schema.String, arquivo: Schema.String }),
    success: ArquivoPasta,
    error: FalhaPasta,
  }),
  /**
   * Grava na pasta uma imagem colada (PNG ou JPEG), que não tem caminho no disco, como "Imagem colada.png";
   * o resto é como em `pasta.anexar`.
   */
  Rpc.make("pasta.anexarImagem", {
    payload: Schema.Struct({ pasta: Schema.String, bytes: Schema.Uint8ArrayFromBase64 }),
    success: ArquivoPasta,
    error: FalhaPasta,
  }),
  /**
   * A miniatura (data URL) de uma imagem escolhida e ainda não anexada, só de arquivo que o processo principal
   * liberou; `null` para o que não é imagem ou não dá para mostrar.
   */
  Rpc.make("pasta.previaAnexo", {
    payload: Schema.Struct({ arquivo: Schema.String }),
    success: Schema.NullOr(Schema.String),
  }),
  /** Um anexo da conversa, pelo nome que ganhou na pasta (`MudancasPasta.anexados`). */
  Rpc.make("pasta.verAnexo", {
    payload: Schema.Struct({ sessao: Schema.String, nome: Schema.String }),
    success: AnexoDaConversa,
    error: SessaoDesconhecida,
  }),
  /** Os arquivos da pasta da conversa e o que "Desfazer" faria. */
  Rpc.make("pasta.ver", {
    payload: EntradaSessao,
    success: PastaConversa,
    error: Schema.Union([FalhaPasta, SessaoDesconhecida]),
  }),
  /**
   * Restaura a cópia da pasta do turno mais recente que a IA mudou (a de antes do turno) e devolve a
   * pasta depois. Recusa com turno em andamento.
   */
  Rpc.make("pasta.desfazer", {
    payload: Schema.Struct({
      sessao: Schema.String,
      /** Desfazer também os arquivos de `foraDaConversa` (perde a mudança feita fora da conversa). */
      incluirForaDaConversa: Schema.optionalKey(Schema.Boolean),
    }),
    success: PastaConversa,
    error: Schema.Union([FalhaPasta, SessaoDesconhecida, TurnoEmAndamento]),
  }),
) {}
