import { assert, describe, it } from "@effect/vitest";
import type { ResumoTarefa } from "@simplifica-if/contratos-app";
import type { Catalogo } from "../tarefas/catalogo.ts";
import { entradaDoTitulo, nomeDaConversa, tituloGravado } from "./titulo.ts";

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

describe("nomeDaConversa", () => {
  const conferir: ResumoTarefa = {
    id: "conferir",
    titulo: "Conferir a fundamentação normativa",
    resumo: "Resumo.",
    area: "ensino",
    publico: [],
    situacao: "estavel",
    mantenedor: {
      id: "pessoa-de-teste",
      nome: "Pessoa de Teste",
      tipo: "pessoa",
      descricao: "Servidor de Teste",
      github: "pessoa-de-teste",
    },
    autoria: [],
    abre: { tipo: "conversa", pedido: `${PEDIDO}\nCom atenção ao estágio.`, entradas: [], etapas: [] },
  };
  const catalogo: Catalogo = {
    fase: "pronto",
    tarefas: [conferir],
    retiradas: [{ id: "antiga", titulo: "Uma tarefa antiga" }],
  };

  it("da conversa de um cartão, a entrada no título e a tarefa embaixo, também com a mensagem inteira", () => {
    const pedido = "Confira a fundamentação normativa do documento parecer.md, que está na pasta da tarefa.";
    const esperado = { titulo: "parecer.md", tarefa: "Conferir a fundamentação normativa" };
    assert.deepStrictEqual(nomeDaConversa({ titulo: pedido, tarefa: "conferir" }, catalogo), esperado);
    assert.deepStrictEqual(
      nomeDaConversa({ titulo: `${pedido}\nCom atenção ao estágio.`, tarefa: "conferir" }, catalogo),
      esperado,
    );
  });

  it("o pedido editado e a tarefa que saiu do catálogo ficam com o título gravado, e a tarefa embaixo", () => {
    assert.deepStrictEqual(nomeDaConversa({ titulo: "Veja o parecer.md", tarefa: "conferir" }, catalogo), {
      titulo: "Veja o parecer.md",
      tarefa: "Conferir a fundamentação normativa",
    });
    assert.deepStrictEqual(nomeDaConversa({ titulo: "Faça isto", tarefa: "antiga" }, catalogo), {
      titulo: "Faça isto",
      tarefa: "Uma tarefa antiga",
    });
  });

  it("a conversa livre, a sem mensagem e o catálogo carregando: só o título, como o servidor o grava", () => {
    const longa = `${"palavra ".repeat(20)}\nsegunda linha`;
    assert.deepStrictEqual(nomeDaConversa({ titulo: longa }, catalogo), { titulo: tituloGravado(longa) });
    assert.strictEqual(tituloGravado(longa).length, 80);
    assert.isTrue(tituloGravado(longa).endsWith("…"));
    assert.deepStrictEqual(nomeDaConversa({}, catalogo), {});
    assert.deepStrictEqual(nomeDaConversa({ titulo: "Oi", tarefa: "conferir" }, { fase: "carregando" }), {
      titulo: "Oi",
    });
  });
});
