import type {
  CriterioRevisao,
  ListaPendencias,
  PendenciaRevisao,
  PendenciaViva,
  ResultadoRevisaoPpc,
} from "@simplifica-if/contratos-app/modulos/revisao-ppc";
import { describe, expect, test } from "vite-plus/test";
import {
  agruparPorSecao,
  buscarCnct,
  chavesNovas,
  comoFoiConferida,
  contagens,
  correspondeBusca,
  criterioDoCaminho,
  descreverCurso,
  doBloqueio,
  fraseResultado,
  gruposDaRegua,
  idAncoraEvidencia,
  linkDoCriterio,
  linkDoPpc,
  localizacao,
  naoLidos,
  ORDEM_CRUZAMENTOS,
  ordenar,
  passouPelaIa,
  principais,
  resumoGrupo,
  resumoRegua,
  temasDaNavegacao,
  textoArquivoNovo,
  textoFeitas,
  TITULO_CRUZAMENTOS,
  versaoDoPpc,
} from "./lista.ts";

const pendencia = (
  ficha: string,
  ordemTema: number,
  estado: PendenciaRevisao["estado"],
  extra: Partial<PendenciaRevisao> = {},
): PendenciaRevisao => ({
  ficha,
  tituloFicha: `Título de ${ficha}`,
  escopo: ordemTema === ORDEM_CRUZAMENTOS ? "transversal" : "local",
  tema: ordemTema === ORDEM_CRUZAMENTOS ? TITULO_CRUZAMENTOS : `Tema ${ordemTema}`,
  ordemTema,
  estado,
  titulo: `título ${ficha}`,
  explicacao: null,
  faltas: [],
  naoVisto: [],
  oQueFazer: "fazer",
  evidencias: [],
  secaoAlvo: null,
  fontes: [],
  tambemEm: [],
  origem: "codigo",
  dependeDoCurso: false,
  ...extra,
});

const viva = (p: PendenciaRevisao, situacao: PendenciaViva["situacao"] = "aberta"): PendenciaViva => ({
  chave: `${p.ficha}|${p.titulo}`,
  pendencia: p,
  situacao,
  resolvidaPor: situacao === "resolvida" ? "pessoa" : null,
  historico: [],
  sugestao: null,
  aceitaIa: true,
  julgadaPor: null,
  julgadaModelo: null,
});

const criterio = (
  ficha: string,
  ordemTema: number,
  estado: CriterioRevisao["estado"],
  escopo: CriterioRevisao["escopo"] = ordemTema === ORDEM_CRUZAMENTOS ? "transversal" : "local",
): CriterioRevisao => ({
  ficha,
  titulo: ficha,
  escopo,
  tema: ordemTema === ORDEM_CRUZAMENTOS ? TITULO_CRUZAMENTOS : `Tema ${ordemTema}`,
  ordemTema,
  estado,
  mensagem: "",
  origem: "codigo",
});

const resultado = (extra: Partial<ResultadoRevisaoPpc> = {}): ResultadoRevisaoPpc => ({
  arquivoOriginal: "/a/PPC.docx",
  curso: { cnct: null, forma: "subsequente", origem: "documento" },
  criterios: [
    criterio("A1", 1, "nao_atende"),
    criterio("A2", 1, "atende"),
    criterio("B1", 2, "a_conferir"),
    criterio("B2", 2, "nao_lido"),
    criterio("C1", 3, "nao_lido"),
    criterio("C2", 3, "nao_lido"),
  ],
  conferidos: 3,
  conferidosIa: 0,
  paraConferirIa: 0,
  foraDaRevisao: [],
  totalCriterios: 6,
  leituraIa: "nenhuma",
  dataBase: "2026-11-12",
  ...extra,
});

const lista = (
  pendencias: ReadonlyArray<PendenciaViva>,
  extra: Partial<ResultadoRevisaoPpc> = {},
): ListaPendencias => ({
  id: "lista-1",
  arquivoOriginal: "/a/PPC.docx",
  sha256: "hash-1",
  revisao: null,
  conversas: [],
  provider: null,
  resultado: resultado(extra),
  pendencias,
  uso: { entrada: 0, saida: 0, cacheLeitura: 0, cacheEscrita: 0, custoUsd: 0 },
  criadaEm: "2026-11-21T10:00:00Z",
  atualizadaEm: "2026-11-21T10:00:00Z",
});

const corrigir1 = viva(pendencia("A1", 1, "nao_atende"));
const conferir2 = viva(pendencia("B1", 2, "a_conferir"));
const feita = viva(pendencia("A9", 1, "nao_atende"), "resolvida");
const retirada = viva(pendencia("B9", 2, "nao_atende", { origem: "ia" }), "contestada_aceita");
const mantida = viva(pendencia("A8", 1, "a_conferir"), "contestada_mantida");
const doCurso = viva(pendencia("I1", 0, "a_conferir", { dependeDoCurso: true }));

describe("as contagens e a frase-resultado", () => {
  const l = lista([corrigir1, conferir2, feita, retirada, mantida, doCurso]);

  test("o bloqueio do curso sai da lista principal", () => {
    expect(principais(l)).not.toContain(doCurso);
    expect(doBloqueio(l)).toEqual([doCurso]);
    const comCurso = lista([doCurso], {
      curso: { cnct: { slug: "x", denominacao: "Técnico em X" }, forma: null, origem: "pessoa" },
    });
    expect(doBloqueio(comCurso)).toEqual([]);
  });

  test("corrigir e conferir contam as que pedem trabalho; feitas, as resolvidas; retiradas não contam", () => {
    expect(contagens(l)).toEqual({ corrigir: 1, conferir: 2, feitas: 1, total: 4 });
    expect(textoFeitas(contagens(l))).toBe("1 de 4 feitas");
  });

  test("sem a IA, a frase conta pendências e diz quantos critérios o app confere sozinho", () => {
    expect(fraseResultado(l)).toBe(
      "1 pendência para corrigir e 2 para conferir, nos 3 critérios que o app confere sozinho.",
    );
  });

  test("depois da IA, a frase fala da régua inteira (ou do que foi lido)", () => {
    const todos = lista([corrigir1], {
      conferidosIa: 3,
      leituraIa: "completa",
      criterios: resultado().criterios.map((c) => ({ ...c, estado: c.estado === "nao_lido" ? "atende" : c.estado })),
    });
    expect(fraseResultado(todos)).toBe("1 pendência para corrigir, em 6 critérios.");
    expect(fraseResultado(lista([conferir2], { conferidosIa: 1, leituraIa: "parcial" }))).toBe(
      "Nada para corrigir e 1 pendência para conferir, em 3 de 6 critérios.",
    );
  });

  test("a leitura com IA parcial conta como passada pela IA; os não lidos são o que a faixa oferece ler", () => {
    expect(passouPelaIa(resultado())).toBe(false);
    expect(passouPelaIa(resultado({ leituraIa: "parcial" }))).toBe(true);
    expect(passouPelaIa(resultado({ leituraIa: "completa", conferidosIa: 0 }))).toBe(true);
    expect(naoLidos(resultado())).toBe(3);
  });

  test("as pendências novas são só as chaves que a lista anterior não tinha", () => {
    const antes = lista([corrigir1, conferir2]);
    const depois = lista([corrigir1, conferir2, retirada, mantida]);
    expect(chavesNovas(antes, depois)).toEqual([retirada.chave, mantida.chave]);
    expect(chavesNovas(depois, depois)).toEqual([]);
  });

  test("sem pendências, nada apareceu (sem afirmar aprovação); com tudo feito, nada mais", () => {
    expect(fraseResultado(lista([]))).toBe(
      "Nada apareceu para corrigir nem para conferir nos 3 critérios que o app confere sozinho.",
    );
    expect(fraseResultado(lista([feita]))).toBe(
      "Nada mais para corrigir nem para conferir nos 3 critérios que o app confere sozinho.",
    );
    expect(fraseResultado(lista([], { conferidos: 1 }))).toMatch(/no critério que o app confere sozinho\.$/);
  });
});

test("a ordem: corrigir antes de conferir; feitas e retiradas no fim", () => {
  const ordem = ordenar([feita, conferir2, retirada, mantida, corrigir1]).map((v) => v.pendencia.ficha);
  expect(ordem).toEqual(["A1", "A8", "B1", "A9", "B9"]);
});

describe("a régua", () => {
  const criterios = resultado().criterios;

  test("um grupo por tema, na ordem do parecer, distinguindo cruzamentos", () => {
    const comTransversal = [
      ...criterios,
      criterio("cruzamento-carga-horaria", ORDEM_CRUZAMENTOS, "nao_atende", "transversal"),
    ];
    const grupos = gruposDaRegua([...comTransversal].reverse());
    expect(grupos.map((g) => [g.ordem, g.criterios.length, g.transversal])).toEqual([
      [1, 2, false],
      [2, 2, false],
      [3, 2, false],
      [ORDEM_CRUZAMENTOS, 1, true],
    ]);
  });

  test("o título de cada tema e o rótulo da régua, com plural", () => {
    const [um, dois, tres] = gruposDaRegua(criterios);
    expect(resumoGrupo(um!)).toBe("Tema 1, 2 critérios: 1 para corrigir, 1 em ordem");
    expect(resumoGrupo(dois!)).toBe("Tema 2, 2 critérios: 1 para conferir, 1 ainda não lido");
    expect(resumoGrupo(tres!)).toBe("Tema 3, 2 critérios: 2 ainda não lidos");
    expect(resumoRegua(criterios)).toBe(
      "Os 6 critérios da revisão: 1 para corrigir, 1 para conferir, 1 em ordem, 3 ainda não lidos.",
    );
    expect(resumoRegua(criterios.slice(0, 1))).toBe("O critério da revisão: 1 para corrigir.");
  });
});

test("os temas da coluna: gravidade mais alta, contagem, ✓, não lido e flag transversal", () => {
  const trans = viva(pendencia("cruzamento-carga-horaria", ORDEM_CRUZAMENTOS, "nao_atende", { escopo: "transversal" }));
  const l = lista([corrigir1, conferir2, feita, doCurso, trans], {
    criterios: [
      ...resultado().criterios,
      criterio("cruzamento-carga-horaria", ORDEM_CRUZAMENTOS, "nao_atende", "transversal"),
    ],
  });
  expect(temasDaNavegacao(l)).toEqual([
    { ordem: 1, tema: "Tema 1", transversal: false, abertas: 1, gravidade: "corrigir", naoLido: false },
    { ordem: 2, tema: "Tema 2", transversal: false, abertas: 1, gravidade: "conferir", naoLido: false },
    { ordem: 3, tema: "Tema 3", transversal: false, abertas: 0, gravidade: null, naoLido: true },
    {
      ordem: ORDEM_CRUZAMENTOS,
      tema: TITULO_CRUZAMENTOS,
      transversal: true,
      abertas: 1,
      gravidade: "corrigir",
      naoLido: false,
    },
  ]);
});

test("as frases curtas: localização local e transversal, curso e arquivo novo", () => {
  expect(localizacao(pendencia("x", 1, "nao_atende", { evidencias: [{ secao: "4.1", trecho: "Texto" }] }))).toBe(
    "seção 4.1",
  );
  expect(localizacao(pendencia("x", 1, "nao_atende", { secaoAlvo: "7 Ementário" }))).toBe("seção 7 Ementário");
  expect(localizacao(pendencia("x", 1, "nao_atende"))).toBeNull();
  // Transversal: deduplica seções e limita a 2 nomes + contador
  expect(
    localizacao(
      pendencia("t", ORDEM_CRUZAMENTOS, "nao_atende", {
        escopo: "transversal",
        evidencias: [
          { secao: "1.1 Dados gerais", trecho: "1200h" },
          { secao: "5.4 Matriz curricular", trecho: "1600h" },
          { secao: "1.1 Dados gerais", trecho: "4 semestres" },
        ],
      }),
    ),
  ).toBe("1.1 Dados gerais ↔ 5.4 Matriz curricular");
  expect(
    localizacao(
      pendencia("t", ORDEM_CRUZAMENTOS, "nao_atende", {
        escopo: "transversal",
        evidencias: [
          { secao: "1.1 Dados gerais", trecho: "1200h" },
          { secao: "5.4 Matriz curricular", trecho: "1600h" },
          { secao: "5.8 Atividades complementares", trecho: "100h" },
          { secao: "5.9 Estágio", trecho: "200h" },
        ],
      }),
    ),
  ).toBe("1.1 Dados gerais ↔ 5.4 Matriz curricular +2 seções");
  expect(
    descreverCurso({
      cnct: { slug: "a", denominacao: "Técnico em Agropecuária" },
      forma: "integrado",
      origem: "documento",
    }),
  ).toBe("Técnico em Agropecuária, integrado ao ensino médio");
  expect(descreverCurso({ cnct: null, forma: null, origem: "documento" })).toBeNull();
  expect(comoFoiConferida("completa", "Claude")).toBe("conferida com o Claude");
  expect(comoFoiConferida("parcial", "ChatGPT")).toBe("conferida em parte com o ChatGPT");
  expect(comoFoiConferida("completa", null)).toBe("conferida com IA");
  expect(comoFoiConferida("nenhuma", null)).toBe("só a conferência automática");
  expect(textoArquivoNovo({ resolvidas: 3, continuam: 5, novas: 1 })).toBe("3 resolvidas, 5 continuam, 1 nova.");
  expect(textoArquivoNovo({ resolvidas: 1, continuam: 1, novas: 2 })).toBe("1 resolvida, 1 continua, 2 novas.");
  expect(textoArquivoNovo({ resolvidas: 0, continuam: 0, novas: 0 })).toBe("Nada mudou na conferência automática.");
});

test("a busca no CNCT, sem acento e com todas as palavras", () => {
  const cnct = [
    { slug: "b", denominacao: "Técnico em Agronegócio", eixo: "", area: null, carga_horaria_minima: null, link: "" },
    { slug: "a", denominacao: "Técnico em Agropecuária", eixo: "", area: null, carga_horaria_minima: null, link: "" },
    { slug: "c", denominacao: "Técnico em Enfermagem", eixo: "", area: null, carga_horaria_minima: null, link: "" },
  ] as unknown as Parameters<typeof buscarCnct>[0];
  expect(buscarCnct(cnct, "agro").map((c) => c.slug)).toEqual(["b", "a"]);
  expect(buscarCnct(cnct, "tecnico agropecuaria").map((c) => c.slug)).toEqual(["a"]);
  expect(buscarCnct(cnct, "  ")).toEqual([]);
});

describe("linkDoPpc, idAncoraEvidencia e versaoDoPpc", () => {
  const item = (chave: string) => ({ chave }) as PendenciaViva;
  test("o PPC revisado, com a versão no caminho e âncora opcional", () => {
    expect(linkDoPpc("abc", "v1")).toBe("ifpr://revisao-ppc/abc/v1");
    expect(linkDoPpc("abc", "v1", "p-k1")).toBe("ifpr://revisao-ppc/abc/v1#p-k1");
    expect(linkDoPpc("abc", "v1", "p-k1~1")).toBe("ifpr://revisao-ppc/abc/v1#p-k1~1");
    expect(idAncoraEvidencia("k1", 0, 1, "local")).toBe("p-k1");
    expect(idAncoraEvidencia("k1", 1, 2, "local")).toBe("p-k1~1");
    expect(idAncoraEvidencia("k1", 0, 1, "transversal")).toBe("p-k1~0");
    expect(idAncoraEvidencia("k1", 1, 3, "transversal")).toBe("p-k1~1");
  });

  test("o critério da revisão: o link e o caminho de volta; o PPC não é critério", () => {
    expect(linkDoCriterio("abc", "formacao-pedagogica-docente")).toBe(
      "ifpr://revisao-ppc/abc/criterio/formacao-pedagogica-docente",
    );
    expect(criterioDoCaminho("abc/criterio/formacao-pedagogica-docente")).toEqual({
      lista: "abc",
      id: "formacao-pedagogica-docente",
    });
    expect(criterioDoCaminho("abc/v1")).toBeUndefined();
    expect(criterioDoCaminho("abc/criterio")).toBeUndefined();
  });

  test("a versão muda com o arquivo e com o conjunto das pendências, não com a ordem", () => {
    const base = { sha256: "f".repeat(64), pendencias: [item("A:1"), item("B:2")] };
    const versao = versaoDoPpc(base);
    expect(versao).toMatch(/^f{12}-[0-9a-f]{8}$/);
    expect(versaoDoPpc({ ...base, pendencias: [item("B:2"), item("A:1")] })).toBe(versao);
    expect(versaoDoPpc({ ...base, pendencias: [item("A:1")] })).not.toBe(versao);
    expect(versaoDoPpc({ ...base, sha256: "e".repeat(64) })).not.toBe(versao);
  });
});

describe("ordem do PPC, agrupamento por seção e busca rápida", () => {
  test("ordena por numeração hierárquica da seção, mantém transversais no fim e usa linhas exatas quando disponíveis", () => {
    const s9 = viva(pendencia("S9", 1, "nao_atende", { evidencias: [{ secao: "9 INFRAESTRUTURA", trecho: "x" }] }));
    const s222 = viva(
      pendencia("S222", 2, "a_conferir", { evidencias: [{ secao: "2.2.2 Objetivos específicos", trecho: "x" }] }),
    );
    const s221 = viva(
      pendencia("S221", 3, "a_conferir", { evidencias: [{ secao: "2.2.1 Objetivo geral", trecho: "x" }] }),
    );
    const s111 = viva(
      pendencia("S111", 4, "a_conferir", { evidencias: [{ secao: "1.1.1 Dados Gerais", trecho: "x" }] }),
    );
    const semSecao = viva(pendencia("SEM", 1, "nao_atende"));
    const trans = viva(
      pendencia("TR1", ORDEM_CRUZAMENTOS, "nao_atende", {
        escopo: "transversal",
        evidencias: [
          { secao: "1.1.1 Dados Gerais", trecho: "1200h" },
          { secao: "5.4 Matriz", trecho: "1600h" },
        ],
      }),
    );

    expect(ordenar([trans, s9, s222, semSecao, s221, s111], "documento").map((v) => v.pendencia.ficha)).toEqual([
      "S111",
      "S221",
      "S222",
      "S9",
      "SEM",
      "TR1",
    ]);

    const posicoes = new Map([
      [s9.chave, 10],
      [s221.chave, 50],
      [s222.chave, 60],
      [trans.chave, 5],
    ]);
    expect(ordenar([s222, trans, s221, s9, semSecao], "documento", posicoes).map((v) => v.pendencia.ficha)).toEqual([
      "S9",
      "S221",
      "S222",
      "SEM",
      "TR1",
    ]);
  });

  test("agrupa por seção mantendo a ordem e coloca transversais em bloco próprio", () => {
    const a = viva(pendencia("A", 1, "nao_atende", { evidencias: [{ secao: "2.2.1 Objetivo geral", trecho: "x" }] }));
    const b = viva(pendencia("B", 2, "a_conferir", { evidencias: [{ secao: "2.2.1 Objetivo geral", trecho: "y" }] }));
    const c = viva(pendencia("C", 3, "a_conferir"));
    const tr = viva(
      pendencia("TR", ORDEM_CRUZAMENTOS, "nao_atende", {
        escopo: "transversal",
        evidencias: [
          { secao: "1.1 Dados gerais", trecho: "1200h" },
          { secao: "5.4 Matriz", trecho: "1600h" },
        ],
      }),
    );
    const grupos = agruparPorSecao([a, b, c, tr]);
    expect(grupos.map((g) => [g.secao, g.transversal, g.itens.length])).toEqual([
      ["2.2.1 Objetivo geral", false, 2],
      ["Documento todo / ausências", false, 1],
      [TITULO_CRUZAMENTOS, true, 1],
    ]);
  });

  test("correspondeBusca ignora acentos e encontra em todas as evidências, papéis e secaoAlvo", () => {
    const p = viva(
      pendencia("OBJ", ORDEM_CRUZAMENTOS, "a_conferir", {
        escopo: "transversal",
        titulo: "Divergência entre identificação e matriz",
        evidencias: [
          { secao: "1.1 Dados gerais", trecho: "Carga horária: 1200h", papel: "Na identificação" },
          { secao: "5.4 Matriz curricular", trecho: "Somatório: 1600h", papel: "Na matriz" },
        ],
      }),
    );
    expect(correspondeBusca(p, "5.4")).toBe(true);
    expect(correspondeBusca(p, "identificacao somatorio")).toBe(true);
    expect(correspondeBusca(p, "infraestrutura")).toBe(false);

    const porSecaoAlvo = viva(pendencia("EM", 6, "a_conferir", { secaoAlvo: "7.1 Ementário das disciplinas" }));
    expect(correspondeBusca(porSecaoAlvo, "ementario")).toBe(true);
  });
});
