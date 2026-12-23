/**
 * O tipo de uma imagem pelo conteúdo, para a prévia dos anexos na conversa. Só PNG e JPEG, os formatos de
 * imagem de `EXTENSOES_DOCUMENTO`: a extensão é da pessoa (ou da IA) e pode mentir, e a data URL leva o tipo
 * que os bytes dizem.
 */
import * as Base64 from "effect/encoding/Base64";

export type TipoImagem = "image/png" | "image/jpeg";

const ASSINATURAS: ReadonlyArray<readonly [TipoImagem, ReadonlyArray<number>]> = [
  ["image/png", [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]],
  ["image/jpeg", [0xff, 0xd8, 0xff]],
];

/** O tipo pelos primeiros bytes; `undefined` se não é PNG nem JPEG. */
export const tipoDaImagem = (bytes: Uint8Array): TipoImagem | undefined =>
  ASSINATURAS.find(([, assinatura]) => assinatura.every((byte, i) => bytes[i] === byte))?.[0];

export const dataUrlDaImagem = (tipo: TipoImagem, bytes: Uint8Array): string =>
  `data:${tipo};base64,${Base64.encode(bytes)}`;
