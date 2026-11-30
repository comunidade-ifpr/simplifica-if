import { assert, describe, it } from "@effect/vitest";
import { decidirColunas, LARGURA_LISTA, larguraPadraoDoPainel, PAINEL_ENCOLHIDO } from "./largura.ts";

// O trilho tem 84 px (`Trilho.tsx`).
const TRILHO = 84;
const SOLTA = { preso: false, listaRecolhida: false } as const;
/** As medidas numa janela de `janela` px, com o painel aberto na largura padrão (ou fechado). */
const medidas = (janela: number, painel: "padrao" | "fechado" | number = "padrao") => ({
  area: janela - TRILHO,
  lista: LARGURA_LISTA,
  painel: painel === "fechado" ? 0 : painel === "padrao" ? larguraPadraoDoPainel(janela) : painel,
  painelEscolhido: typeof painel === "number",
});

describe("larguraPadraoDoPainel", () => {
  it("38% da janela, até 40rem, nunca menos de 20rem", () => {
    assert.strictEqual(larguraPadraoDoPainel(1366), 519);
    assert.strictEqual(larguraPadraoDoPainel(1280), 486);
    assert.strictEqual(larguraPadraoDoPainel(1920), 640);
    assert.strictEqual(larguraPadraoDoPainel(800), 320);
  });
});

describe("decidirColunas", () => {
  it("no notebook de 1366, a lista fica ao lado sem o painel e recolhe com ele, que cabe sem encolher", () => {
    assert.deepStrictEqual(decidirColunas(medidas(1366, "fechado"), SOLTA), {
      listaCabe: true,
      listaAoLado: true,
      painelEstreito: false,
      larguraPainel: undefined,
    });
    // 1366 − 84 − 519 = 763: o painel cabe em coluna sem a lista; com ela, sobrariam 507.
    assert.deepStrictEqual(decidirColunas(medidas(1366), SOLTA), {
      listaCabe: false,
      listaAoLado: false,
      painelEstreito: false,
      larguraPainel: undefined,
    });
  });

  it("em 1280 (Full HD a 150%), o painel padrão encolhe para continuar coluna, e a lista recolhe", () => {
    // 1280 − 84 − 486 = 710 < 760: o painel encolhe para 1196 − 760 = 436 px (não menos que 416).
    const colunas = decidirColunas(medidas(1280), SOLTA);
    assert.deepStrictEqual(colunas, {
      listaCabe: false,
      listaAoLado: false,
      painelEstreito: false,
      larguraPainel: 436,
    });
    assert.isAtLeast(colunas.larguraPainel!, PAINEL_ENCOLHIDO);
  });

  it("a largura escolhida à mão não encolhe: o painel vem por cima, e a lista fica recolhida com ele aberto", () => {
    const colunas = decidirColunas(medidas(1280, 486), SOLTA);
    assert.deepStrictEqual(colunas, {
      listaCabe: false,
      listaAoLado: false,
      painelEstreito: true,
      larguraPainel: undefined,
    });
  });

  it("abaixo do encolhido, o painel vem por cima e a lista fica recolhida enquanto ele está aberto", () => {
    // 1150 − 84 − 416 = 650: nem encolhido cabe. Sem o painel, a lista caberia (810).
    assert.isTrue(decidirColunas(medidas(1150, "fechado"), SOLTA).listaAoLado);
    const porCima = decidirColunas(medidas(1150), SOLTA);
    assert.isTrue(porCima.painelEstreito);
    assert.isFalse(porCima.listaCabe);
    assert.strictEqual(porCima.larguraPainel, undefined);
    // Preso ao lado, o painel é coluna na largura dele, e a lista recolhe.
    const preso = decidirColunas(medidas(1150), { preso: true, listaRecolhida: false });
    assert.isTrue(preso.painelEstreito);
    assert.isFalse(preso.listaAoLado);
  });

  it("em 1920 cabem as quatro colunas (painel de 640 px)", () => {
    const colunas = decidirColunas(medidas(1920), SOLTA);
    assert.isTrue(colunas.listaAoLado);
    assert.isFalse(colunas.painelEstreito);
    assert.strictEqual(colunas.larguraPainel, undefined);
  });

  it("recolhida à mão, a lista não volta ao lado mesmo cabendo", () => {
    const colunas = decidirColunas(medidas(1920, "fechado"), { preso: false, listaRecolhida: true });
    assert.isTrue(colunas.listaCabe);
    assert.isFalse(colunas.listaAoLado);
  });

  it("na janela mínima (800 px), a lista nunca cabe ao lado", () => {
    const colunas = decidirColunas(medidas(800, "fechado"), SOLTA);
    assert.isFalse(colunas.listaCabe);
    assert.isFalse(colunas.listaAoLado);
  });

  it("a lista alargada pela pessoa recolhe antes", () => {
    assert.isTrue(decidirColunas(medidas(1100, "fechado"), SOLTA).listaAoLado);
    assert.isFalse(decidirColunas({ ...medidas(1100, "fechado"), lista: 320 }, SOLTA).listaAoLado);
  });
});
