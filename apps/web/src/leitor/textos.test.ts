import { describe, expect, it } from "@effect/vitest";
import {
  citacaoDoDispositivo,
  datasDoCabecalho,
  trechoLimitado,
  citacaoDoPpc,
  type DispositivoLido,
  type FichaNorma,
  nomeDaRelacao,
  referenciaDaNorma,
  selosDaNorma,
} from "./textos.ts";

const NORMA: FichaNorma["norma"] = {
  id: "br/cne-cp/res/2026/2",
  titulo: "Resolução CNE/CP nº 2/2026",
  situacao: "base",
  status_vigencia: "vigente",
  assinada_em: "2026-11-11",
  publicada_em: "aguardando publicação",
  ementa: "Define as Diretrizes Curriculares Nacionais para a Educação Profissional e Tecnológica.",
  link: "ifpr://norma/br/cne-cp/res/2026/2",
  orgao: "CNE/CP",
  tipo_documento: "Resolução",
  numero: "2",
  ano: 2026,
  fonte_url: "https://www.in.gov.br/dcnept-2026" as FichaNorma["norma"]["fonte_url"],
  fonte_referencia: null,
  pontos_chave: [],
  notas_da_fonte: [],
};

const DISPOSITIVO: DispositivoLido = {
  id: "br/cne-cp/res/2026/2#art28-xviii",
  rotulo: "XVIII",
  tipo: "inciso",
  caput: ["Art. 28. A estrutura do PPC deve conter, no mínimo:"],
  texto: "XVIII – o acompanhamento de egressos;",
  subordinados: [],
  revogado: false,
  vetado: false,
  fonte: { path: "x.md", linha_inicio: 10, linha_fim: 10 },
  link: "ifpr://norma/br/cne-cp/res/2026/2#art28-xviii",
  norma: "Resolução CNE/CP nº 2/2026",
  notas: [],
  pai: "br/cne-cp/res/2026/2#art28",
  estrutura: [],
};

const ficha = (mudar: { status: string; aguardando?: boolean }): FichaNorma => ({
  norma: NORMA,
  vigencia: {
    data: "2026-11-13",
    status: mudar.status,
    inicio: mudar.aguardando ? { data: null, aguardando: true } : { data: "2026-11-12", aguardando: false },
    eventos: [],
  },
  alteracoes_anotadas: [],
  relacoes: { entrada: [], saida: [] },
  sucessoras: [],
  transicoes: [],
});

describe("selosDaNorma", () => {
  it("estado sem relação registrada: vem do texto consolidado, e o selo diz onde ver os atos", () => {
    const [selo] = selosDaNorma(ficha({ status: "alterada" }));
    expect(selo).toMatchObject({ rotulo: "Em vigor, com alterações" });
    expect(selo!.detalhe).toContain("É o que o texto consolidado mostra; os atos estão em “Alterada por”.");
  });

  it("cada data com o seu nome: desde quando o estado vale e o dia em que foi calculado", () => {
    const revogada = ficha({ status: "revogada" });
    const comEvento: FichaNorma = {
      ...revogada,
      vigencia: {
        ...revogada.vigencia,
        eventos: [
          {
            tipo: "revoga",
            origem: "br/cne-cp/res/2026/2",
            operador: "#art74-ii",
            alvo_dispositivo: null,
            alcance: null,
            efeito_de: "2026-11-12",
            ocorreu: "sim",
          },
        ],
      },
    };
    expect(selosDaNorma(comEvento)[0]!.detalhe).toBe(
      "Revogada desde 12/11/2026. Norma revogada ainda pode valer em situações de transição: veja as regras de transição. Situação no dia da consulta, 13/11/2026.",
    );
    expect(selosDaNorma(ficha({ status: "vigente" }))[0]!.detalhe).toBe(
      "Em vigor desde 12/11/2026. Situação no dia da consulta, 13/11/2026.",
    );
  });

  it("vigente, revogada e aguardando publicação", () => {
    expect(selosDaNorma(ficha({ status: "vigente" })).map((s) => s.rotulo)).toEqual(["Em vigor"]);
    const revogada = selosDaNorma(ficha({ status: "revogada" }));
    expect(revogada.map((s) => [s.rotulo, s.variante])).toEqual([["Revogada", "error"]]);
    expect(revogada[0]!.detalhe).toContain("regras de transição");
    const aguardando = selosDaNorma(ficha({ status: "ainda-nao-vigente", aguardando: true }));
    expect(aguardando.map((s) => [s.rotulo, s.sinal])).toEqual([["Ainda não está em vigor", "ainda-nao-vigente"]]);
    expect(aguardando[0]!.detalhe).toBe(
      "Assinada e ainda não publicada: entra em vigor com a publicação. Situação no dia da consulta, 13/11/2026.",
    );
  });

  it("status não conferido (stub) vira só 'a confirmar'", () => {
    expect(selosDaNorma(ficha({ status: "a confirmar" })).map((s) => s.rotulo)).toEqual(["Vigência a confirmar"]);
  });

  it("ainda não vigente com data: quando entra em vigor", () => {
    expect(selosDaNorma(ficha({ status: "ainda-nao-vigente" }))[0]!.detalhe).toBe(
      "Entra em vigor em 12/11/2026. Situação no dia da consulta, 13/11/2026.",
    );
  });
});

describe("datas do ato no cabeçalho", () => {
  it("o ato pela assinatura; a publicação só quando registrada, como está", () => {
    expect(datasDoCabecalho({ ...NORMA, publicada_em: "a confirmar" })).toEqual([
      "Ato de 11/11/2026",
      "Publicação no DOU: a confirmar",
    ]);
    expect(datasDoCabecalho({ ...NORMA, publicada_em: "2026-11-12" })).toEqual([
      "Ato de 11/11/2026",
      "Publicação no DOU: 12/11/2026",
    ]);
    expect(
      datasDoCabecalho({ id: "ifpr/consup/res/2017/50", assinada_em: "2017-07-14", publicada_em: "2017-07-17" }),
    ).toEqual(["Ato de 14/07/2017", "Publicação oficial: 17/07/2017"]);
    // stub sem data de publicação com evidência: só o ato
    expect(datasDoCabecalho({ id: "br/cne-ceb/res/2012/6", assinada_em: "2012-09-20", publicada_em: null })).toEqual([
      "Ato de 20/09/2012",
    ]);
    // nenhuma data: nada
    expect(datasDoCabecalho({ id: "br/cne-ceb/res/2012/6", assinada_em: null, publicada_em: null })).toEqual([]);
  });
});

describe("citação", () => {
  it("[…] em cada salto do caput ao dispositivo", () => {
    const texto = citacaoDoDispositivo({
      dispositivo: {
        ...DISPOSITIVO,
        caput: ["Art. 5º Caput do artigo:", "§ 1º Texto do parágrafo:"],
        texto: "IV – o inciso citado.",
      },
      norma: NORMA,
      nomeCurto: "Res. CNE/CP 2/2026, art. 5º, § 1º, IV",
    });
    expect(texto.split("\n").slice(0, 3)).toEqual([
      "“Art. 5º Caput do artigo: […]",
      "§ 1º Texto do parágrafo: […]",
      "IV – o inciso citado.”",
    ]);
  });

  it("o trecho longo corta no espaço, sem partir palavra", () => {
    const longo = `${"palavra ".repeat(300)}`;
    const cortado = trechoLimitado(longo);
    expect(cortado.endsWith("palavra […]")).toBe(true);
    expect(cortado.length).toBeLessThanOrEqual(2_000 + " […]".length);
    expect(trechoLimitado("curto")).toBe("curto");
  });

  it("referência formal da norma", () => {
    expect(referenciaDaNorma(NORMA)).toBe(
      "BRASIL. Resolução CNE/CP nº 2/2026, de 11 de novembro de 2026. Define as Diretrizes Curriculares Nacionais para a Educação Profissional e Tecnológica. Disponível em: https://www.in.gov.br/dcnept-2026.",
    );
  });

  it('referência formal sem URL: a referência da fonte, sem "Disponível em"', () => {
    expect(referenciaDaNorma({ ...NORMA, fonte_url: null, fonte_referencia: "SEI/IFPR nº 3881287" })).toBe(
      "BRASIL. Resolução CNE/CP nº 2/2026, de 11 de novembro de 2026. Define as Diretrizes Curriculares Nacionais para a Educação Profissional e Tecnológica. SEI/IFPR nº 3881287.",
    );
    expect(referenciaDaNorma({ ...NORMA, fonte_url: null })).not.toContain("Disponível em");
  });

  it("dispositivo: caput herdado, [...] e subordinados, com o nome curto e a referência", () => {
    const dispositivo: DispositivoLido = {
      id: "br/cne-cp/res/2026/2#art28-xviii",
      rotulo: "XVIII",
      tipo: "inciso",
      caput: ["Art. 28. A estrutura do PPC deve conter, no mínimo:"],
      texto: "XVIII – o acompanhamento de egressos;",
      subordinados: [],
      revogado: false,
      vetado: false,
      fonte: { path: "x.md", linha_inicio: 10, linha_fim: 10 },
      link: "ifpr://norma/br/cne-cp/res/2026/2#art28-xviii",
      norma: "Resolução CNE/CP nº 2/2026",
      notas: [],
      pai: "br/cne-cp/res/2026/2#art28",
      estrutura: [],
    };
    const texto = citacaoDoDispositivo({ dispositivo, norma: NORMA, nomeCurto: "Res. CNE/CP 2/2026, art. 28, XVIII" });
    expect(texto.split("\n")).toEqual([
      "“Art. 28. A estrutura do PPC deve conter, no mínimo: […]",
      "XVIII – o acompanhamento de egressos;”",
      "(Res. CNE/CP 2/2026, art. 28, XVIII)",
      "",
      referenciaDaNorma(NORMA),
    ]);
  });

  it("seção de PPC", () => {
    expect(
      citacaoDoPpc({
        curso: "Técnico em Enfermagem",
        campus: "Curitiba",
        secao: { titulo: "1.1.10 Carga horária", texto: "1.600 horas" },
      }),
    ).toBe(
      "“1.600 horas”\n(PPC do curso Técnico em Enfermagem, Campus Curitiba, seção “1.1.10 Carga horária”)\n\nINSTITUTO FEDERAL DO PARANÁ. Campus Curitiba. Projeto Pedagógico do Curso Técnico em Enfermagem.",
    );
  });

  it("nomes das relações nos dois sentidos", () => {
    expect(nomeDaRelacao("revoga", "saida")).toBe("Revoga");
    expect(nomeDaRelacao("revoga", "entrada")).toBe("Revogada por");
    expect(nomeDaRelacao("altera", "entrada")).toBe("Alterada por");
  });
});
