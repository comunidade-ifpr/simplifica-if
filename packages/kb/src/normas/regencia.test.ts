/**
 * Regência (`regencia.yaml`): o contrato e a validação (`validarRegencia`) e o
 * cálculo puro `normasQueRegemEm` sobre a base do checkout (as regras, as relações e as datas reais),
 * com a data e, quando preciso, a publicação da Res. CNE/CP nº 2/2026 injetadas. Nada aqui conta
 * cursos ou normas da base: a curadoria muda esses números.
 */
import { describe, expect, test } from "@effect/vitest";
import { raizRepositorio } from "../caminhos.ts";
import { carregarRegencia, type NormaRegencia, validarRegencia } from "./regencia.ts";
import { type CitacaoDoPpc, type CursoParaRegencia, normasQueRegemEm } from "./regencia-curso.ts";
import { carregarFonteVigencia, carregarTransicoes } from "./vigencia.ts";

const raiz = raizRepositorio();
const vigencia = carregarFonteVigencia(raiz);
const fonte = { ...vigencia, regencia: carregarRegencia(raiz) };
/** A base com a Res. CNE/CP nº 2/2026 publicada e vigente em 12/11/2026. */
const comDcn2026Publicada = {
  ...fonte,
  datas: new Map(vigencia.datas).set("br/cne-cp/res/2026/2", {
    assinada_em: "2026-11-11",
    publicada_em: "2026-11-12",
    vigente_de: "2026-11-12",
  }),
};

const DCN_2026 = "br/cne-cp/res/2026/2";
const DCN_2021 = "br/cne-cp/res/2021/1";
const DCN_TECNICO_2012 = "br/cne-ceb/res/2012/6";
const DCN_TECNICO_1999 = "br/cne-ceb/res/1999/4";
const DCN_TECNOLOGIA_2002 = "br/cne-cp/res/2002/3";
const ODP_2024 = "ifpr/consup/res/2024/190";
const ODP_2011 = "ifpr/consup/res/2011/54";
const EXTENSAO = "ifpr/reitoria/in/2021/1";
const DATA = "2026-12-15";

const curso = (cadastro: Partial<CursoParaRegencia>): CursoParaRegencia => ({
  id: "curso:teste/curso",
  nome: "Curso de teste",
  nivel: null,
  forma_oferta: null,
  modalidade: null,
  eja: false,
  ppc: "ppc:teste/curso/2025",
  ...cadastro,
});
const TECNICO = curso({ nivel: "médio", forma_oferta: "integrado", modalidade: "presencial" });
const TECNOLOGIA = curso({ nivel: "superior", forma_oferta: "graduação tecnológica", modalidade: "presencial" });
const FIC = curso({ nivel: "formação inicial e continuada", forma_oferta: "FIC" });
const ESPECIALIZACAO = curso({ nivel: "pós-graduação", forma_oferta: "especialização", modalidade: "presencial" });

const citacao = (norma: string, linha = 10, papel = "fundamento"): CitacaoDoPpc => ({ norma, linha, papel });

const regente = (resultado: ReturnType<typeof normasQueRegemEm>, norma: string) =>
  resultado.normas.find((n) => n.norma === norma);

describe("normasQueRegemEm: a cadeia de revogações", () => {
  test("técnico: a 1/2021 rege, e das duas que ela revogou só a 6/2012 é antecessora, com a 4/1999 antes dela", () => {
    const r = normasQueRegemEm(TECNICO, [], DATA, fonte);
    const dcn = regente(r, DCN_2021);
    expect(dcn).toMatchObject({ situacao: "vigente", alcance: { tipo: "rege" } });
    expect(dcn?.antecessoras.map((a) => a.norma)).toEqual([DCN_TECNICO_2012, DCN_TECNICO_1999]);
    expect(r.normas.some((n) => n.norma === DCN_TECNOLOGIA_2002)).toBe(false);
  });

  test("tecnologia: a mesma 1/2021, com a 3/2002 como antecessora", () => {
    const r = normasQueRegemEm(TECNOLOGIA, [], DATA, fonte);
    expect(regente(r, DCN_2021)?.antecessoras.map((a) => a.norma)).toEqual([DCN_TECNOLOGIA_2002]);
    expect(r.normas.some((n) => n.norma === DCN_TECNICO_2012)).toBe(false);
  });

  test("a 2/2026 aguardando publicação é futura, não regente, e substituirá só a antecessora do curso", () => {
    const r = normasQueRegemEm(TECNICO, [], DATA, fonte);
    expect(regente(r, DCN_2026)).toMatchObject({
      situacao: "futura",
      aguardando_publicacao: true,
      substituira: [DCN_2021],
      antecessoras: [],
    });
    expect(regente(r, DCN_2026)?.transicoes.every((t) => t.situacao === "a-iniciar")).toBe(true);
  });

  test("a 2/2026 publicada: antes da vigência é futura; depois, rege, e dos quatro atos que revoga só a 1/2021 é antecessora", () => {
    const antes = normasQueRegemEm(TECNICO, [], "2026-11-11", comDcn2026Publicada);
    expect(regente(antes, DCN_2026)).toMatchObject({ situacao: "futura", aguardando_publicacao: false });
    expect(regente(antes, DCN_2021)?.situacao).toBe("vigente");

    const depois = normasQueRegemEm(TECNICO, [], DATA, comDcn2026Publicada);
    expect(regente(depois, DCN_2021)).toBeUndefined();
    const dcn = regente(depois, DCN_2026);
    expect(dcn?.situacao).toBe("vigente");
    expect(dcn?.antecessoras.map((a) => [a.norma, a.via])).toEqual([
      [DCN_2021, []],
      [DCN_TECNICO_2012, [DCN_2021]],
      [DCN_TECNICO_1999, [DCN_TECNICO_2012, DCN_2021]],
    ]);
    // a transição aberta da antecessora vem da regra da sucessora direta para o curso
    expect(dcn?.antecessoras[0]?.transicoes_abertas.map((t) => t.id)).toContain("dcnept-2026-art71");
    expect(dcn?.antecessoras[1]?.transicoes_abertas.map((t) => t.id)).toEqual(["dcnept-2021-art62"]);
  });
});

describe("normasQueRegemEm: alcance", () => {
  test("transição só para o alcance que a lista: a do art. 63 da 1/2021 é da tecnologia, não do técnico", () => {
    const ids = (c: CursoParaRegencia) =>
      regente(normasQueRegemEm(c, [], DATA, fonte), DCN_2021)?.transicoes.map((t) => t.id);
    expect(ids(TECNICO)).toEqual(["dcnept-2021-art62"]);
    expect(ids(TECNOLOGIA)).toEqual(["dcnept-2021-art62", "dcnept-2021-art63"]);
  });

  test("FIC: a 190/2024 rege e a 54/2011 é a antecessora", () => {
    const r = normasQueRegemEm(FIC, [citacao(ODP_2011)], DATA, fonte);
    expect(regente(r, ODP_2024)).toMatchObject({
      situacao: "vigente",
      antecessoras: [{ norma: ODP_2011 }],
      citacao: { eixo: "cita-so-antecessora" },
    });
    expect(regente(r, ODP_2011)).toBeUndefined();
  });

  test("lacuna: a revogada cuja sucessora não alcança o curso sai sem sucessora, e não some", () => {
    const soTecnico = fonte.regencia.map((n) =>
      n.norma === ODP_2024 ? { ...n, regras: n.regras.filter((r) => r.alcance.nivel?.includes("médio")) } : n,
    );
    const r = normasQueRegemEm(FIC, [citacao(ODP_2011)], DATA, { ...fonte, regencia: soTecnico });
    expect(regente(r, ODP_2011)).toMatchObject({
      situacao: "revogada-sem-sucessora",
      revogada_por: [ODP_2024],
      citacao: { eixo: "cita" },
    });
    expect(regente(r, ODP_2024)).toBeUndefined();
  });

  test("condição: mostrada (rege se…), nunca avaliada", () => {
    const r = normasQueRegemEm(ESPECIALIZACAO, [], DATA, fonte);
    expect(regente(r, DCN_2021)?.alcance).toMatchObject({
      tipo: "rege-se",
      condicoes: ["o curso for de especialização profissional tecnológica"],
    });
    expect(regente(r, EXTENSAO)?.alcance.tipo).toBe("rege-se");
    expect(regente(normasQueRegemEm(FIC, [], DATA, fonte), DCN_2021)?.alcance.tipo).toBe("rege-se");
  });

  test("campo exigido e vazio no cadastro: alcance indeterminado, com o campo, nunca 'não rege'", () => {
    const semForma = curso({ nivel: "superior" });
    const r = normasQueRegemEm(semForma, [], DATA, fonte);
    expect(regente(r, DCN_2021)?.alcance).toMatchObject({ tipo: "indeterminado", campos_faltando: ["forma_oferta"] });
    // a regra que só exige o nível decide
    expect(regente(r, EXTENSAO)?.alcance.tipo).toBe("rege");
    const semNada = normasQueRegemEm(curso({}), [], DATA, fonte);
    expect(regente(semNada, ODP_2024)?.alcance).toMatchObject({ tipo: "indeterminado", campos_faltando: ["nivel"] });
  });

  test("campo omitido vale qualquer valor; {} é todo curso; sem confirmado_em é rascunho", () => {
    const regras: NormaRegencia[] = [
      {
        norma: ODP_2024,
        regras: [{ alcance: {}, evidencia: { em: ODP_2024, trecho: "x" }, confirmado_em: "2026-12-15" }],
      },
      { norma: EXTENSAO, regras: [{ alcance: { nivel: ["superior"] }, evidencia: { em: EXTENSAO, trecho: "x" } }] },
    ];
    const r = normasQueRegemEm(curso({ nivel: "superior" }), [], DATA, { ...vigencia, regencia: regras });
    expect(r.normas.map((n) => [n.norma, n.alcance.tipo, n.alcance.rascunho])).toEqual([
      [ODP_2024, "rege", false],
      [EXTENSAO, "rege", true],
    ]);
  });

  test("eja: rege o curso marcado; o não marcado fica de fora, nem indeterminado", () => {
    const regras: NormaRegencia[] = [
      {
        norma: ODP_2024,
        regras: [
          {
            alcance: { nivel: ["médio"], forma_oferta: ["integrado"], eja: "true" },
            evidencia: { em: ODP_2024, trecho: "x" },
            confirmado_em: "2026-12-15",
          },
        ],
      },
    ];
    const comEja = { ...vigencia, regencia: regras };
    const proeja = curso({ nivel: "médio", forma_oferta: "integrado", modalidade: "presencial", eja: true });
    expect(regente(normasQueRegemEm(proeja, [], DATA, comEja), ODP_2024)?.alcance).toMatchObject({
      tipo: "rege",
      condicoes: [],
      campos_faltando: [],
    });
    expect(regente(normasQueRegemEm(TECNICO, [], DATA, comEja), ODP_2024)).toBeUndefined();
    // sem nível nem forma no cadastro: sem a marca, não rege (não vira indeterminado)
    expect(regente(normasQueRegemEm(curso({}), [], DATA, comEja), ODP_2024)).toBeUndefined();
    expect(regente(normasQueRegemEm(curso({ eja: true }), [], DATA, comEja), ODP_2024)?.alcance.tipo).toBe(
      "indeterminado",
    );
  });
});

describe("normasQueRegemEm: citação no PPC e ordem", () => {
  test.each([
    { nome: "cita", citacoes: [citacao(DCN_2021)], eixo: "cita" },
    { nome: "cita só a antecessora", citacoes: [citacao(DCN_TECNICO_2012)], eixo: "cita-so-antecessora" },
    { nome: "cita as duas", citacoes: [citacao(DCN_2021), citacao(DCN_TECNICO_2012, 20)], eixo: "cita-as-duas" },
    { nome: "não cita", citacoes: [citacao(ODP_2024)], eixo: "nao-cita" },
    { nome: "sem PPC", citacoes: null, eixo: "sem-ppc" },
  ])("$nome", ({ citacoes, eixo }) => {
    expect(regente(normasQueRegemEm(TECNICO, citacoes, DATA, fonte), DCN_2021)?.citacao.eixo).toBe(eixo);
  });

  test("citação só na bibliografia é marcada", () => {
    const r = normasQueRegemEm(
      TECNICO,
      [
        citacao(ODP_2024, 900, "referencia-bibliografica"),
        citacao(DCN_2021, 5),
        citacao(DCN_2021, 800, "referencia-bibliografica"),
      ],
      DATA,
      fonte,
    );
    expect(regente(r, ODP_2024)?.citacao.norma).toEqual({ norma: ODP_2024, linhas: [900], so_bibliografia: true });
    expect(regente(r, DCN_2021)?.citacao.norma).toEqual({ norma: DCN_2021, linhas: [5, 800], so_bibliografia: false });
  });

  test("esfera federal antes do IFPR", () => {
    const esferas = normasQueRegemEm(TECNICO, [], DATA, fonte).normas.map((n) => n.esfera);
    expect(esferas).toEqual([...esferas].sort((a, b) => (a === b ? 0 : a === "federal" ? -1 : 1)));
    expect(esferas[0]).toBe("federal");
    expect(esferas.at(-1)).toBe("ifpr");
  });
});

describe("validarRegencia", () => {
  const cursos = [
    { nivel: "médio", forma_oferta: "integrado", modalidade: "presencial" },
    { nivel: "superior", forma_oferta: "graduação tecnológica" },
  ];
  const transicoes = carregarTransicoes(raiz);
  const validar = (texto: string) => validarRegencia(raiz, { cursos, transicoes, texto });
  const VALIDA = `
- norma: ${ODP_2024}
  regras:
    - alcance: { nivel: [médio] }
      evidencia: { em: "${ODP_2024}#art4", trecho: "Os cursos técnicos de nível médio serão desenvolvidos" }
- norma: ${DCN_2026}
  regras:
    - alcance: { nivel: [superior], forma_oferta: [graduação tecnológica] }
      transicoes: [dcnept-2026-art71]
      evidencia: { em: "${DCN_2026}#art7-iii-al-a", trecho: "cursos superiores de tecnologia" }
`;

  test("o arquivo da base e um arquivo correto passam", () => {
    expect(validar(VALIDA)).toEqual([]);
    expect(carregarRegencia(raiz).length).toBeGreaterThan(0);
  });

  test("alcance.eja: só o texto true, e só com algum curso marcado no cadastro", () => {
    const comEja = VALIDA.replace("nivel: [médio] }", "nivel: [médio], eja: true }");
    expect(comEja).not.toBe(VALIDA);
    expect(
      validarRegencia(raiz, { cursos: [...cursos, { nivel: "médio", eja: true }], transicoes, texto: comEja }),
    ).toEqual([]);
    expect(validar(comEja)).toEqual([expect.stringMatching(/alcance\.eja: nenhum curso do cadastro tem eja: true/)]);
    expect(validar(VALIDA.replace("nivel: [médio] }", "nivel: [médio], eja: false }"))).toEqual([
      expect.stringMatching(/regencia\.yaml: 0\.regras\.0\.alcance\.eja/),
    ]);
  });

  test.each([
    {
      nome: "chave desconhecida",
      trocar: ['      evidencia: { em: "ifpr', '      tema: odp\n      evidencia: { em: "ifpr'],
      erro: /regencia\.yaml: 0\.regras\.0/,
    },
    {
      nome: "norma fora do registro",
      trocar: [`- norma: ${ODP_2024}`, "- norma: ifpr/consup/res/2099/999"],
      erro: /norma fora da base e dos stubs/,
    },
    {
      nome: "norma repetida",
      trocar: [`- norma: ${DCN_2026}`, VALIDA.split(`- norma: ${DCN_2026}`)[0]!.trim() + `\n- norma: ${DCN_2026}`],
      erro: /norma repetida/,
    },
    {
      nome: "dispositivo que não existe",
      trocar: ['#art4"', '#art999"'],
      erro: /evidencia\.em .*#art999 não está no texto da base/,
    },
    {
      nome: "trecho fora do dispositivo",
      trocar: ["serão desenvolvidos", "serão extintos"],
      erro: /trecho da evidência não está em/,
    },
    {
      nome: "valor fora do cadastro",
      trocar: ["nivel: [médio]", "nivel: [medio]"],
      erro: /alcance\.nivel "medio" não existe no cadastro/,
    },
    {
      nome: "transição inexistente",
      trocar: ["[dcnept-2026-art71]", "[dcnept-2026-art99]"],
      erro: /transição dcnept-2026-art99 não existe/,
    },
    {
      nome: "transição de outra norma",
      trocar: ["[dcnept-2026-art71]", "[dcnept-2021-art62]"],
      erro: /transição dcnept-2021-art62 é da br\/cne-cp\/res\/2021\/1/,
    },
  ])("$nome", ({ trocar, erro }) => {
    const [de, para] = trocar as [string, string];
    const texto = VALIDA.replace(de, para);
    expect(texto).not.toBe(VALIDA);
    expect(validar(texto)).toEqual([expect.stringMatching(erro)]);
  });
});
