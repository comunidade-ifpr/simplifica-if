import { assert, describe, it } from "@effect/vitest";
import { entradaDoTitulo } from "./titulo.ts";

const PEDIDO = "Confira a fundamentação normativa do documento {documento}, que está na pasta da tarefa.";

/** O título como o servidor o deriva (`derivarTitulo`, `apps/server/src/Conversas.ts`). */
const derivar = (texto: string) => {
  const linha = texto.trim().split(/\r?\n/, 1)[0]?.replace(/\s+/g, " ").trim() ?? "";
  return linha.length <= 80 ? linha : `${linha.slice(0, 79)}…`;
};
const titulo = (modelo: string, entrada: string) => derivar(modelo.replace(/\{[^{}]*\}/, entrada));

describe("entradaDoTitulo", () => {
  it("tira a entrada do pedido montado, mesmo com o texto depois dela dentro da entrada", () => {
    assert.strictEqual(entradaDoTitulo(titulo(PEDIDO, "a.md"), PEDIDO), "a.md");
    assert.strictEqual(
      entradaDoTitulo(titulo("Resuma o documento {doc}.", "parecer.md"), "Resuma o documento {doc}."),
      "parecer.md",
    );
    assert.strictEqual(
      entradaDoTitulo(titulo("Explique a {norma}.", "Res. CNE/CP 1/2021"), "Explique a {norma}."),
      "Res. CNE/CP 1/2021",
    );
    assert.strictEqual(
      entradaDoTitulo(titulo("Explique a {norma}.", "Res. CNE/CP 1/2021."), "Explique a {norma}."),
      "Res. CNE/CP 1/2021.",
    );
  });

  it("com o título cortado no texto depois da entrada, tira o pedaço que sobrou", () => {
    const cortado = titulo(PEDIDO, "edital-monitoria-2027.docx");
    assert.isTrue(cortado.endsWith("…"));
    assert.strictEqual(entradaDoTitulo(cortado, PEDIDO), "edital-monitoria-2027.docx");
  });

  it("com o corte na própria entrada, ela fica com “…”", () => {
    const cortado = titulo(PEDIDO, "um-nome-de-arquivo-muito-comprido-que-nao-cabe-no-titulo.docx");
    assert.strictEqual(entradaDoTitulo(cortado, PEDIDO), "um-nome-de-arquivo-muito-comprid…");
  });

  it("na dúvida, devolve o título gravado: um pedaço curto do texto depois da entrada", () => {
    const antes = "Confira a fundamentação normativa do documento ".length;
    // Sobram só ", " do texto depois da entrada: podiam ser o fim dela.
    const cortado = titulo(PEDIDO, "x".repeat(79 - antes - 2));
    assert.isTrue(cortado.endsWith(", …"));
    assert.strictEqual(entradaDoTitulo(cortado, PEDIDO), undefined);
    // A entrada cortada logo depois de uma vírgula dela ("relatorio,final.docx") não vira "relatorio" sem "…".
    const comVirgula = titulo(PEDIDO, `${"x".repeat(79 - antes - 10)}relatorio,final.docx`);
    assert.isTrue(comVirgula.endsWith("relatorio,…"));
    assert.strictEqual(entradaDoTitulo(comVirgula, PEDIDO), undefined);
  });

  it("o pedido editado pela pessoa, um pedido sem entrada ou com duas entradas na linha não casam", () => {
    assert.strictEqual(entradaDoTitulo("Veja se o parecer.md está bem fundamentado", PEDIDO), undefined);
    assert.strictEqual(
      entradaDoTitulo("Confira a fundamentação normativa do documento a.md, por favor", PEDIDO),
      undefined,
    );
    assert.strictEqual(entradaDoTitulo("Qualquer coisa", "Um pedido sem entrada."), undefined);
    assert.strictEqual(entradaDoTitulo("Compare a A com a B.", "Compare a {a} com a {b}."), undefined);
  });

  it("a entrada no fim da linha, sem texto depois", () => {
    assert.strictEqual(
      entradaDoTitulo("Resuma a norma Res. 1/2021", "Resuma a norma {norma}\nDepois explique."),
      "Res. 1/2021",
    );
  });
});
