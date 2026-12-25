import { describe, expect, test } from "vite-plus/test";
import { analisarDispositivos } from "./dispositivos.ts";
import { ehIdDispositivo, ehIdExterno, ehIdNorma, idEsperadoDaNorma } from "./ids.ts";
import { raizRepositorio } from "../caminhos.ts";
import { carregarRegistro } from "./registro.ts";
import { extrairCitacoes, resolverCitacao } from "./resolver.ts";
import { normalizarCitacao } from "./texto-citacao.ts";

const raiz = raizRepositorio();
const registroCheckout = carregarRegistro(raiz);

describe("IDs canônicos", () => {
  test("formato de norma, externo e dispositivo", () => {
    for (const id of ["br/cne-cp/res/2026/2", "ifpr/consup/res/2024/190", "br/lei/1996/9394"]) {
      expect(ehIdNorma(id)).toBe(true);
    }
    for (const id of [
      "br/cne-cp/res/26/2",
      "br/lei/1996/09394",
      "BR/lei/1996/9394",
      "br/cne-cp/lei/2026/2",
      "br/lei/1996/9394~compilacao",
    ]) {
      expect(ehIdNorma(id)).toBe(false);
    }
    expect(ehIdExterno("externo:cft/res/2019/89")).toBe(true);
    expect(ehIdExterno("externo:abnt/nbr/6023")).toBe(true);
    expect(ehIdExterno("cft/res/2019/89")).toBe(false);
    for (const d of ["#art28-xvi", "#art28-par1-iv", "#art71-parunico", "#art36A", "#art5-al-a", "#anexo1-item3"]) {
      expect(ehIdDispositivo(d)).toBe(true);
    }
  });

  test("ID derivado do front matter", () => {
    const base = { jurisdicao: "BR", numero: "2", ano: 2026 };
    expect(idEsperadoDaNorma({ ...base, tipo_documento: "Resolução", orgao: "CNE/CP" })).toBe("br/cne-cp/res/2026/2");
    expect(
      idEsperadoDaNorma({
        tipo_documento: "Nota Técnica",
        orgao: "PROENS/IFPR",
        jurisdicao: "IFPR",
        numero: "1",
        ano: 2025,
      }),
    ).toBe("ifpr/proens/nt/2025/1");
    expect(
      idEsperadoDaNorma({
        tipo_documento: "Compilação",
        orgao: "Presidência da República",
        jurisdicao: "BR",
        numero: "9394",
        ano: 1996,
      }),
    ).toBeNull();
    expect(idEsperadoDaNorma({ ...base, tipo_documento: "Lei", orgao: "Congresso" })).toBeNull();
  });
});

describe("registro do checkout", () => {
  // A norma citada passa de stub a texto na base quando a curadoria a inclui: as duas situações valem.
  test("conhece as normas citadas pelos PPCs, com texto ou como stub", () => {
    for (const id of ["br/cne-ceb/res/1999/4", "br/cne-ceb/res/2012/2", "br/decreto/2004/5154", "br/lei/1968/5524"]) {
      expect(["base", "stub"], id).toContain(registroCheckout.situacao(id));
    }
    expect(registroCheckout.situacao("externo:cft/res/2019/89")).toBe("externo");
  });
});

describe("resolverCitacao", () => {
  test.each([
    ["Resolução CNE/CP nº 01/2021", "br/cne-cp/res/2021/1", "estrutural"],
    ["Resolução nº 1, de 5 de janeiro de 2021", "br/cne-cp/res/2021/1", "data-registro"],
    ["Res. CNE/CP 1/2021", "br/cne-cp/res/2021/1", "estrutural"],
    ["Resolução CNE/CP n° 1, de 5 de janeiro de 2021", "br/cne-cp/res/2021/1", "estrutural"],
    ["Resolução CNE/CP nº 01 de 05 dejaneiro de 2021", "br/cne-cp/res/2021/1", "estrutural"],
    ["Resolução CNE/CP nº 1. de 05 de janeiro de 2021", "br/cne-cp/res/2021/1", "estrutural"],
    ["Resolução CNE/CP nº 1, de 5 de janeiro<br>de 2021", "br/cne-cp/res/2021/1", "estrutural"],
    ["Resolução nº 1, de 5 de janeiro de 2021 (CNE/CP)", "br/cne-cp/res/2021/1", "estrutural"],
    ["CNE/CP nº 1/2021", "br/cne-cp/res/2021/1", "tipo-implicito"],
    ["n° 1, de 5 de janeiro de 2021 (CNE/CP)", "br/cne-cp/res/2021/1", "tipo-implicito"],
    [
      "Resolução CNE/CEB nº 1/2021, que define as Diretrizes Curriculares Nacionais Gerais para a Educação Profissional e Tecnológica",
      "br/cne-cp/res/2021/1",
      "dcnept-2021-orgao-trocado",
    ],
    ["Parecer CNE/CP nº 01/2021 que Define as Diretrizes", "br/cne-cp/res/2021/1", "dcnept-2021-tipo-trocado"],
    ["Resolução CNE/CEB nº 01/2021 (EJA)", "br/cne-ceb/res/2021/1", "estrutural"],
    ["Resolução CNE/CP nº 05 de 2021", "br/cne-cp/res/2021/5", "estrutural"],
    [
      "https://www.in.gov.br/en/web/dou/-/resolucao-cne/cp-n-1-de-5-de-janeiro-de-2021-297767578",
      "br/cne-cp/res/2021/1",
      "url-dou",
    ],
    ["http://www.planalto.gov.br/ccivil_03/leis/l9394.htm", "br/lei/1996/9394", "url-planalto"],
    ["https://www.planalto.gov.br/ccivil_03/_ato2007-2010/2008/lei/l11788.htm", "br/lei/2008/11788", "url-planalto"],
    ["Lei nº 9.394/96", "br/lei/1996/9394", "estrutural"],
    ["Lei nº 11.788", "br/lei/2008/11788", "sem-ano-registro"],
    ["LDB", "br/lei/1996/9394", "alias"],
    ["Resolução CNE nº 6/2012", "br/cne-ceb/res/2012/6", "orgao-incompleto-registro"],
    ["Resolução nº 54/2011 - CONSUP/IFPR", "ifpr/consup/res/2011/54", "estrutural"],
    ["Resolução nº 50/2017 (IFPR, 2017)", "ifpr/consup/res/2017/50", "orgao-implicito-ifpr"],
    ["Resolução CFT nº 89/2019", "externo:cft/res/2019/89", "estrutural"],
    ["ABNT NBR 6023", "externo:abnt/nbr/6023", "alias"],
    ["CNCT", "cnct:catalogo", "alias"],
  ])("%p → %p (%p)", (texto, id, regra) => {
    const r = resolverCitacao(texto, registroCheckout);
    expect([r.id, r.regra]).toEqual([id, regra]);
  });

  test("a regra de órgão trocado tem confiança reduzida e nunca é silenciosa", () => {
    const r = resolverCitacao(
      "Resolução CNE/CEB nº 1/2021, que define as DCN Gerais para a Educação Profissional",
      registroCheckout,
    );
    expect(r.confianca).toBeLessThan(0.8);
  });

  test.each(["Lei Estadual nº 18.419/2015", "texto sem citação", "Resolução nº 7/2099"])("não resolve %p", (texto) => {
    expect(resolverCitacao(texto, registroCheckout).id).toBeNull();
  });

  test("dispositivos", () => {
    expect(resolverCitacao("Resolução CNE/CP nº 2/2026, art. 28, inciso XVI", registroCheckout).dispositivoId).toBe(
      "#art28-xvi",
    );
    expect(resolverCitacao("Lei 9.394/96, art. 36-A", registroCheckout).dispositivoId).toBe("#art36A");
    expect(
      resolverCitacao("alínea a do inciso II do art. 5º da Lei nº 11.788/2008", registroCheckout).dispositivoId,
    ).toBe("#art5-ii-al-a");
    expect(
      resolverCitacao("Resolução CNE/CP nº 2/2026, art. 24, parágrafo único", registroCheckout).dispositivoId,
    ).toBe("#art24-parunico");
    expect(
      resolverCitacao("Resolução CNE/CP nº 2/2026, arts. 28, II e § 2º, 38, § 8º, e 48 a 50", registroCheckout)
        .dispositivos,
    ).toEqual(["#art28-ii", "#art28-par2", "#art38-par8", "#art48", "#art49", "#art50"]);
    expect(
      resolverCitacao("Resolução CNE/CP nº 2/2026, arts. 29, §§ 2º e 3º, e 30", registroCheckout).dispositivos,
    ).toEqual(["#art29-par2", "#art29-par3", "#art30"]);
  });
});

describe("analisarDispositivos", () => {
  test.each([
    ["art. 28, i, ii e xvi", ["#art28-i", "#art28-ii", "#art28-xvi"]],
    ["inciso iii do art. 28", ["#art28-iii"]],
    ["$ 1o do art. 17", ["#art17-par1"]],
    ["art. 22, ii a v", ["#art22-ii", "#art22-iii", "#art22-iv", "#art22-v"]],
    ['art. 24, inciso v, alinea "e"', ["#art24-v-al-e"]],
  ])("%p", (texto, esperado) => {
    expect(analisarDispositivos(normalizarCitacao(texto))).toEqual(esperado);
  });
});

describe("extrairCitacoes", () => {
  test("enumerações, órgão antes do tipo, ato local e posições no original", () => {
    const texto =
      "Leis nos 10.639/2003 e 11.645/2008.\nBRASIL. Conselho Nacional de Educação. Câmara de Educação Básica. Parecer nº 12, aprovado em 4 de dezembro de 2013.\nPortaria nº 568, de 17 de dezembro de 2021 (IFPR/CAMPUS PALMAS).";
    const citacoes = extrairCitacoes(texto, registroCheckout);
    expect(citacoes.map((c) => [c.linha, c.id, c.regra])).toEqual([
      [1, "br/lei/2003/10639", "estrutural"],
      [1, "br/lei/2008/11645", "enumeracao"],
      [2, "br/cne-ceb/parecer/2013/12", "estrutural"],
      [3, null, "ato-local"],
    ]);
    for (const c of citacoes) expect(texto.slice(c.inicio, c.fim)).toBe(c.trecho);
  });

  test("completa pelo documento sem trocar de ato quando a data diverge", () => {
    const texto =
      "Resolução CONSUP/IFPR nº 54/2011.\nResolução nº 54, de 21 de dezembro de 2011.\nResolução nº 1, de 19 de agosto de 2021; Instrução Normativa Reitoria/IFPR nº 1, de 26 de julho de 2021; Instrução Normativa nº 1, de 19 de agosto de 2021.";
    const ids = extrairCitacoes(texto, registroCheckout).map((c) => [c.id, c.regra]);
    expect(ids[1]).toEqual(["ifpr/consup/res/2011/54", "data-registro"]);
    // A IN de 19/08/2021 é outro ato (Reitoria/PROENS), e não a da Reitoria de 26/07/2021.
    expect(ids.at(-1)).toEqual(["ifpr/proens/in/2021/1", "data-registro"]);
  });

  test("data de acesso não é número de ato", () => {
    const texto =
      "Resolução nº 50, de 14 de julho de 2017. Disponível em: http://x.br/resolucao_pdi.pdf. Acesso em: 5 maio 2018.";
    expect(extrairCitacoes(texto, registroCheckout).map((c) => c.trecho)).toEqual([
      "Resolução nº 50, de 14 de julho de 2017",
    ]);
  });
});

describe("revisão do motor normativo", () => {
  const IN_EXTENSAO = "ifpr/reitoria/in/2021/1"; // 26/07/2021, curricularização da extensão
  const IN_BIBLIOTECAS = "ifpr/proens/in/2021/1"; // 19/08/2021, Reitoria/PROENS, bibliotecas

  test.each([
    ["Instrução Normativa Reitoria/IFPR nº 1, de 26 de julho de 2021", IN_EXTENSAO],
    ["Instrução Normativa REITORIA/PROENS/IFPR nº 1, de 19 de agosto de 2021", IN_BIBLIOTECAS],
    ["Instrução Normativa IFPR n. 1, de 26 de julho de 2021", IN_EXTENSAO],
    ["INSTITUTO FEDERAL DO PARANÁ. Instrução normativa nº 1, de 19 de agosto de 2021", IN_BIBLIOTECAS],
    ["Instrução Normativa nº 01, de 19 de agosto de 2021 (Reitoria/PROENS/IFPR)", IN_BIBLIOTECAS],
    ["Instrução Normativa nº 1, de 19 de agosto de 2021", IN_BIBLIOTECAS],
  ])("as duas IN IFPR nº 1/2021 têm IDs distintos: %p", (texto, id) => {
    expect(resolverCitacao(texto, registroCheckout).id).toBe(id);
  });

  test("órgão implícito do IFPR não troca de ato quando a data diverge da do ato registrado", () => {
    // Implícito: IN do IFPR é da Reitoria, mas 3/3/2021 não é a data de nenhuma IN nº 1/2021.
    expect(resolverCitacao("Instrução Normativa IFPR nº 1, de 3 de março de 2021", registroCheckout).id).toBeNull();
  });

  test("IN sem órgão com data de 19/08/2021 não é completada com a IN da Reitoria citada sem data", () => {
    const texto =
      "Instrução Normativa Reitoria/IFPR nº 1/2021.\n\nOs livros seguem a Instrução Normativa nº 01, de 19 de agosto de 2021, que estabelece normas para as bibliotecas.";
    expect(extrairCitacoes(texto, registroCheckout).map((c) => c.id)).toEqual([IN_EXTENSAO, IN_BIBLIOTECAS]);
  });

  describe("homônimos (as duas IN do IFPR nº 1/2021): o assunto citado junto decide", () => {
    const resolvidas = (texto: string) => extrairCitacoes(texto, registroCheckout).map((c) => [c.id, c.regra]);

    test.each([
      // irati/tecnico-em-informatica/2025, L2054-2056: o assunto vem depois da IN.
      [
        "1. Portaria nº 25/2021: Política de Formação e Desenvolvimento de Coleções das Bibliotecas do Instituto Federal de Educação, Ciência e Tecnologia do Paraná (IFPR).\n\n2. IN nº 1/2021: Estabelece normas para execução da Política de Formação e Desenvolvimento de Coleções das bibliotecas do Instituto Federal de Educação, Ciência e Tecnologia do Paraná (IFPR).",
      ],
      // curitiba/tecnico-em-soldagem-subsequente/2025, L1517: "acervos", plural da keyword "acervo".
      [
        "INSTITUTO FEDERAL DO PARANÁ (IFPR). Instrução Normativa nº 1/2021. Estabelece diretrizes para formação de acervos. Curitiba: IFPR, 2021.",
      ],
      // capanema/tecnologia-em-sistemas-para-internet/2025, L3144.
      [
        "As referências (básicas e complementares) dos componentes curriculares dos Cursos estão de acordo com a IN nº 01/2021, que estabelece normas para execução da política de formação e desenvolvimento de coleções das bibliotecas do Instituto Federal de Educação, Ciência e Tecnologia do Paraná (IFPR)",
      ],
    ])("bibliotecas, sem data: %s", (texto) => {
      expect(resolvidas(texto).at(-1)).toEqual([IN_BIBLIOTECAS, "assunto-homonimo"]);
    });

    test("assunto antes da IN, sem passar da citação anterior", () => {
      // assis-chateaubriand/tecnico-em-mecatronica-integrado-ao-ensino-medio/2025, L1655.
      const texto =
        "Operando em conformidade com o Regulamento Geral das Bibliotecas do IFPR, a Política de Formação e Desenvolvimento de Coleções (Instrução Normativa nº 1/2021), a normatização de inventário de acervos (Instrução Normativa Conjunta PROAD/PROENS/PROPLAN nº 01/2022)";
      expect(resolvidas(texto)[0]).toEqual([IN_BIBLIOTECAS, "assunto-homonimo"]);
    });

    test.each([
      // capanema/tecnologia-em-sistemas-para-internet/2025, L862.
      "o IFPR estruturou sua política institucional para a Extensão por meio da Resolução CONSUP/IFPR nº 11/2018 e da Instrução Normativa nº 01/2021, que orientam princípios, diretrizes, procedimentos e formas de integralização da Extensão em seus cursos superiores.",
      // irati/licenciatura-em-quimica/2025, L203.
      "a Instrução Normativa IFPR n. 1/2021 que institui a regulamentação para a implementação da Curricularização da Extensão no âmbito do IFPR.",
    ])("extensão, sem data: %s", (texto) => {
      const r = extrairCitacoes(texto, registroCheckout).at(-1)!;
      expect([r.id, r.regra, r.confianca]).toEqual([IN_EXTENSAO, "assunto-homonimo", 0.8]);
    });

    test("sem assunto e sem o documento, não decide entre os homônimos", () => {
      const r = resolverCitacao("Instrução Normativa IFPR nº 1/2021", registroCheckout);
      expect([r.id, r.regra, r.confianca]).toEqual([null, "homonimo-ambiguo", 0]);
      // irati/bacharelado-em-agronomia/2023, L2041.
      expect(
        resolvidas("Atendem ao disposto na Resolução CES/CNE Nº 02/2007 e Instrução normativa n. 1/2021.").at(-1),
      ).toEqual([null, "orgao-ausente"]);
    });

    test("assunto antes da IN, com outra citação logo depois: extensionista", () => {
      // curitiba/licenciatura-em-educacao-do-campo/2023, L860.
      const texto =
        "Do ponto de vista legal, as práticas extensionistas dos educandos deverão considerar a Instrução Normativa IFPR nº01/2021 (IFPR,2021), a Resolução IFPR nº11/2018 (IFPR, 2018), o Documento Síntese do Fórum Nacional de Educação Superior (Brasil, 2009)";
      expect(resolvidas(texto)[0]).toEqual([IN_EXTENSAO, "assunto-homonimo"]);
    });

    test("documento que cita as duas: o assunto decide; sem ele, não completa", () => {
      // capanema/tecnologia-em-sistemas-para-internet/2025, L262, L264, L870 e L3144.
      const texto = [
        "a) Instrução Normativa nº 01, de 26 de julho de 2021 (Reitoria/IFPR) - Institui a regulamentação para a implementação da Curricularização da Extensão no âmbito do IFPR;",
        "b) Instrução Normativa nº 01, de 19 de agosto de 2021 (Reitoria/PROENS/IFPR) - Estabelece normas para execução da Política de Formação e Desenvolvimento de Coleções das bibliotecas do Instituto Federal de Educação, Ciência e Tecnologia do Paraná (IFPR);",
        "Os princípios que orientam a Extensão no IFPR, conforme Resolução CONSUP/IFPR nº 11/2018 e Instrução Normativa nº 01/2021, são:",
        "As referências (básicas e complementares) dos componentes curriculares dos Cursos estão de acordo com a IN nº 01/2021, que estabelece normas para execução da política de formação e desenvolvimento de coleções das bibliotecas",
      ].join("\n\n");
      expect(resolvidas(texto).filter(([id]) => id !== "ifpr/consup/res/2018/11")).toEqual([
        [IN_EXTENSAO, "estrutural"],
        [IN_BIBLIOTECAS, "estrutural"],
        [null, "orgao-ausente"],
        [IN_BIBLIOTECAS, "assunto-homonimo"],
      ]);
    });

    test("documento que identifica só uma por inteiro continua completando", () => {
      // foz-do-iguacu/engenharia-de-aquicultura/2022, L254 e L3520.
      const texto =
        "de 10% da carga horária, destinada a componentes de Curricularização da Extensão (Resolução CNE/CES n. 7/2018 e IN 01/2021 do IFPR). O Curso superior de Engenharia de Aquicultura\n\nIFPR. Instrução Normativa Reitoria/IFPR nº 1, de 26 de julho de 2021. Institui a regulamentação da Curricularização da Extensão no âmbito do IFPR. Curitiba, 2021.";
      expect(resolvidas(texto).filter(([id]) => id !== "br/cne-ces/res/2018/7")).toEqual([
        [IN_EXTENSAO, "orgao-no-documento"],
        [IN_EXTENSAO, "estrutural"],
      ]);
    });

    test("o assunto não identifica o ato por inteiro para completar outra citação", () => {
      const texto =
        "Os livros seguem a IN nº 1/2021, que estabelece normas para as bibliotecas.\n\nConforme a Instrução Normativa IFPR nº 1/2021 (IFPR, 2021).";
      expect(resolvidas(texto)).toEqual([
        [IN_BIBLIOTECAS, "assunto-homonimo"],
        [null, "homonimo-ambiguo"],
      ]);
    });

    test("homônimo de outra esfera continua completado pelo documento (Res. CONSUP/IFPR nº 2/2015)", () => {
      // cascavel/tecnologia-em-analise-e-desenvolvimento-de-sistemas/2022, L1774 e L2068; o registro
      // tem também a Res. CNE/CP nº 2/2015.
      const texto =
        "definidas no Estatuto do IFPR (Conselho Superior Do Instituto Federal Do Paraná retificado pela Resolução nº 02/2015) e seu funcionamento definido pelo seu regimento interno.\n\nconsolidada pela Resolução nº 13/2011, com o anexo I retificado pela Resolução 39/2012 , pela Resolução 02/2014 e pela Resolução nº 02/2015. Disponível em: http://reitoria.ifpr.edu.br/resolucao-012009-2/";
      const doisDeQuinze = resolvidas(texto).filter(
        ([id, regra]) => id === "ifpr/consup/res/2015/2" || regra === "orgao-ausente",
      );
      expect(doisDeQuinze).toEqual([
        ["ifpr/consup/res/2015/2", "orgao-contexto-ifpr"],
        ["ifpr/consup/res/2015/2", "orgao-no-documento"],
      ]);
    });
  });

  test("órgão implícito sem homônimo tolera data com erro de digitação", () => {
    expect(resolverCitacao("Resolução IFPR nº 64, de 23 de julho de 2022", registroCheckout).id).toBe(
      "ifpr/consup/res/2022/64",
    );
  });

  test.each([
    ["Resolução nº 3, de 8 de abril de 2025", "br/cne-ceb/res/2025/3"],
    ["Portaria nº 902, de 9 de setembro de 2024", "br/mec/portaria/2024/902"],
    ["https://www.in.gov.br/web/dou/-/portaria-n-902-de-9-de-setembro-de-2024-582112940", "br/mec/portaria/2024/902"],
    ["Resolução CNE nº 3, de 8 de abril de 2025", "br/cne-ceb/res/2025/3"],
  ])("a data citada é a do ato (assinada_em): %p", (texto, id) => {
    expect(resolverCitacao(texto, registroCheckout).id).toBe(id);
  });

  test("Lei nº 15.468, de 13 de julho de 2026, confere com o ato citado no documento", () => {
    const texto = "Lei nº 15.468/2026.\nLei nº 15.468, de 13 de julho de 2026.";
    expect(extrairCitacoes(texto, registroCheckout).map((c) => c.id)).toEqual([
      "br/lei/2026/15468",
      "br/lei/2026/15468",
    ]);
  });

  test.each([
    ["RESOLUÇÃO PROEPPI/IFPR N.94/2023", "ifpr/proeppi/res/2023/94"],
    ["Resolução Proeppi/IFPR n.121/2023", "ifpr/proeppi/res/2023/121"],
    ["Resolução PROEPI/IFPR nº 94/2023", "ifpr/proeppi/res/2023/94"],
  ])("PROEPPI (e a grafia antiga PROEPI): %p", (texto, id) => {
    expect(resolverCitacao(texto, registroCheckout).id).toBe(id);
  });

  test("ano-no-documento só completa com órgão compatível", () => {
    const ids = (texto: string) => extrairCitacoes(texto, registroCheckout).map((c) => c.id);
    expect(ids("Resolução CONSUP/IFPR nº 2/2017. Ver também a Resolução CNE nº 2 sobre o tema.")).toEqual([
      "ifpr/consup/res/2017/2",
      null,
    ]);
    expect(ids("Resolução CNE/CP nº 2/2017. Ver também a Resolução CONSUP nº 2 sobre o tema.")).toEqual([
      "br/cne-cp/res/2017/2",
      null,
    ]);
    expect(ids("Resolução CNE/CP nº 2/2017. Ver também a Resolução nº 2 do IFPR sobre o tema.")).toEqual([
      "br/cne-cp/res/2017/2",
      null,
    ]);
    // Órgão compatível continua completando.
    expect(ids("Resolução CNE/CP nº 2/2017. Ver também a Resolução CNE nº 2 sobre o tema.")).toEqual([
      "br/cne-cp/res/2017/2",
      "br/cne-cp/res/2017/2",
    ]);
    expect(ids("Resolução CONSUP/IFPR nº 2/2017. Ver também a Resolução nº 2 do IFPR.")).toEqual([
      "ifpr/consup/res/2017/2",
      "ifpr/consup/res/2017/2",
    ]);
  });
});
