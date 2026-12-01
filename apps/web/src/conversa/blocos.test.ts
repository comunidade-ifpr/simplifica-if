import { assert, describe, it } from "@effect/vitest";
import { emBlocos, itemAVista } from "./blocos.ts";
import type { Item } from "./estado.ts";

let proxima = 0;
const chave = () => `i${++proxima}`;
const pessoa = (turno: number): Item => ({ tipo: "pessoa", chave: chave(), texto: "Pergunta", turno });
const resposta = (turno: number, texto: string): Item => ({
  tipo: "resposta",
  chave: chave(),
  texto,
  final: true,
  turno,
});
const ferramenta = (turno: number, nome: string): Item => ({
  tipo: "ferramenta",
  chave: chave(),
  id: nome,
  nome,
  classe: "mcp-app",
  situacao: "concluida",
  turno,
});

/** Os blocos resumidos: o texto da resposta, "consultas: <nomes>", "avaliação <turno>" ou o tipo do item. */
const resumo = (itens: ReadonlyArray<Item>, turnoAberto?: number) =>
  emBlocos(itens, turnoAberto).map((bloco) =>
    bloco.tipo === "ferramentas"
      ? `consultas: ${bloco.itens.map((item) => item.nome).join(", ")}`
      : bloco.tipo === "avaliacao"
        ? `avaliação ${bloco.turno}`
        : bloco.item.tipo === "resposta"
          ? bloco.item.texto
          : bloco.item.tipo,
  );

describe("emBlocos", () => {
  it("junta as chamadas de um turno num bloco só, no lugar da última, sem as da ferramenta `etapa`", () => {
    const itens = [
      pessoa(1),
      ferramenta(1, "ifpr.etapa"),
      resposta(1, "Vou consultar."),
      ferramenta(1, "ifpr.buscar_norma"),
      ferramenta(1, "mcp__ifpr__etapa"),
      resposta(1, "Agora leio a norma."),
      ferramenta(1, "ifpr.ler_dispositivos"),
      ferramenta(1, "etapa"),
      resposta(1, "Pronto."),
    ];
    assert.deepStrictEqual(resumo(itens), [
      "pessoa",
      "Vou consultar.",
      "Agora leio a norma.",
      "consultas: ifpr.buscar_norma, ifpr.ler_dispositivos",
      "Pronto.",
      "avaliação 1",
    ]);
    const bloco = emBlocos(itens, undefined).find((b) => b.tipo === "ferramentas");
    assert.strictEqual(bloco?.chave, "consultas-1");
  });

  it("o turno só com chamadas de `etapa` fica sem detalhes técnicos; cada turno tem o seu bloco", () => {
    const itens = [
      pessoa(1),
      ferramenta(1, "ifpr.etapa"),
      resposta(1, "Primeira."),
      pessoa(2),
      ferramenta(2, "ifpr.ficha_curso"),
      resposta(2, "Segunda."),
    ];
    assert.deepStrictEqual(resumo(itens, 2), [
      "pessoa",
      "Primeira.",
      "avaliação 1",
      "pessoa",
      "consultas: ifpr.ficha_curso",
      "Segunda.",
    ]);
  });

  it("a chamada de `etapa` não está à vista; as outras, sim", () => {
    assert.isFalse(itemAVista(ferramenta(1, "ifpr.etapa")));
    assert.isTrue(itemAVista(ferramenta(1, "ifpr.buscar_norma")));
    assert.isTrue(itemAVista(pessoa(1)));
  });
});
