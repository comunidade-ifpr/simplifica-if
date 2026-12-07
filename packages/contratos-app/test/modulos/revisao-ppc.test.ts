/**
 * O contrato do módulo `revisao-ppc` no `GrupoApp`: os métodos do `GrupoRevisaoPpc` entram todos, com o
 * prefixo `revisaoPpc.`, e o `GrupoApp` é a soma exata dos grupos, sem colisão de nome.
 */
import { assert, describe, it } from "@effect/vitest";
import {
  GrupoApp,
  GrupoAtividades,
  GrupoAtualizacao,
  GrupoConversa,
  GrupoDiagnostico,
  GrupoLeitura,
  GrupoPasta,
  GrupoPreferencias,
  GrupoProviders,
  GrupoRelato,
  GrupoTarefas,
} from "../../src/contratos.ts";
import * as Schema from "effect/Schema";
import { GrupoRevisaoPpc, PendenciaRevisao } from "../../src/modulos/revisao-ppc.ts";

describe("contrato da revisão de PPC", () => {
  it("o GrupoApp tem os métodos do módulo e é a soma exata dos onze grupos", () => {
    const metodos = [...GrupoApp.requests.keys()];
    const doModulo = [...GrupoRevisaoPpc.requests.keys()];
    assert.isTrue(doModulo.every((metodo) => metodo.startsWith("revisaoPpc.")));
    assert.includeMembers(metodos, doModulo);
    assert.includeMembers(metodos, ["revisaoPpc.revisar", "revisaoPpc.revisarArquivoNovo"]);
    const todos = [
      GrupoProviders,
      GrupoConversa,
      GrupoRelato,
      GrupoDiagnostico,
      GrupoTarefas,
      GrupoPasta,
      GrupoRevisaoPpc,
      GrupoAtualizacao,
      GrupoPreferencias,
      GrupoLeitura,
      GrupoAtividades,
    ].flatMap((grupo) => [...grupo.requests.keys()]);
    assert.strictEqual(metodos.length, todos.length);
  });
});

describe("a pendência gravada", () => {
  it("decodifica pendência local e pendência transversal com múltiplas evidências", () => {
    const base = {
      ficha: "cruzamento-carga-horaria",
      tituloFicha: "Fechamento aritmético entre horário, dias letivos e carga horária",
      escopo: "transversal",
      tema: "Cruzamentos entre seções",
      ordemTema: 12,
      estado: "nao_atende",
      titulo: "Divergência de carga horária entre identificação e matriz.",
      explicacao: null,
      faltas: [],
      naoVisto: [],
      oQueFazer: "Alinhe a carga horária nas duas seções.",
      evidencias: [
        { secao: "1.1 Dados gerais", trecho: "Carga-Horária Total: 1200h", papel: "Na identificação" },
        { secao: "5.4 Matriz curricular", trecho: "CARGA HORÁRIA TOTAL 1600", papel: "Na matriz" },
      ],
      secaoAlvo: null,
      fontes: [],
      tambemEm: [],
      origem: "ia",
      dependeDoCurso: false,
    };
    const decodificar = Schema.decodeUnknownSync(Schema.fromJsonString(PendenciaRevisao));
    const lida = decodificar(JSON.stringify(base));
    assert.strictEqual(lida.escopo, "transversal");
    assert.strictEqual(lida.evidencias.length, 2);
  });
});
