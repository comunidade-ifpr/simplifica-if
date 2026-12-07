// @effect-diagnostics nodeBuiltinImport:off -- processo principal do Electron, sem runtime Effect (ver README)
/**
 * As regras de segurança da ponte do desktop no módulo `revisao-ppc`, sem o Electron (os testes as
 * conferem com o Node): o `.docx` que a pessoa escolheu no diálogo ou soltou na área de soltar.
 */
import * as NodePath from "node:path";

/**
 * Um `.docx` escolhido no diálogo do sistema (`escolherDocx`) ou solto na área de soltar (`soltarDocx`);
 * `undefined` para outro arquivo e para o `File` sem caminho (`""`).
 */
export function docxEscolhido(caminho: unknown): string | undefined {
  if (typeof caminho !== "string" || !NodePath.isAbsolute(caminho)) return undefined;
  return NodePath.extname(caminho).toLowerCase() === ".docx" ? NodePath.normalize(caminho) : undefined;
}
