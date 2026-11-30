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
  it("a gravada antes de `naoVisto` decodifica com a lista vazia, e a nova o guarda", () => {
    const antiga = {
      ficha: "CT-CURR-05",
      tituloFicha: "Ementas completas e auditáveis",
      tema: "Ementário e referências",
      ordemTema: 4,
      estado: "a_conferir",
      titulo: "Confira as ementas do 2º semestre.",
      explicacao: null,
      faltas: [],
      oQueFazer: "Confira.",
      trecho: null,
      secao: null,
      fontes: [],
      tambemEm: [],
      noDocumento: "no-inicio",
      origem: "ia",
      dependeDoCurso: false,
    };
    const decodificar = Schema.decodeUnknownSync(Schema.fromJsonString(PendenciaRevisao));
    assert.deepStrictEqual(decodificar(JSON.stringify(antiga)).naoVisto, []);
    const nova = { ...antiga, naoVisto: ["as ementas do 2º semestre"] };
    assert.deepStrictEqual(decodificar(JSON.stringify(nova)).naoVisto, ["as ementas do 2º semestre"]);
  });
});
