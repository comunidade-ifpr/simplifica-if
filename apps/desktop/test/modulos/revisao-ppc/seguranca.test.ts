/**
 * As regras da ponte do desktop no módulo `revisao-ppc`: só sai do diálogo ou da área de soltar um `.docx`
 * com caminho absoluto.
 */
import { describe, expect, test } from "vite-plus/test";
import { docxEscolhido } from "../../../src/modulos/revisao-ppc/seguranca.ts";

describe("revisão prévia: o `.docx` escolhido ou solto", () => {
  test("só .docx com caminho absoluto sai do diálogo ou da área de soltar", () => {
    expect(docxEscolhido("/Users/ana/PPCs/PPC Agro.DOCX")).toBe("/Users/ana/PPCs/PPC Agro.DOCX");
    expect(docxEscolhido("/Users/ana/PPCs/../PPCs/PPC Agro.docx")).toBe("/Users/ana/PPCs/PPC Agro.docx");
    expect(docxEscolhido("/Users/ana/PPCs/PPC Agro.pdf")).toBeUndefined();
    expect(docxEscolhido("PPC Agro.docx")).toBeUndefined();
    expect(docxEscolhido(undefined)).toBeUndefined();
    // O `File` solto sem caminho (criado por script): `webUtils.getPathForFile` dá "".
    expect(docxEscolhido("")).toBeUndefined();
  });
});
