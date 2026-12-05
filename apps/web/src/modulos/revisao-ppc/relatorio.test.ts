import type { ListaPendencias, PendenciaViva } from "@simplifica-if/contratos-app/modulos/revisao-ppc";
import { describe, expect, it } from "vite-plus/test";
import { nomeArquivoRelatorio, relatorioRevisaoMarkdown, resolverRotuloModelo, textoJulgadaPor } from "./relatorio.ts";

function pendenciaBase(parcial: Partial<PendenciaViva> = {}): PendenciaViva {
  return {
    chave: "k-1",
    pendencia: {
      ficha: "CT-CURR-10",
      tituloFicha: "Representação gráfica",
      tema: "Matriz e estrutura curricular",
      ordemTema: 2,
      estado: "a_conferir",
      titulo: "Representação gráfica a conferir.",
      explicacao: "Não há fluxograma curricular na seção.",
      faltas: ["Fluxograma da matriz"],
      naoVisto: [],
      oQueFazer: "Inserir ou referenciar o diagrama curricular.",
      trecho: "Os quatro eixos temáticos organizam o curso.",
      secao: "5.1 ESTRUTURA CURRICULAR",
      fontes: [{ rotulo: "Resolução CNE/CP nº 1/2021, art. 12", url: "https://exemplo.gov.br/res", link: "ifpr://n" }],
      tambemEm: [],
      noDocumento: "no-trecho",
      origem: "ia",
      dependeDoCurso: false,
    },
    situacao: "aberta",
    resolvidaPor: null,
    historico: [],
    sugestao: null,
    aceitaIa: true,
    julgadaPor: "antigravity",
    julgadaModelo: "Gemini 4 Neon (Medium)",
    ...parcial,
  };
}

function listaBase(pendencias: PendenciaViva[]): ListaPendencias {
  return {
    id: "l-1",
    arquivoOriginal: "/docs/PPC Agropecuária.docx",
    sha256: "abc",
    revisao: "r-1",
    provider: "antigravity",
    resultado: {
      arquivoOriginal: "/docs/PPC Agropecuária.docx",
      arquivoComentado: "/docs/PPC Agropecuária (revisado).docx",
      curso: {
        cnct: { slug: "tecnico-em-agropecuaria", denominacao: "Técnico em Agropecuária" },
        forma: "integrado",
        origem: "documento",
      },
      criterios: [
        {
          ficha: "CT-CURR-10",
          titulo: "Representação gráfica",
          tema: "Matriz e estrutura curricular",
          ordemTema: 2,
          estado: "a_conferir",
          mensagem: "Conferir",
          origem: "ia",
        },
        {
          ficha: "CT-IDENT-01",
          titulo: "Identificação",
          tema: "Identificação e oferta",
          ordemTema: 1,
          estado: "atende",
          mensagem: "OK",
          origem: "codigo",
        },
      ],
      conferidos: 1,
      conferidosIa: 1,
      paraConferirIa: 1,
      foraDaRevisao: [],
      totalCriterios: 2,
      leituraIa: "completa",
      dataBase: "2026-12-05",
    },
    arquivoAcompanhado: null,
    conversas: [],
    pendencias,
    uso: { entrada: 100, saida: 50, cacheLeitura: 0, cacheEscrita: 0, custoUsd: 0 },
    criadaEm: "2026-12-05T10:00:00Z",
    atualizadaEm: "2026-12-05T10:05:00Z",
  };
}

describe("textoJulgadaPor e resolverRotuloModelo", () => {
  it("formata provider + modelo removendo prefixo repetido e normalizando parênteses", () => {
    expect(textoJulgadaPor("antigravity", "Gemini 4 Neon (Medium)")).toBe("Julgada pelo Gemini (4 Neon · Medium)");
    expect(textoJulgadaPor("claude", "claude-sonnet-5-5", [{ id: "claude-sonnet-5-5", nome: "Sonnet 5.5" }])).toBe(
      "Julgada pelo Claude (Sonnet 5.5)",
    );
  });

  it("cai para apenas o nome da IA quando não há modelo conhecido", () => {
    expect(textoJulgadaPor("codex", null)).toBe("Julgada pelo ChatGPT");
    expect(resolverRotuloModelo("codex", "   ")).toBeNull();
  });
});

describe("relatorioRevisaoMarkdown", () => {
  it("gera o nome do arquivo .md a partir do .docx", () => {
    expect(nomeArquivoRelatorio("/docs/PPC Agropecuária.docx")).toBe(
      "relatorio-revisao-PPC Agropecuária (Simplifica IF).md",
    );
  });

  it("gera o relatório completo com resumo, pendências agrupadas, origem com modelo e fontes", () => {
    const md = relatorioRevisaoMarkdown(listaBase([pendenciaBase()]), {
      geradoEm: new Date("2026-12-05T18:00:00Z"),
    });
    expect(md).toContain("# Relatório de revisão do PPC — PPC Agropecuária.docx");
    expect(md).toContain("**Curso:** Técnico em Agropecuária, integrado");
    expect(md).toContain("### Matriz e estrutura curricular");
    expect(md).toContain("#### [ ] [Conferir] Representação gráfica a conferir.");
    expect(md).toContain("Julgada pelo Gemini (4 Neon · Medium)");
    expect(md).toContain("> Os quatro eixos temáticos organizam o curso.");
    expect(md).toContain("[Resolução CNE/CP nº 1/2021, art. 12](https://exemplo.gov.br/res)");
  });
});
