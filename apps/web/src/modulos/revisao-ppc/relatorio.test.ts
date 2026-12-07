import type { ListaPendencias, PendenciaViva } from "@simplifica-if/contratos-app/modulos/revisao-ppc";
import { describe, expect, it } from "vite-plus/test";
import { nomeArquivoRelatorio, relatorioRevisaoMarkdown, resolverRotuloModelo, textoJulgadaPor } from "./relatorio.ts";

function pendenciaBase(parcial: Partial<PendenciaViva> = {}): PendenciaViva {
  return {
    chave: "k-1",
    pendencia: {
      ficha: "representacao-grafica-matriz",
      tituloFicha: "Representação gráfica",
      escopo: "local",
      tema: "Organização curricular e matriz",
      ordemTema: 5,
      estado: "a_conferir",
      titulo: "Representação gráfica a conferir.",
      explicacao: "Não há fluxograma curricular na seção.",
      faltas: ["Fluxograma da matriz"],
      naoVisto: [],
      oQueFazer: "Inserir ou referenciar o diagrama curricular.",
      evidencias: [{ secao: "5.1 ESTRUTURA CURRICULAR", trecho: "Os quatro eixos temáticos organizam o curso." }],
      secaoAlvo: null,
      fontes: [{ rotulo: "Resolução CNE/CP nº 1/2021, art. 12", url: "https://exemplo.gov.br/res", link: "ifpr://n" }],
      tambemEm: [],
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
      curso: {
        cnct: { slug: "tecnico-em-agropecuaria", denominacao: "Técnico em Agropecuária" },
        forma: "integrado",
        origem: "documento",
      },
      criterios: [
        {
          ficha: "representacao-grafica-matriz",
          titulo: "Representação gráfica",
          escopo: "local",
          tema: "Organização curricular e matriz",
          ordemTema: 5,
          estado: "a_conferir",
          mensagem: "Conferir",
          origem: "ia",
        },
        {
          ficha: "denominacao-cnct",
          titulo: "Identificação",
          escopo: "local",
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

  it("gera o relatório completo com resumo, pendências agrupadas, cruzamentos separados e múltiplas evidências", () => {
    const transversal = pendenciaBase({
      chave: "k-trans",
      pendencia: {
        ...pendenciaBase().pendencia,
        ficha: "cruzamento-carga-horaria",
        tituloFicha: "Fechamento aritmético de carga horária",
        escopo: "transversal",
        tema: "Cruzamentos entre seções",
        ordemTema: 12,
        estado: "nao_atende",
        titulo: "Carga horária divergente entre identificação e matriz.",
        explicacao: "A identificação declara 1200h e a matriz soma 1600h.",
        faltas: [],
        oQueFazer: "Alinhar os valores nas duas seções.",
        evidencias: [
          { secao: "1.1 Dados gerais", trecho: "Carga horária total: 1200 horas.", papel: "Na identificação" },
          { secao: "5.4 Matriz curricular", trecho: "Total da matriz: 1600 horas.", papel: "Na matriz" },
        ],
        secaoAlvo: null,
      },
    });
    const md = relatorioRevisaoMarkdown(listaBase([pendenciaBase(), transversal]), {
      geradoEm: new Date("2026-12-05T18:00:00Z"),
    });
    expect(md).toContain("# Relatório de revisão do PPC — PPC Agropecuária.docx");
    expect(md).toContain("**Curso:** Técnico em Agropecuária, integrado");
    expect(md).toContain("### Organização curricular e matriz");
    expect(md).toContain("#### [ ] [Conferir] Representação gráfica a conferir.");
    expect(md).toContain("Julgada pelo Gemini (4 Neon · Medium)");
    expect(md).toContain("> Os quatro eixos temáticos organizam o curso.");
    expect(md).toContain("[Resolução CNE/CP nº 1/2021, art. 12](https://exemplo.gov.br/res)");
    expect(md).toContain("## Cruzamentos entre seções");
    expect(md).toContain("Local: 1.1 Dados gerais ↔ 5.4 Matriz curricular");
    expect(md).toContain("**Pontos comparados no PPC:**");
    expect(md).toContain("- **Na identificação · 1.1 Dados gerais**");
    expect(md).toContain("> Carga horária total: 1200 horas.");
    expect(md).toContain("- **Na matriz · 5.4 Matriz curricular**");
    expect(md).toContain("> Total da matriz: 1600 horas.");
  });
});
