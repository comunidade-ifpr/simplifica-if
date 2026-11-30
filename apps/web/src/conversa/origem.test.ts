import { assert, describe, it } from "@effect/vitest";
import { rotaDaOrigem } from "./origem.ts";

const com = (rota: string | null) => rotaDaOrigem({ id: "c1", origem: { rotulo: "da revisão", rota } });

describe("rotaDaOrigem", () => {
  it("sem origem, ou com a origem que deixou de existir, não leva a lugar nenhum", () => {
    assert.strictEqual(rotaDaOrigem({ id: "c1" }), undefined);
    assert.strictEqual(com(null), undefined);
  });

  it("acrescenta a conversa à busca da rota, guardando o resto e o fragmento", () => {
    assert.strictEqual(com("/revisao-ppc?id=l1"), "/revisao-ppc?id=l1&conversa=c1");
    assert.strictEqual(com("/revisao-ppc?id=l1#p-3"), "/revisao-ppc?id=l1&conversa=c1#p-3");
    assert.strictEqual(com("/revisao-ppc?id=l1&conversa=outra"), "/revisao-ppc?id=l1&conversa=c1");
  });

  it("recusa a rota vazia, a externa e a inválida", () => {
    assert.strictEqual(com(""), undefined);
    assert.strictEqual(com("revisao-ppc?id=l1"), undefined);
    assert.strictEqual(com("https://exemplo.com/revisao-ppc"), undefined);
    assert.strictEqual(com("//exemplo.com/revisao-ppc"), undefined);
    assert.strictEqual(com("/\\exemplo.com/revisao-ppc"), undefined);
    // `new URL` lança com este host (o "/\" vira "//"); a função não.
    assert.strictEqual(com("/\\["), undefined);
  });
});
