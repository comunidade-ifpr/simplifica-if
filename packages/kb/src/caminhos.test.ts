// @effect-diagnostics nodeBuiltinImport:off -- confere no disco os caminhos do checkout
/** Todo caminho de `CAMINHOS` existe no checkout: arquivo movido ou renomeado aparece aqui pelo nome. */
import * as NodeFS from "node:fs";
import { expect, test } from "@effect/vitest";
import { CAMINHOS, noCheckout, raizRepositorio } from "./caminhos.ts";

// o banco é gerado (`pnpm kb:compilar`) e fica fora do git
const { banco: _, ...versionados } = CAMINHOS;

test.each(Object.entries(versionados))("CAMINHOS.%s existe no checkout: %s", (_chave, caminho) => {
  expect(NodeFS.existsSync(noCheckout(raizRepositorio(), caminho))).toBe(true);
});
