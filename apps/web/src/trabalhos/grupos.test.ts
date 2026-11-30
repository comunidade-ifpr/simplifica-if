import { assert, describe, it } from "@effect/vitest";
import { agruparPorData, ANTES_INICIAL, grupoDaData } from "./grupos.ts";

// Segunda-feira, 30/11/2026, às 9h no fuso local.
const AGORA = new Date(2026, 10, 30, 9, 0);
const local = (dia: number, mes: number, hora = 12) => new Date(2026, mes - 1, dia, hora).toISOString();

describe("grupoDaData", () => {
  it("hoje vai do começo do dia local até agora, e o futuro conta como hoje", () => {
    assert.strictEqual(grupoDaData(local(30, 11, 0), AGORA), "hoje");
    assert.strictEqual(grupoDaData(local(30, 11, 23), AGORA), "hoje");
    assert.strictEqual(grupoDaData(local(2, 12), AGORA), "hoje");
  });

  it("esta semana são os seis dias antes de hoje, mesmo os da semana passada do calendário", () => {
    assert.strictEqual(grupoDaData(local(29, 11, 23), AGORA), "semana");
    assert.strictEqual(grupoDaData(local(26, 11), AGORA), "semana");
    assert.strictEqual(grupoDaData(local(24, 11, 0), AGORA), "semana");
    assert.strictEqual(grupoDaData(local(23, 11, 23), AGORA), "antes");
  });

  it("a data que não se lê vai para Antes", () => {
    assert.strictEqual(grupoDaData("ontem", AGORA), "antes");
  });
});

describe("agruparPorData", () => {
  const item = (id: string, data: string) => ({ id, data });
  const ids = (grupos: ReturnType<typeof agruparPorData<{ id: string; data: string }>>) =>
    grupos.map((g) => [g.grupo, g.itens.map((i) => i.id), g.ocultos] as const);

  it("ordena do uso mais recente ao mais antigo e tira os grupos vazios", () => {
    const grupos = agruparPorData(
      [item("antiga", local(1, 11)), item("manha", local(30, 11, 8)), item("tarde", local(30, 11, 18))],
      (i) => i.data,
      AGORA,
    );
    assert.deepStrictEqual(ids(grupos), [
      ["hoje", ["tarde", "manha"], 0],
      ["antes", ["antiga"], 0],
    ]);
  });

  it("Hoje e Esta semana vêm inteiros; Antes, só até o limite", () => {
    const hoje = Array.from({ length: 15 }, (_, i) => item(`h${i}`, local(30, 11, 8)));
    const antes = Array.from({ length: 35 }, (_, i) => item(`a${i}`, new Date(2026, 9, 31 - i).toISOString()));
    const grupos = agruparPorData([...hoje, ...antes], (i) => i.data, AGORA);
    assert.strictEqual(grupos[0]!.itens.length, 15);
    assert.strictEqual(grupos[1]!.itens.length, ANTES_INICIAL);
    assert.strictEqual(grupos[1]!.ocultos, 25);
    assert.deepStrictEqual(
      grupos[1]!.itens.map((i) => i.id),
      antes.slice(0, ANTES_INICIAL).map((i) => i.id),
    );
    // "Mostrar mais" duas vezes: 10 + 20 + 20 passa do total, e nada fica oculto.
    const maisDuas = agruparPorData([...hoje, ...antes], (i) => i.data, AGORA, 50);
    assert.strictEqual(maisDuas[1]!.itens.length, 35);
    assert.strictEqual(maisDuas[1]!.ocultos, 0);
  });
});
