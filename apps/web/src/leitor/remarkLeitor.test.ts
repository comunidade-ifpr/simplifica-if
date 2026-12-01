/**
 * O começo do texto da norma que repete o cabeçalho da página (`remarkSemRepetir`), pelo mesmo caminho da
 * tela: `react-markdown` com os plugins do leitor, renderizado em HTML estático.
 */
import { describe, expect, it } from "@effect/vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { ancorasPorLinha, rehypeDispositivos } from "./rehypeDispositivos.ts";
import { type NoCabecalho, remarkMarcadores, remarkQuebras, remarkSemRepetir } from "./remarkLeitor.ts";

const CABECALHO: NoCabecalho = {
  titulo: "Resolução CNE/CP nº 2/2026",
  ementa: "Define as Diretrizes Curriculares Nacionais para a Educação Profissional e Tecnológica.",
};

const html = (
  markdown: string,
  noCabecalho: NoCabecalho = CABECALHO,
  ancoras: ReadonlyArray<{ id: string; linha_inicio: number }> = [],
) => {
  const porLinha = ancorasPorLinha(ancoras);
  return renderToStaticMarkup(
    createElement(ReactMarkdown, {
      remarkPlugins: [
        remarkGfm,
        remarkMarcadores,
        remarkQuebras,
        [remarkSemRepetir, { noCabecalho, ancoras: porLinha, deslocamento: 0 }],
      ],
      rehypePlugins: [[rehypeDispositivos, { ancoras: porLinha, destaque: null, deslocamento: 0 }]],
      skipHtml: true,
      children: markdown,
    }),
  );
};

describe("remarkSemRepetir", () => {
  it("tira o título e a ementa iguais aos do cabeçalho; o preâmbulo e os artigos ficam, com as âncoras", () => {
    const saida = html(
      [
        "",
        "",
        "# Resolução CNE/CP nº 2/2026",
        "",
        "> Define as Diretrizes Curriculares Nacionais para a Educação Profissional e Tecnológica.",
        "",
        "O PRESIDENTE DO CONSELHO NACIONAL DE EDUCAÇÃO resolve:",
        "",
        "#### Art. 1º",
      ].join("\n"),
      CABECALHO,
      [{ id: "art1", linha_inicio: 9 }],
    );
    expect(saida).not.toContain("<h1>");
    expect(saida).not.toContain("Define as Diretrizes");
    expect(saida).toContain("<p>O PRESIDENTE DO CONSELHO NACIONAL DE EDUCAÇÃO resolve:</p>");
    expect(saida).toContain('<h4 id="art1">Art. 1º</h4>');
  });

  it("a ementa em negrito, sem o ponto final e com outros espaços, também é a mesma", () => {
    const saida = html("**Dispõe sobre   tratamento excepcional\npara os alunos.**\n\nOS MINISTROS resolvem:", {
      titulo: "Decreto-Lei nº 1.044/1969",
      ementa: "Dispõe sobre tratamento excepcional para os alunos",
    });
    expect(saida).toBe("<p>OS MINISTROS resolvem:</p>");
  });

  it("a ementa oficial com outra grafia fica: acento, caixa e pontuação contam", () => {
    const cabecalho = { titulo: "Decreto-Lei nº 1.044/1969", ementa: "Dispõe sobre tratamento excepcional." };
    // a grafia de 1969, como no Decreto-Lei nº 1.044/1969 da base
    expect(html("**Dispõe sôbre tratamento excepcional.**", cabecalho)).toContain("sôbre");
    expect(html("> Dispõe sobre Tratamento excepcional.", cabecalho)).toContain("Tratamento");
    expect(html("> Dispõe sobre tratamento, excepcional.", cabecalho)).toContain("tratamento, excepcional");
  });

  it("a quebra de linha e os parágrafos da citação contam como espaço", () => {
    const cabecalho = { titulo: "Lei nº 1/2000", ementa: "Dispõe sobre isto. Altera aquilo." };
    expect(html("> Dispõe sobre isto.<br>Altera aquilo.", cabecalho)).toBe("");
    expect(html("> Dispõe sobre isto.\n>\n> Altera aquilo.", cabecalho)).toBe("");
    expect(html("> Dispõe sobre isto.\\\nAltera aquilo.", cabecalho)).toBe("");
  });

  it("título ou ementa vazios no cabeçalho não tiram nada", () => {
    expect(html("#\n\n> .", { titulo: "", ementa: " . " })).toBe("<h1></h1>\n<blockquote>\n<p>.</p>\n</blockquote>");
  });

  it("a ementa oficial que diz mais que a do cabeçalho fica, e o que não está no começo também", () => {
    const maior = html("> Institui as Diretrizes Curriculares Nacionais para o Ensino Médio – DCNEM.", {
      titulo: "Resolução CNE/CEB nº 2/2024",
      ementa: "Institui as Diretrizes Curriculares Nacionais para o Ensino Médio.",
    });
    expect(maior).toContain("DCNEM");
    // a ementa depois do preâmbulo não é o começo do texto
    const depois = html(["Preâmbulo.", "", `> ${CABECALHO.ementa}`].join("\n"));
    expect(depois).toContain("Define as Diretrizes");
    // um título que não é o da página fica
    expect(html("### RESOLUÇÃO Nº 01 DE 02 DE FEVEREIRO DE 2012")).toContain("<h3>");
  });

  it("nó com âncora em qualquer das suas linhas nunca sai", () => {
    const saida = html(`# ${CABECALHO.titulo}`, CABECALHO, [{ id: "sumario-1", linha_inicio: 1 }]);
    expect(saida).toContain('<h1 id="sumario-1">');
    // a âncora na segunda linha da ementa
    const ementa = html(
      `> Define as Diretrizes Curriculares Nacionais\n> para a Educação Profissional e Tecnológica.`,
      CABECALHO,
      [{ id: "ementa", linha_inicio: 2 }],
    );
    expect(ementa).toContain("Define as Diretrizes");
  });
});
