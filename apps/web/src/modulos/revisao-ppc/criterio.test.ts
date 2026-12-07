import type { FichaCriterio, PendenciaRevisao } from "@simplifica-if/contratos-app/modulos/revisao-ppc";
import { describe, expect, test } from "vite-plus/test";
import { nomeCurtoLink } from "../../tarefas/textos.ts";
import { textoDaPendencia } from "./conversa.ts";
import {
  comoConfere,
  nomeCriticidade,
  nomeDaReferencia,
  nomeEscopoCriterio,
  nomeEstadoCriterio,
  nomeModoExecucao,
  textoDoCriterio,
} from "./criterio.ts";

const ficha: FichaCriterio = {
  id: "formacao-pedagogica-docente",
  titulo: "Formação pedagógica e desenvolvimento docente previstos",
  criticidade: "obrigatorio",
  pergunta: "O PPC mostra a formação pedagógica?",
  normas: [],
  atendido: "Política de formação pedagógica.",
  naoAtendido: "Nenhuma menção.",
  aConferir: "Remissão genérica demais.",
  modo: "ia",
  escopo: "local",
  subtipoTransversal: null,
  justificativa: null,
  secoes: ["Corpo docente", "Gestão do curso"],
  nestePpc: { estado: "a_conferir", mensagem: "", pendencia: null },
};

describe("a ficha do critério em linguagem de quem revisa", () => {
  test("como o critério é conferido, pelo modo e escopo", () => {
    expect(comoConfere({ modo: "hibrido", escopo: "local", secoes: [] })).toBe(
      "O app confere primeiro sozinho; se não conseguir concluir, a IA lê o trecho.",
    );
    expect(comoConfere(ficha)).toBe(
      "A IA lê as seções de Corpo docente e Gestão do curso; o app confere o trecho e as normas que ela cita.",
    );
    expect(comoConfere({ modo: "ia", escopo: "local", secoes: [] })).toMatch(/^A IA lê as seções do escopo/);
    expect(comoConfere({ modo: "ia", escopo: "transversal", secoes: ["Identificação", "Matriz curricular"] })).toBe(
      "A IA cruza as seções de Identificação e Matriz curricular; o app confere os trechos e as normas que ela cita.",
    );
    expect(comoConfere({ modo: "ia", escopo: "transversal", secoes: [] })).toMatch(
      /^A IA cruza duas ou mais seções do PPC/,
    );
    expect(nomeModoExecucao("hibrido")).toBe("Híbrido");
    expect(nomeModoExecucao("ia")).toBe("IA");
    expect(nomeEscopoCriterio({ escopo: "local", subtipoTransversal: null })).toBe("Local");
    expect(nomeEscopoCriterio({ escopo: "transversal", subtipoTransversal: "consistencia" })).toBe(
      "Cruzamento entre seções (consistência)",
    );
    expect(nomeEscopoCriterio({ escopo: "transversal", subtipoTransversal: "coerencia" })).toBe(
      "Cruzamento entre seções (coerência)",
    );
  });

  test("a criticidade e o estado por extenso", () => {
    expect(nomeCriticidade("bloqueante")).toBe("Bloqueia a submissão");
    expect(nomeCriticidade("XYZ")).toBe("XYZ");
    expect(nomeEstadoCriterio("atende")).toBe("em ordem");
    expect(nomeEstadoCriterio("nao_lido")).toBe("ainda não lido");
  });

  test("o texto do critério, e a pendência que o leva no lugar do título (local e transversal)", () => {
    const texto = textoDoCriterio(ficha);
    expect(texto.split("\n")).toEqual([
      "Critério da revisão: formacao-pedagogica-docente — Formação pedagógica e desenvolvimento docente previstos (Obrigatório)",
      "O que confere: O PPC mostra a formação pedagógica?",
      "Atendido: Política de formação pedagógica.",
      "A conferir: Remissão genérica demais.",
      "Não atendido: Nenhuma menção.",
    ]);
    const p = {
      titulo: "Sem formação pedagógica",
      explicacao: null,
      faltas: [],
      naoVisto: [],
      oQueFazer: "",
      escopo: "local",
      evidencias: [],
      secaoAlvo: null,
      tituloFicha: ficha.titulo,
    } as unknown as PendenciaRevisao;
    expect(textoDaPendencia(p)).toBe(`Sem formação pedagógica\nCritério da revisão: ${ficha.titulo}`);
    expect(textoDaPendencia(p, texto)).toBe(`Sem formação pedagógica\n\n${texto}`);

    const transversal = {
      ...p,
      escopo: "transversal",
      titulo: "Carga horária divergente",
      evidencias: [
        { secao: "1.1 Dados gerais", trecho: "1200 horas", papel: "Na identificação" },
        { secao: "5.4 Matriz", trecho: "1600 horas", papel: "Na matriz" },
      ],
    } as unknown as PendenciaRevisao;
    const textoTransversal = textoDaPendencia(transversal);
    expect(textoTransversal).toContain("Pontos comparados no PPC:");
    expect(textoTransversal).toContain("- Na identificação · 1.1 Dados gerais: “1200 horas”");
    expect(textoTransversal).toContain("- Na matriz · 5.4 Matriz: “1600 horas”");
  });

  test('o nome das referências: a norma pelo nome curto; o CNCT e a externa pelo título, não "Norma"', () => {
    const nome = (norma: string, tipo: "norma" | "cnct" | "externo", titulo: string | null) =>
      nomeDaReferencia({ norma, tipo, titulo }, nomeCurtoLink);
    expect(nome("br/cne-cp/res/2026/2", "norma", "Resolução CNE/CP nº 2/2026")).toBe("Res. CNE/CP 2/2026");
    expect(nome("cnct:catalogo", "cnct", "CNCT · Técnico em Agropecuária")).toBe("CNCT · Técnico em Agropecuária");
    expect(nome("externo:ifpr/pdi", "externo", "Plano de Desenvolvimento Institucional do IFPR")).toBe(
      "Plano de Desenvolvimento Institucional do IFPR",
    );
    expect(nome("externo:cft/res/2019/89", "externo", null)).toBe("cft/res/2019/89");
    expect(nome("xx/estranha", "norma", "Norma estranha")).toBe("Norma estranha");
  });
});
