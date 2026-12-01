/**
 * O prazo das esperas dos testes de navegador, em ms: o de `expect.element` e `expect.poll` (no
 * `vite.config.ts`) e o de `aguardar` (`test/navegador.tsx`). Arquivo à parte porque os dois lados o importam:
 * a configuração, no Node, e o apoio dos testes, no Chromium.
 */
export const PRAZO_ESPERA = 5_000;
