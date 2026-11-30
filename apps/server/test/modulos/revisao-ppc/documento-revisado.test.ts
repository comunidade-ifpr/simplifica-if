/**
 * O PPC revisado para o painel de leitura (`documentoRevisado`): a pendência com trecho ganha a âncora
 * nas linhas dele; a que julga a seção inteira, sem trecho, a âncora no título da seção, sem trecho para
 * destacar.
 */
import { assert, describe, it } from "@effect/vitest";
import type { PendenciaRevisao } from "@simplifica-if/contratos-app/modulos/revisao-ppc";
import { documentoRevisado } from "../../../src/modulos/revisao-ppc/documento-revisado.ts";

const markdown = [
  "# 4 ORGANIZAÇÃO CURRICULAR",
  "",
  "O curso se organiza em quatro semestres.",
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
  ficha: "CT-TRANS-03",
  tituloFicha: "Coerência interna entre ementas e bibliografias do currículo",
  tema: "Ementário e referências",
  ordemTema: 4,
  estado: "a_conferir",
  titulo: "As referências não dialogam com as ementas",
  explicacao: null,
  faltas: [],
  naoVisto: [],
  oQueFazer: "Revise.",
  trecho: null,
  secao: null,
  fontes: [],
  tambemEm: [],
  noDocumento: "no-inicio",
  origem: "ia",
  dependeDoCurso: false,
  ...extra,
});

describe("documento revisado", () => {
  it("a pendência sobre a seção inteira abre no título dela, sem trecho para destacar", () => {
    const doc = documentoRevisado({
      arquivo: "/pasta/PPC.docx",
      markdown,
      pendencias: [
        { chave: "secao", pendencia: pendencia({ secao: "4.2 EMENTÁRIO", noDocumento: "na-secao" }) },
        { chave: "trecho", pendencia: pendencia({ trecho: "Manejo de culturas anuais", secao: "4.2 EMENTÁRIO" }) },
        { chave: "falta", pendencia: pendencia({}) },
      ],
    });
    const naSecao = doc.ancoras.find((a) => a.id === "p-secao");
    assert.deepInclude(naSecao, { tipo: "pendencia", linha_inicio: 5, linha_fim: 5 });
    assert.isUndefined(doc.trechos.find((t) => t.id === "p-secao"));
    assert.deepInclude(
      doc.ancoras.find((a) => a.id === "p-trecho"),
      { linha_inicio: 9, linha_fim: 9 },
    );
    assert.isUndefined(doc.ancoras.find((a) => a.id === "p-falta"));
  });
});
