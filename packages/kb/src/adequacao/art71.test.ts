/**
 * `adequacaoArt71Em` sobre uma fonte pequena e inventada, que imita a forma de `regencia.yaml`,
 * `relacoes.yaml` e `transicoes.yaml`: quem o art. 71 alcança e a cadeia de DCN de cada curso vêm da
 * regência (só as regras conferidas) e das revogações no todo.
 */
import { describe, expect, test } from "@effect/vitest";
import type { NormaRegencia, RegraRegencia } from "../normas/regencia.ts";
import type { Relacao } from "../normas/relacoes.ts";
import type { Transicao } from "../normas/vigencia.ts";
import { adequacaoArt71Em, type CursoParaAdequacao, type FonteAdequacao, NORMA_ART71 } from "./art71.ts";

const DCN_2021 = "br/cne-cp/res/2021/1";
const TECNICO_2012 = "br/cne-ceb/res/2012/6";
const TECNICO_1999 = "br/cne-ceb/res/1999/4";
const TECNOLOGIA_2002 = "br/cne-cp/res/2002/3";
/** Revogada pela 2/2026 e sem regra de regência: não entra em cadeia nenhuma. */
const OUTRA_2022 = "br/cne-cp/res/2022/1";
/** DCN do ensino médio, que rege o integrado mas não é revogada pela cadeia da 2/2026. */
const DCNEM_2024 = "br/cne-ceb/res/2024/2";

const MEDIO = { nivel: ["médio"] };
const TECNOLOGIA = { nivel: ["superior"], forma_oferta: ["graduação tecnológica"] };

const regra = (alcance: RegraRegencia["alcance"], extra: Partial<RegraRegencia> = {}): RegraRegencia => ({
  alcance,
  evidencia: { em: NORMA_ART71, trecho: "trecho" },
  confirmado_em: "2026-12-15",
  ...extra,
});
/** Regra sem `confirmado_em`: rascunho. */
const rascunho = (alcance: RegraRegencia["alcance"], extra: Partial<RegraRegencia> = {}): RegraRegencia => {
  const { confirmado_em: _, ...resto } = regra(alcance, extra);
  return resto;
};

const REGENCIA: NormaRegencia[] = [
  {
    norma: NORMA_ART71,
    regras: [
      regra(MEDIO, { transicoes: ["art71", "art70"] }),
      regra(TECNOLOGIA, { transicoes: ["art71"] }),
      // regra da 2/2026 sem a transição do art. 71: o mestrado não é alcançado
      regra({ nivel: ["pós-graduação"], forma_oferta: ["mestrado"] }, { condicao: "o programa for profissional" }),
      // rascunho que estenderia o art. 71 ao bacharelado: não conta
      rascunho({ nivel: ["superior"], forma_oferta: ["bacharelado"] }, { transicoes: ["art71"] }),
    ],
  },
  { norma: DCN_2021, regras: [regra(MEDIO), regra(TECNOLOGIA)] },
  { norma: TECNICO_2012, regras: [regra(MEDIO)] },
  {
    norma: TECNICO_1999,
    regras: [
      regra(MEDIO),
      // rascunho que poria a 4/1999 na cadeia da tecnologia: não conta
      rascunho(TECNOLOGIA),
    ],
  },
  { norma: TECNOLOGIA_2002, regras: [regra(TECNOLOGIA)] },
  { norma: DCNEM_2024, regras: [regra({ nivel: ["médio"], forma_oferta: ["integrado"] })] },
];

const revoga = (origem: string, alvo: string, extra: Partial<Relacao> = {}): Relacao => ({
  tipo: "revoga",
  origem,
  alvo,
  efeito_de: "vigencia-da-origem",
  evidencia: { em: origem, trecho: "trecho" },
  confirmado_em: "2026-12-15",
  proposta: "manual",
  ...extra,
});

const RELACOES: Relacao[] = [
  revoga(NORMA_ART71, DCN_2021),
  revoga(NORMA_ART71, OUTRA_2022),
  revoga(DCN_2021, TECNICO_2012),
  revoga(DCN_2021, TECNOLOGIA_2002),
  revoga(TECNICO_2012, TECNICO_1999),
  // revogação parcial não faz sucessão
  revoga(DCNEM_2024, TECNICO_2012, { alvo_dispositivo: "#art1" }),
];

const transicao = (id: string, dispositivo: string): Transicao => ({
  id,
  norma: NORMA_ART71,
  dispositivo,
  tipo: "prazo-de-adequacao",
  aplica_a: "cursos",
  regra: "regra",
  inicio: "vigencia",
  fim: "P2Y",
  evidencia: "trecho",
});

const curso = (id: string, cadastro: Partial<CursoParaAdequacao> = {}): CursoParaAdequacao => ({
  id: `curso:${id}`,
  nome: id,
  nivel: "médio",
  forma_oferta: "integrado",
  modalidade: "presencial",
  eja: false,
  ppc: `ppc:${id}/2025`,
  situacao: "ativo",
  ppc_markdown_path: `${id}/2025.md`,
  ppc_ano: 2025,
  ...cadastro,
});

const citacoes = (...normas: string[]) => normas.map((id, i) => ({ id, linha: 10 + i, regra: "estrutural" }));

function relatorio(cursos: CursoParaAdequacao[], citacoesPorPpc: Record<string, ReturnType<typeof citacoes>>) {
  const fonte: FonteAdequacao = {
    cursos,
    citacoesPorPpc: new Map(Object.entries(citacoesPorPpc)),
    regencia: REGENCIA,
    relacoes: RELACOES,
    transicoes: [transicao("art71", "#art71"), transicao("art70", "#art70")],
    registro: { obter: (id) => ({ id, title: `Título de ${id}`, situacao: "base", aliases: [] }) },
  };
  return adequacaoArt71Em(fonte);
}

const doCurso = (r: ReturnType<typeof relatorio>, id: string) => r.cursos.find((c) => c.curso === `curso:${id}`);

describe("adequacaoArt71Em: quem o art. 71 alcança", () => {
  test("técnico e tecnologia em oferta, pelas regras conferidas que listam a transição do art. 71", () => {
    const r = relatorio(
      [
        curso("a/tecnico"),
        curso("a/tecnologia", { nivel: "superior", forma_oferta: "graduação tecnológica" }),
        curso("a/bacharelado", { nivel: "superior", forma_oferta: "bacharelado" }),
        curso("a/mestrado", { nivel: "pós-graduação", forma_oferta: "mestrado" }),
        curso("a/suspenso", { situacao: "suspenso" }),
      ],
      {},
    );
    expect(r.cursos.map((c) => c.curso)).toEqual(["curso:a/tecnico", "curso:a/tecnologia"]);
    expect(r.cursos.map((c) => c.alcance)).toEqual([
      { tipo: "rege", condicoes: [], campos_faltando: [] },
      { tipo: "rege", condicoes: [], campos_faltando: [] },
    ]);
  });

  test("campo vazio no cadastro: alcance indeterminado, nunca fora da lista; a cadeia tem os dois ramos", () => {
    const r = relatorio(
      [
        curso("a/sem-nivel", { nivel: null, forma_oferta: null }),
        curso("a/sem-forma", { nivel: "superior", forma_oferta: null }),
      ],
      { "a/sem-nivel/2025.md": citacoes(TECNOLOGIA_2002), "a/sem-forma/2025.md": citacoes() },
    );
    expect(doCurso(r, "a/sem-nivel")).toMatchObject({
      alcance: { tipo: "indeterminado", campos_faltando: ["nivel", "forma_oferta"] },
      cadeia: [NORMA_ART71, DCN_2021, TECNICO_2012, TECNOLOGIA_2002, TECNICO_1999],
      indicador: "cita-so-antecessora",
      dcn_mais_recente: TECNOLOGIA_2002,
    });
    expect(doCurso(r, "a/sem-forma")).toMatchObject({
      alcance: { tipo: "indeterminado", campos_faltando: ["forma_oferta"] },
      cadeia: [NORMA_ART71, DCN_2021, TECNOLOGIA_2002],
      indicador: "nao-cita-dcn",
    });
  });

  test("a condição da regra é mostrada, não avaliada", () => {
    const comCondicao: NormaRegencia[] = REGENCIA.map((n) =>
      n.norma === NORMA_ART71
        ? { ...n, regras: n.regras.map((r, i) => (i === 0 ? { ...r, condicao: "o curso for técnico" } : r)) }
        : n,
    );
    const fonte: FonteAdequacao = {
      cursos: [curso("a/tecnico")],
      citacoesPorPpc: new Map(),
      regencia: comCondicao,
      relacoes: RELACOES,
      transicoes: [transicao("art71", "#art71")],
      registro: { obter: () => undefined },
    };
    expect(adequacaoArt71Em(fonte).cursos[0]?.alcance).toEqual({
      tipo: "rege-se",
      condicoes: ["o curso for técnico"],
      campos_faltando: [],
    });
  });
});

describe("adequacaoArt71Em: a cadeia de DCN por tipo de curso", () => {
  test("técnico: 2/2026, 1/2021, 6/2012, 4/1999; a 3/2002 e a DCNEM não contam", () => {
    const r = relatorio([curso("a/tecnico"), curso("b/tecnico"), curso("c/tecnico"), curso("d/tecnico")], {
      "a/tecnico/2025.md": citacoes(TECNICO_1999, TECNICO_2012),
      "b/tecnico/2025.md": citacoes(TECNOLOGIA_2002, DCNEM_2024, OUTRA_2022),
      "c/tecnico/2025.md": citacoes(DCN_2021, NORMA_ART71),
      "d/tecnico/2025.md": citacoes(TECNICO_1999),
    });
    expect(doCurso(r, "a/tecnico")?.cadeia).toEqual([NORMA_ART71, DCN_2021, TECNICO_2012, TECNICO_1999]);
    expect(doCurso(r, "a/tecnico")).toMatchObject({
      indicador: "cita-so-antecessora",
      dcn_mais_recente: TECNICO_2012,
      dcn_citadas: [
        { id: TECNICO_2012, titulo: `Título de ${TECNICO_2012}`, linhas: [11], regras: ["estrutural"] },
        { id: TECNICO_1999, titulo: `Título de ${TECNICO_1999}`, linhas: [10], regras: ["estrutural"] },
      ],
    });
    expect(doCurso(r, "b/tecnico")).toMatchObject({ indicador: "nao-cita-dcn", dcn_citadas: [] });
    expect(doCurso(r, "c/tecnico")).toMatchObject({ indicador: "cita-cne-cp-2-2026", dcn_mais_recente: NORMA_ART71 });
    expect(doCurso(r, "d/tecnico")).toMatchObject({ indicador: "cita-so-antecessora", dcn_mais_recente: TECNICO_1999 });
  });

  test("tecnologia: 2/2026, 1/2021, 3/2002; a 6/2012 e a 4/1999 (com regra só em rascunho) não contam", () => {
    const tecnologia = { nivel: "superior", forma_oferta: "graduação tecnológica" };
    const r = relatorio([curso("a/tecnologia", tecnologia), curso("b/tecnologia", tecnologia)], {
      "a/tecnologia/2025.md": citacoes(TECNICO_2012, TECNICO_1999),
      "b/tecnologia/2025.md": citacoes(TECNICO_1999, TECNOLOGIA_2002),
    });
    expect(doCurso(r, "a/tecnologia")).toMatchObject({
      cadeia: [NORMA_ART71, DCN_2021, TECNOLOGIA_2002],
      indicador: "nao-cita-dcn",
      dcn_citadas: [],
    });
    expect(doCurso(r, "b/tecnologia")).toMatchObject({
      indicador: "cita-so-antecessora",
      dcn_mais_recente: TECNOLOGIA_2002,
    });
  });

  test("totais por indicador e pela DCN mais recente citada; PPC fora da base", () => {
    const r = relatorio([curso("a/tecnico"), curso("b/tecnico"), curso("c/tecnico", { ppc_markdown_path: null })], {
      "a/tecnico/2025.md": citacoes(DCN_2021),
      "b/tecnico/2025.md": citacoes(TECNICO_2012),
    });
    expect(doCurso(r, "c/tecnico")).toMatchObject({ indicador: "sem-ppc-convertido", ppc: null });
    expect(r.totais).toEqual({
      "cita-cne-cp-2-2026": 0,
      "cita-so-antecessora": 2,
      "nao-cita-dcn": 0,
      "sem-ppc-convertido": 1,
    });
    expect(r.por_dcn).toEqual([
      { id: DCN_2021, titulo: `Título de ${DCN_2021}`, cursos: 1 },
      { id: TECNICO_2012, titulo: `Título de ${TECNICO_2012}`, cursos: 1 },
    ]);
  });
});
