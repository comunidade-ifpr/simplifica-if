/**
 * O PPC revisado para o painel de leitura (`documentoRevisado`): pendência local com 1 evidência ganha
 * âncora `p-<chave>`; pendência transversal (ou com 2+ evidências) ganha âncoras `p-<chave>~<i>` com
 * `indice`/`total` em `marcacoes`; pendência sobre a seção inteira (`evidencias: []` e `secaoAlvo`) abre
 * no título da seção com `texto: null`.
 */
import { assert, describe, it } from "@effect/vitest";
import type { PendenciaRevisao } from "@simplifica-if/contratos-app/modulos/revisao-ppc";
import { documentoRevisado } from "../../../src/modulos/revisao-ppc/documento-revisado.ts";

const markdown = [
  "# 4 ORGANIZAÇÃO CURRICULAR",
  "",
  "O curso se organiza em quatro semestres letivos presenciais.",
  "",
  "## 4.2 EMENTÁRIO",
  "",
  "Componente curricular: Produção vegetal",
  "",
  "Ementa: Manejo de culturas anuais e perenes.",
  "",
  // Outra seção com o mesmo título (o anexo): a âncora é a do ementário, pela linha.
  "## 4.2 EMENTÁRIO",
  "",
  "Anexo.",
].join("\n");

const pendencia = (extra: Partial<PendenciaRevisao>): PendenciaRevisao => ({
  ficha: "ementas-completas",
  tituloFicha: "Ementas completas e auditáveis",
  escopo: "local",
  tema: "Ementário e bibliografias",
  ordemTema: 6,
  estado: "a_conferir",
  titulo: "As ementas repetem o mesmo texto genérico",
  explicacao: null,
  faltas: [],
  naoVisto: [],
  oQueFazer: "Revise.",
  evidencias: [],
  secaoAlvo: null,
  fontes: [],
  tambemEm: [],
  origem: "ia",
  dependeDoCurso: false,
  ...extra,
});

describe("documento revisado", () => {
  it("gera âncoras e marcações para seção inteira, local simples e transversal multi-evidência", () => {
    const doc = documentoRevisado({
      arquivo: "/pasta/PPC.docx",
      markdown,
      pendencias: [
        { chave: "secao", pendencia: pendencia({ secaoAlvo: "4.2 EMENTÁRIO" }) },
        {
          chave: "trecho",
          pendencia: pendencia({
            evidencias: [{ secao: "4.2 EMENTÁRIO", trecho: "Manejo de culturas anuais" }],
          }),
        },
        {
          chave: "trans",
          pendencia: pendencia({
            ficha: "cruzamento-carga-horaria",
            tituloFicha: "Fechamento aritmético",
            escopo: "transversal",
            evidencias: [
              {
                secao: "4 ORGANIZAÇÃO CURRICULAR",
                trecho: "O curso se organiza em quatro semestres letivos",
                papel: "Na organização",
              },
              {
                secao: "4.2 EMENTÁRIO",
                trecho: "Manejo de culturas anuais e perenes",
                papel: "No ementário",
              },
            ],
          }),
        },
        { chave: "falta", pendencia: pendencia({}) },
      ],
    });

    const naSecao = doc.ancoras.find((a) => a.id === "p-secao");
    assert.deepInclude(naSecao, { tipo: "pendencia", linha_inicio: 5, linha_fim: 5 });
    assert.deepStrictEqual(
      doc.marcacoes.find((m) => m.id === "p-secao"),
      {
        id: "p-secao",
        chave: "secao",
        texto: null,
        escopo: "local",
        secao: "4.2 EMENTÁRIO",
        indice: 0,
        total: 1,
      },
    );

    assert.deepInclude(
      doc.ancoras.find((a) => a.id === "p-trecho"),
      { linha_inicio: 9, linha_fim: 9 },
    );
    assert.deepStrictEqual(
      doc.marcacoes.find((m) => m.id === "p-trecho"),
      {
        id: "p-trecho",
        chave: "trecho",
        texto: "Manejo de culturas anuais",
        escopo: "local",
        secao: "4.2 EMENTÁRIO",
        indice: 0,
        total: 1,
      },
    );

    const trans0 = doc.ancoras.find((a) => a.id === "p-trans~0");
    const trans1 = doc.ancoras.find((a) => a.id === "p-trans~1");
    assert.deepInclude(trans0, { linha_inicio: 3, linha_fim: 3 });
    assert.deepInclude(trans1, { linha_inicio: 9, linha_fim: 9 });
    assert.deepStrictEqual(
      doc.marcacoes.filter((m) => m.chave === "trans"),
      [
        {
          id: "p-trans~0",
          chave: "trans",
          texto: "O curso se organiza em quatro semestres letivos",
          escopo: "transversal",
          secao: "4 ORGANIZAÇÃO CURRICULAR",
          indice: 0,
          total: 2,
        },
        {
          id: "p-trans~1",
          chave: "trans",
          texto: "Manejo de culturas anuais e perenes",
          escopo: "transversal",
          secao: "4.2 EMENTÁRIO",
          indice: 1,
          total: 2,
        },
      ],
    );

    assert.isUndefined(doc.ancoras.find((a) => a.id === "p-falta"));
    assert.isUndefined(doc.marcacoes.find((m) => m.chave === "falta"));
  });

  it("preserva o índice original da evidência no id da âncora quando uma ponta anterior não é localizada", () => {
    const doc = documentoRevisado({
      arquivo: "/pasta/PPC.docx",
      markdown,
      pendencias: [
        {
          chave: "parcial",
          pendencia: pendencia({
            ficha: "cruzamento-carga-horaria",
            tituloFicha: "Fechamento aritmético",
            escopo: "transversal",
            evidencias: [
              { secao: "1.1 Dados gerais", trecho: "Trecho que sumiu na nova versão" },
              { secao: "4.2 EMENTÁRIO", trecho: "Manejo de culturas anuais e perenes" },
            ],
          }),
        },
      ],
    });

    assert.isUndefined(doc.ancoras.find((a) => a.id === "p-parcial~0"));
    assert.deepInclude(
      doc.ancoras.find((a) => a.id === "p-parcial~1"),
      { linha_inicio: 9, linha_fim: 9 },
    );
    assert.deepStrictEqual(doc.marcacoes, [
      {
        id: "p-parcial~1",
        chave: "parcial",
        texto: "Manejo de culturas anuais e perenes",
        escopo: "transversal",
        secao: "4.2 EMENTÁRIO",
        indice: 0,
        total: 1,
      },
    ]);
  });

  it("inclui a extração determinística de dados gerais, matriz e ementário no documento", () => {
    const ppc = [
      "## 1.1 Dados gerais",
      "",
      "Carga horária total do curso: 1.200 horas.",
      "",
      "## 5.6 Matriz curricular",
      "",
      "| Componente Curricular | CH |",
      "| --- | --- |",
      "| Produção vegetal | 80 |",
      "",
      "## 5.7 Ementário",
      "",
      "Componente curricular: Produção vegetal",
      "Ementa: Manejo de culturas anuais e perenes.",
      "Bibliografia básica:",
      "- SILVA, A. Culturas. Atlas, 2020.",
    ].join("\n");

    const doc = documentoRevisado({ arquivo: "/pasta/PPC.docx", markdown: ppc, pendencias: [] });
    assert.strictEqual(doc.extracao.quadro.secoes[0]?.titulo, "1.1 Dados gerais");
    assert.strictEqual(doc.extracao.quadro.fatos.find((f) => f.fato === "carga_horaria_total_h")?.valor, "1200");
    assert.strictEqual(doc.extracao.matriz.origem, "matriz_curricular");
    assert.deepStrictEqual(doc.extracao.matriz.componentes, ["Produção vegetal"]);
    assert.strictEqual(doc.extracao.ementario.componentes.length, 1);
    assert.strictEqual(doc.extracao.ementario.componentes[0]?.nome, "Produção vegetal");
    assert.strictEqual(doc.extracao.ementario.componentes[0]?.basicas.length, 1);
    assert.includeMembers(
      doc.extracao.secoes.classificadas.map((s) => s.tipo),
      ["identificacao", "matriz_curricular", "ementas"],
    );
    assert.strictEqual(doc.extracao.secoes.esperadas.find((s) => s.tipo === "ementas")?.encontrada, true);
    assert.strictEqual(doc.extracao.secoes.esperadas.find((s) => s.tipo === "referencias")?.encontrada, false);
    assert.deepStrictEqual(doc.extracao.normas, { normas: [], naoResolvidas: [] });
  });
});
