/**
 * Roda antes de cada arquivo de teste de navegador (`setupFiles` do `vite.config.ts`): o que todo arquivo
 * repetia. A ponte do desktop simulada (`window.simplifica`) e o que um teste espiou ou trocou com
 * `vi.spyOn` (a área de transferência, o `document.hasFocus`) só valem no teste que os monta, também quando ele
 * falha.
 */
import { afterEach, vi } from "vite-plus/test";

afterEach(() => {
  delete window.simplifica;
  vi.restoreAllMocks();
});
