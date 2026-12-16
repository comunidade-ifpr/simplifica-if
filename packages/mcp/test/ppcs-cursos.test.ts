/**
 * Ferramentas de PPCs e cursos (T3) sobre a fixture ampliada: contrato (entradas válidas e inválidas,
 * saída no outputSchema), conteúdo, avisos, determinismo, orçamento do texto e paginação completa e
 * sem repetição.
 */
import { afterEach, describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import type * as Schema from "effect/Schema";
import { ehEntradaInvalida } from "../src/contratos.ts";
import { adequacaoArt71, TETO_ADEQUACAO } from "../src/ferramentas/adequacao-art71.ts";
import { buscarSecoes, MAX_INTEGRAL, TETO_BUSCAR_SECOES } from "../src/ferramentas/buscar-secoes.ts";
import { citacoesDaNorma, TETO_CITACOES } from "../src/ferramentas/citacoes-da-norma.ts";
import { fatosPpc, TETO_FATOS } from "../src/ferramentas/fatos-ppc.ts";
import { fichaCurso, TETO_FICHA_CURSO } from "../src/ferramentas/ficha-curso.ts";
import { impactoDaNorma, TETO_IMPACTO } from "../src/ferramentas/impacto-da-norma.ts";
import { lerSecao, TETO_LER_SECAO } from "../src/ferramentas/ler-secao.ts";
import { listarCursos, TETO_LISTAR_CURSOS } from "../src/ferramentas/listar-cursos.ts";
import {
  camadaFerramentas,
  conectarEmMemoria,
  type FerramentaTestada,
  mensagemDeErro,
  responder,
  saidaValida,
} from "./apoio.ts";
import { limparTemporarios } from "./fixture.ts";
import { CURSO_TECNOLOGIA, criarBancoFixtureRegencia, DCN_2021, DCN_TECNOLOGIA_2002 } from "./fixture-regencia.ts";
import {
  criarBancoFixturePpcs,
  CURSO_ENFERMAGEM,
  CURSO_FISICA,
  CURSO_INFORMATICA,
  LINHAS_SECAO_LONGA,
  PPC_ENFERMAGEM,
  PPC_ENFERMAGEM_ANTERIOR,
  PPC_FISICA,
  PPC_INFORMATICA,
  SECAO_LONGA,
} from "./fixture-ppcs.ts";

afterEach(limparTemporarios);

/** Um banco de fixture novo, com os PPCs: o "contexto" de cada teste é o caminho do banco. */
function contexto(): string {
  return criarBancoFixturePpcs();
}

/** A chamada sobre o banco `banco`: a `Resposta` e o texto para a IA. */
const resp = <D extends Schema.Top>(ferramenta: FerramentaTestada<D>, args: unknown, banco: string) =>
  responder(ferramenta, args).pipe(Effect.provide(camadaFerramentas(banco)));

/** A mensagem do erro de uma chamada que falha. */
const erro = (ferramenta: FerramentaTestada, args: unknown, banco: string) =>
  mensagemDeErro(ferramenta, args).pipe(Effect.provide(camadaFerramentas(banco)));

/** A chamada falha com `EntradaInvalida`. */
const entradaInvalida = (ferramenta: FerramentaTestada, args: unknown, banco: string) =>
  Effect.map(Effect.flip(resp(ferramenta, args, banco)), ehEntradaInvalida);

/** A mensagem de uma entrada inválida, conferido que o erro é `EntradaInvalida`. */
const erroDeEntrada = (ferramenta: FerramentaTestada, args: unknown, banco: string) =>
  Effect.gen(function* () {
    expect(yield* entradaInvalida(ferramenta, args, banco)).toBe(true);
    return yield* erro(ferramenta, args, banco);
  });

/** Responde, confere o outputSchema e o teto do texto, e devolve a resposta e o texto. */
const chamar = <D extends Schema.Top>(ferramenta: FerramentaTestada<D>, args: unknown, banco: string, teto: number) =>
  Effect.gen(function* () {
    const r = yield* resp(ferramenta, args, banco);
    if (!saidaValida(ferramenta, r.resposta)) throw new Error(`${ferramenta.nome}: saída fora do outputSchema`);
    expect(r.texto.length).toBeLessThanOrEqual(teto);
    expect(r.texto.split("\n").at(-1)).toBe("Base de desenvolvimento (versão `dev-ab12cd34`).");
    return r;
  });

/** Percorre todas as páginas com o cursor; devolve os itens de cada página. */
const todasAsPaginas = <D extends Schema.Top, I>(
  ferramenta: FerramentaTestada<D>,
  args: Record<string, unknown>,
  banco: string,
  teto: number,
  itens: (dados: D["Type"]) => I[],
) =>
  Effect.gen(function* () {
    const paginas: I[][] = [];
    let cursor: string | undefined;
    do {
      const { resposta } = yield* chamar(ferramenta, { ...args, ...(cursor ? { cursor } : {}) }, banco, teto);
      paginas.push(itens(resposta.dados));
      expect(resposta.pagina?.devolvidos).toBe(paginas.at(-1)!.length);
      cursor = resposta.pagina?.cursor;
    } while (cursor && paginas.length < 100);
    return paginas;
  });

/** Casos válidos de cada ferramenta, para determinismo e protocolo. */
const CASOS: [FerramentaTestada, unknown, number][] = [
  [citacoesDaNorma, { id: "br/cne-cp/res/2021/1" }, TETO_CITACOES],
  [citacoesDaNorma, { id: "br/cne-cp/res/2021/1#art20", ppc: PPC_ENFERMAGEM }, TETO_CITACOES],
  [impactoDaNorma, { id: "br/cne-cp/res/2021/1" }, TETO_IMPACTO],
  [adequacaoArt71, {}, TETO_ADEQUACAO],
  [adequacaoArt71, { campus: "curitiba" }, TETO_ADEQUACAO],
  [buscarSecoes, { consulta: "estágio obrigatório" }, TETO_BUSCAR_SECOES],
  [lerSecao, { id: `${PPC_INFORMATICA}#estagio_praticas-1` }, TETO_LER_SECAO],
  [lerSecao, { id: SECAO_LONGA }, TETO_LER_SECAO],
  [listarCursos, { campus: "curitiba" }, TETO_LISTAR_CURSOS],
  [fichaCurso, { curso: CURSO_ENFERMAGEM }, TETO_FICHA_CURSO],
  [fatosPpc, {}, TETO_FATOS],
  [fatosPpc, { divergencias: true }, TETO_FATOS],
];

describe("todas as ferramentas do T3", () => {
  it.effect("saída no outputSchema, texto no teto e mesma saída byte a byte na segunda chamada", () =>
    Effect.gen(function* () {
      const ctx = contexto();
      for (const [f, args, teto] of CASOS) {
        const a = yield* chamar(f, args, ctx, teto);
        const b = yield* chamar(f, args, ctx, teto);
        expect(JSON.stringify(b.resposta)).toBe(JSON.stringify(a.resposta));
        expect(b.texto).toBe(a.texto);
      }
    }),
  );

  it.effect("determinismo entre aberturas do mesmo banco", () =>
    Effect.gen(function* () {
      // cada `resp` monta a layer de novo: uma abertura nova do mesmo banco
      const banco = criarBancoFixturePpcs();
      for (const [f, args] of CASOS) {
        const um = yield* resp(f, args, banco);
        const outro = yield* resp(f, args, banco);
        expect(JSON.stringify(outro)).toBe(JSON.stringify(um));
      }
    }),
  );

  it.effect("entrada inválida: EntradaInvalida com o campo", () =>
    Effect.gen(function* () {
      const ctx = contexto();
      const invalidos: [FerramentaTestada, unknown, string][] = [
        [citacoesDaNorma, {}, "id"],
        [citacoesDaNorma, { id: "Res. CNE/CP 1/2021" }, "resolver_citacoes"],
        [citacoesDaNorma, { id: "br/cne-cp/res/2021/1", limite: 51 }, "limite"],
        [citacoesDaNorma, { id: "br/cne-cp/res/2021/1", confianca_min: 2 }, "confianca_min"],
        [impactoDaNorma, { id: "" }, "id"],
        [adequacaoArt71, { indicador: "cita-qualquer" }, "indicador"],
        [buscarSecoes, { consulta: "" }, "consulta"],
        [buscarSecoes, { consulta: "x", limite: 21 }, "limite"],
        [lerSecao, { id: "curitiba" }, "id"],
        [listarCursos, { limite: 0 }, "limite"],
        [listarCursos, { campos: "curitiba" }, "campos"],
        [fichaCurso, {}, "curso"],
        [fatosPpc, { divergencias: "sim" }, "divergencias"],
      ];
      for (const [f, args, campo] of invalidos) {
        expect(yield* erroDeEntrada(f, args, ctx)).toContain(campo);
      }
    }),
  );

  it.effect("cursor de outra consulta ou adulterado: EntradaInvalida", () =>
    Effect.gen(function* () {
      const ctx = contexto();
      const { resposta } = yield* resp(listarCursos, { limite: 1 }, ctx);
      const cursor = resposta.pagina!.cursor!;
      expect(yield* erro(listarCursos, { limite: 1, campus: "curitiba", cursor }, ctx)).toContain(
        "o cursor é de outra consulta",
      );
      expect(yield* entradaInvalida(citacoesDaNorma, { id: "br/cne-cp/res/2021/1", cursor }, ctx)).toBe(true);
      expect(yield* erro(listarCursos, { cursor: "xyz" }, ctx)).toContain("cursor inválido");
    }),
  );
});

describe("citacoes_da_norma", () => {
  it.effect("sem ppc: resumo por PPC, com totais e o aviso de baixa confiança", () =>
    Effect.gen(function* () {
      const { resposta, texto } = yield* chamar(
        citacoesDaNorma,
        { id: "br/cne-cp/res/2021/1" },
        contexto(),
        TETO_CITACOES,
      );
      const d = resposta.dados;
      expect(d.norma).toMatchObject({
        id: "br/cne-cp/res/2021/1",
        situacao: "base",
        status_vigencia: "vigente",
        link: "ifpr://norma/br/cne-cp/res/2021/1",
      });
      expect([d.total_ppcs, d.total_ocorrencias]).toEqual([2, 3]);
      expect(d.ppcs.map((p) => [p.ppc, p.ocorrencias])).toEqual([
        [PPC_ENFERMAGEM, 2],
        [PPC_INFORMATICA, 1],
      ]);
      expect(d.ppcs[0]).toMatchObject({ campus: "Curitiba", nivel: "médio", forma: "subsequente" });
      expect(resposta.avisos.map((a) => a.tipo)).toEqual(["citacao-baixa-confianca"]);
      expect(texto).toContain("orgao-no-documento");
      expect(resposta.pagina).toEqual({ total: 2, devolvidos: 2 });
    }),
  );

  it.effect("com ppc: as ocorrências, com trecho, regra, dispositivo, link e fonte", () =>
    Effect.gen(function* () {
      const { resposta, texto } = yield* chamar(
        citacoesDaNorma,
        { id: "br/cne-cp/res/2021/1", ppc: `ppc:${PPC_ENFERMAGEM}` },
        contexto(),
        TETO_CITACOES,
      );
      expect(resposta.dados.ppcs).toHaveLength(1);
      expect(resposta.dados.ppcs[0]!.ocorrencias).toEqual([
        {
          linha: 213,
          trecho: "Resolução nº 1/2021, art. 20",
          regra: "orgao-no-documento",
          confianca: 0.85,
          dispositivo: "br/cne-cp/res/2021/1#art20",
          link: "ifpr://norma/br/cne-cp/res/2021/1#art20",
          fonte: {
            path: `base-conhecimento/institucional/ifpr/ppcs/${PPC_ENFERMAGEM}.md`,
            linha_inicio: 213,
            linha_fim: 213,
          },
        },
        {
          linha: 661,
          trecho: "Resolução CNE/CP nº 1/2021",
          regra: "estrutural",
          confianca: 0.98,
          dispositivo: null,
          link: "ifpr://norma/br/cne-cp/res/2021/1",
          fonte: {
            path: `base-conhecimento/institucional/ifpr/ppcs/${PPC_ENFERMAGEM}.md`,
            linha_inicio: 661,
            linha_fim: 661,
          },
        },
      ]);
      expect(texto).toContain("> Resolução nº 1/2021, art. 20");
      expect(texto).toContain(`fonte: \`base-conhecimento/institucional/ifpr/ppcs/${PPC_ENFERMAGEM}.md:661-661\``);
    }),
  );

  it.effect("dispositivo, confiança mínima e filtros", () =>
    Effect.gen(function* () {
      const ctx = contexto();
      const art20 = (yield* resp(citacoesDaNorma, { id: "br/cne-cp/res/2021/1#art20" }, ctx)).resposta;
      expect(art20.dados.id).toBe("br/cne-cp/res/2021/1#art20");
      expect(art20.dados.ppcs.map((p) => p.ppc)).toEqual([PPC_ENFERMAGEM]);
      const confiaveis = (yield* resp(citacoesDaNorma, { id: "br/cne-cp/res/2021/1", confianca_min: 0.9 }, ctx))
        .resposta;
      expect(confiaveis.dados.total_ocorrencias).toBe(2);
      expect(confiaveis.avisos).toEqual([]);
      const foz = (yield* resp(citacoesDaNorma, { id: "br/lei/1996/9394", campus: "foz-do-iguacu" }, ctx)).resposta;
      expect(foz.dados.ppcs.map((p) => p.ppc)).toEqual([PPC_FISICA]);
      const nenhum = (yield* resp(citacoesDaNorma, { id: "br/lei/1996/9394", nivel: "pós-graduação" }, ctx)).resposta;
      expect(nenhum.dados.ppcs).toEqual([]);
      expect(nenhum.avisos.map((a) => a.tipo)).toEqual(["nao-encontrado"]);
    }),
  );

  it.effect("norma fora da base: erro com a dica", () =>
    Effect.gen(function* () {
      expect(yield* erro(citacoesDaNorma, { id: "br/lei/2099/1" }, contexto())).toContain("buscar_norma");
    }),
  );

  it.effect("paginação de um em um: todos os PPCs, sem repetição", () =>
    Effect.gen(function* () {
      const paginas = yield* todasAsPaginas(
        citacoesDaNorma,
        { id: "br/cne-cp/res/2021/1", limite: 1 },
        contexto(),
        TETO_CITACOES,
        (d) => d.ppcs.map((p) => p.ppc),
      );
      expect(paginas).toEqual([[PPC_ENFERMAGEM], [PPC_INFORMATICA]]);
    }),
  );
});

describe("impacto_da_norma", () => {
  it.effect("sucessoras, transições, relações, normas que citam, PPCs e fichas; sucessora aguardando publicação", () =>
    Effect.gen(function* () {
      const { resposta, texto } = yield* chamar(
        impactoDaNorma,
        { id: "br/cne-cp/res/2021/1" },
        contexto(),
        TETO_IMPACTO,
      );
      const d = resposta.dados;
      // a 2/2026 aguarda publicação: a 1/2021 segue vigente, e a transição ainda não começou
      expect(d.status).toBe("vigente");
      expect(d.sucessoras).toEqual(["br/cne-cp/res/2026/2"]);
      expect(d.transicoes).toEqual([
        {
          id: "dcnept-2026-art71",
          regra:
            "Período de transição de até dois anos, a partir da vigência da Res. CNE/CP nº 2/2026, para a adequação dos cursos.",
          situacao_na_data: "a-iniciar",
          link: "ifpr://norma/br/cne-cp/res/2026/2#art71",
        },
      ]);
      expect(d.relacoes).toEqual([
        {
          tipo: "revoga",
          origem: "br/cne-cp/res/2026/2",
          operador: "#art74-ii",
          alvo: "br/cne-cp/res/2021/1",
          alvo_dispositivo: null,
          alcance: null,
          efeito_de: "vigencia-da-origem",
          evidencia: {
            em: "br/cne-cp/res/2026/2#art74-ii",
            trecho: "a Resolução CNE/CP nº 1, de 5 de janeiro de 2021",
          },
          confirmado_em: "2026-11-13",
          nota: null,
        },
      ]);
      expect(d.normas_que_citam).toEqual([
        {
          id: "br/cne-cp/res/2026/2",
          titulo: "Resolução CNE/CP nº 2/2026",
          dispositivos: ["#art71-parunico"],
          link: "ifpr://norma/br/cne-cp/res/2026/2",
        },
      ]);
      expect(d.ppcs.total).toBe(2);
      expect(d.ppcs.amostra.map((p) => p.ppc)).toEqual([PPC_ENFERMAGEM, PPC_INFORMATICA]);
      // os critérios da revisão de PPC não são base: vêm de `criterios_revisao_ppc`
      expect(Object.keys(d)).not.toContain("fichas");
      expect(texto).not.toContain("progressao-formativa");
      expect(resposta.avisos).toEqual([]);
      expect(texto).toContain("norma revogada não é inaplicável");
      // a sucessora, ainda não vigente, vem com o aviso
      const sucessora = yield* chamar(impactoDaNorma, { id: "br/cne-cp/res/2026/2" }, contexto(), TETO_IMPACTO);
      expect(sucessora.resposta.dados.status).toBe("ainda-nao-vigente");
      expect(sucessora.resposta.avisos.map((a) => a.tipo)).toEqual(["ainda-nao-vigente"]);
    }),
  );

  it.effect("norma vigente sem citantes nem pendências", () =>
    Effect.gen(function* () {
      const { resposta } = yield* chamar(impactoDaNorma, { id: "br/lei/1996/9394" }, contexto(), TETO_IMPACTO);
      expect(resposta.dados.status).toBe("vigente");
      expect(resposta.dados.ppcs.total).toBe(2);
      expect(resposta.avisos).toEqual([]);
    }),
  );
});

describe("adequacao_art71", () => {
  // o alcance do art. 71 e a cadeia de DCN vêm da regência: a fixture dos PPCs com ela
  const comRegencia = () => criarBancoFixtureRegencia();

  it.effect("sem filtros: só os totais, por indicador e pela DCN mais recente citada", () =>
    Effect.gen(function* () {
      const { resposta, texto } = yield* chamar(adequacaoArt71, {}, comRegencia(), TETO_ADEQUACAO);
      expect(resposta.dados.cursos).toEqual([]);
      expect(resposta.dados.totais).toEqual({
        "cita-cne-cp-2-2026": 0,
        "cita-so-antecessora": 3,
        "nao-cita-dcn": 0,
        "sem-ppc-convertido": 1,
      });
      expect(resposta.dados.por_dcn).toEqual([
        { id: DCN_2021, titulo: "Resolução CNE/CP nº 1/2021", cursos: 2 },
        { id: DCN_TECNOLOGIA_2002, titulo: "Resolução CNE/CP nº 3/2002", cursos: 1 },
      ]);
      expect(resposta.pagina).toBeUndefined();
      expect(texto).toContain("filtre por `campus`, `curso`, `nivel` ou `indicador`");
      expect(texto).toContain(
        "Pela DCN mais recente citada:\n- [Resolução CNE/CP nº 1/2021](ifpr://norma/br/cne-cp/res/2021/1): 2",
      );
    }),
  );

  it.effect("sem regência, o art. 71 não alcança curso nenhum", () =>
    Effect.gen(function* () {
      const { resposta } = yield* chamar(adequacaoArt71, { campus: "curitiba" }, contexto(), TETO_ADEQUACAO);
      expect(resposta.dados.cursos).toEqual([]);
      expect(resposta.avisos.map((a) => a.tipo)).toEqual(["nao-encontrado"]);
    }),
  );

  it.effect("filtros por campus, curso (ID ou slug), nível e indicador", () =>
    Effect.gen(function* () {
      const ctx = comRegencia();
      const curitiba = (yield* resp(adequacaoArt71, { campus: "curitiba" }, ctx)).resposta.dados;
      expect(curitiba.cursos.map((c) => c.curso)).toEqual([
        `curso:${CURSO_ENFERMAGEM}`,
        `curso:${CURSO_INFORMATICA}`,
        `curso:${CURSO_TECNOLOGIA}`,
      ]);
      expect(curitiba.cursos[0]).toEqual({
        curso: `curso:${CURSO_ENFERMAGEM}`,
        nome: "Técnico em Enfermagem",
        campus: "curitiba",
        nivel: "médio",
        forma_oferta: "subsequente",
        ppc_ano: 2023,
        alcance: { tipo: "rege", condicoes: [], campos_faltando: [] },
        cadeia: ["br/cne-cp/res/2026/2", DCN_2021],
        indicador: "cita-so-antecessora",
        dcn_mais_recente: DCN_2021,
        dcn_citadas: [
          {
            id: DCN_2021,
            titulo: "Resolução CNE/CP nº 1/2021",
            linhas: [213, 661],
            regras: ["estrutural", "orgao-no-documento"],
          },
        ],
        link: `ifpr://curso/${CURSO_ENFERMAGEM}`,
      });
      // a tecnologia segue a cadeia dela: a 3/2002, que a 1/2021 revogou
      expect(curitiba.cursos[2]).toMatchObject({
        nivel: "superior",
        cadeia: ["br/cne-cp/res/2026/2", DCN_2021, DCN_TECNOLOGIA_2002],
        indicador: "cita-so-antecessora",
        dcn_mais_recente: DCN_TECNOLOGIA_2002,
      });
      expect(curitiba.totais["cita-so-antecessora"]).toBe(3);
      for (const curso of [CURSO_INFORMATICA, `curso:${CURSO_INFORMATICA}`, "tecnico-em-informatica"]) {
        expect((yield* resp(adequacaoArt71, { curso }, ctx)).resposta.dados.cursos.map((c) => c.curso)).toEqual([
          `curso:${CURSO_INFORMATICA}`,
        ]);
      }
      const superior = (yield* resp(adequacaoArt71, { nivel: "superior" }, ctx)).resposta.dados;
      expect(superior.cursos.map((c) => c.curso)).toEqual([`curso:${CURSO_TECNOLOGIA}`]);
      expect(superior.por_dcn).toEqual([{ id: DCN_TECNOLOGIA_2002, titulo: "Resolução CNE/CP nº 3/2002", cursos: 1 }]);
      const semPpc = (yield* resp(adequacaoArt71, { indicador: "sem-ppc-convertido" }, ctx)).resposta.dados;
      expect(semPpc.cursos.map((c) => c.curso)).toEqual(["curso:foz-do-iguacu/tecnico-em-aquicultura"]);
      const nada = (yield* resp(adequacaoArt71, { campus: "irati" }, ctx)).resposta;
      expect(nada.avisos.map((a) => a.tipo)).toEqual(["nao-encontrado"]);
    }),
  );

  it.effect("paginação completa", () =>
    Effect.gen(function* () {
      const paginas = yield* todasAsPaginas(
        adequacaoArt71,
        { nivel: "médio", indicador: "cita-so-antecessora", limite: 1 },
        criarBancoFixtureRegencia(),
        TETO_ADEQUACAO,
        (d) => d.cursos.map((c) => c.curso),
      );
      expect(paginas.flat()).toEqual([`curso:${CURSO_ENFERMAGEM}`, `curso:${CURSO_INFORMATICA}`]);
    }),
  );
});

describe("buscar_secoes", () => {
  it.effect("trechos literais com linha, fonte, link e ID para ler_secao", () =>
    Effect.gen(function* () {
      const { resposta, texto } = yield* chamar(
        buscarSecoes,
        { consulta: "estágio obrigatório", campus: "curitiba", nivel: "médio" },
        contexto(),
        TETO_BUSCAR_SECOES,
      );
      const r = resposta.dados.resultados.find((x) => x.id === `${PPC_INFORMATICA}#estagio_praticas-1`)!;
      expect(r).toMatchObject({
        ppc: `ppc:${PPC_INFORMATICA}`,
        curso: "Técnico em Informática",
        campus: "Curitiba",
        tipo: "estagio_praticas",
        cnct_id: "cnct:tecnico-em-informatica",
        trecho: [{ linha: 152, texto: "O estágio obrigatório tem 120 horas." }],
        fonte: {
          path: `base-conhecimento/institucional/ifpr/ppcs/${PPC_INFORMATICA}.md`,
          linha_inicio: 150,
          linha_fim: 152,
        },
        link: `ifpr://ppc/${PPC_INFORMATICA}#estagio_praticas-1`,
      });
      expect(r.texto).toBeUndefined();
      expect(texto).toContain("> O estágio obrigatório tem 120 horas.");
      expect(texto).toContain("não norma");
    }),
  );

  it.effect("filtros de tipo, cnct e ppc; tipo desconhecido é erro", () =>
    Effect.gen(function* () {
      const ctx = contexto();
      const porTipo = (yield* resp(buscarSecoes, { consulta: "avaliação", tipo: ["avaliacao"] }, ctx)).resposta.dados;
      expect(porTipo.resultados.every((r) => r.tipo === "avaliacao")).toBe(true);
      expect(porTipo.resultados.map((r) => r.ppc)).toContain(`ppc:${PPC_FISICA}`);
      const porCnct = (yield* resp(buscarSecoes, { consulta: "estágio", cnct: "cnct:tecnico-em-informatica" }, ctx))
        .resposta;
      expect(porCnct.dados.resultados.map((r) => r.ppc)).toEqual([`ppc:${PPC_INFORMATICA}`]);
      const porPpc = (yield* resp(buscarSecoes, { consulta: "estágio", ppc: `ifpr://ppc/${PPC_ENFERMAGEM}` }, ctx))
        .resposta;
      expect(porPpc.dados.resultados.every((r) => r.ppc === `ppc:${PPC_ENFERMAGEM}`)).toBe(true);
      expect(yield* erro(buscarSecoes, { consulta: "estágio", tipo: ["estagio"] }, ctx)).toContain(
        "tipo de seção desconhecido: estagio",
      );
      const nada = (yield* resp(buscarSecoes, { consulta: "astronomia" }, ctx)).resposta;
      expect(nada.avisos.map((a) => a.tipo)).toEqual(["nao-encontrado"]);
    }),
  );

  it.effect("integral: texto inteiro, no máximo 5 seções, texto para a IA cortado no teto", () =>
    Effect.gen(function* () {
      const ctx = contexto();
      const { resposta, texto } = yield* chamar(
        buscarSecoes,
        { consulta: "estágio", integral: true, limite: 10 },
        ctx,
        30000,
      );
      expect(resposta.dados.resultados.length).toBeLessThanOrEqual(MAX_INTEGRAL);
      expect(resposta.avisos.map((a) => a.tipo)).toEqual(["resultado-resumido"]);
      const longa = resposta.dados.resultados.find((r) => r.id === SECAO_LONGA)!;
      expect(longa.texto!.split("\n")).toHaveLength(LINHAS_SECAO_LONGA);
      expect(texto).toContain("leia o resto com ler_secao");
    }),
  );
});

describe("ler_secao", () => {
  it.effect("seção pelo ID ou pelo link, com as vizinhas", () =>
    Effect.gen(function* () {
      const ctx = contexto();
      const pelo = (id: string) => chamar(lerSecao, { id }, ctx, TETO_LER_SECAO);
      const a = yield* pelo(`${PPC_ENFERMAGEM}#avaliacao-1`);
      expect(a.resposta.dados).toEqual({
        secao: {
          id: `${PPC_ENFERMAGEM}#avaliacao-1`,
          ppc: `ppc:${PPC_ENFERMAGEM}`,
          curso: "Técnico em Enfermagem",
          tipo: "avaliacao",
          titulo: "avaliacao-1",
          texto: "Texto da seção avaliacao-1.",
          fonte: {
            path: `base-conhecimento/institucional/ifpr/ppcs/${PPC_ENFERMAGEM}.md`,
            linha_inicio: 120,
            linha_fim: 130,
          },
          link: `ifpr://ppc/${PPC_ENFERMAGEM}#avaliacao-1`,
        },
        anterior: null,
        proxima: `${PPC_ENFERMAGEM}#estagio-1`,
      });
      expect(a.resposta.pagina).toBeUndefined();
      expect(a.texto).toContain("> Texto da seção avaliacao-1.");
      expect((yield* pelo(`ifpr://ppc/${PPC_ENFERMAGEM}#avaliacao-1`)).resposta).toEqual(a.resposta);
      expect((yield* pelo(`ppc:${PPC_ENFERMAGEM}#avaliacao-1`)).resposta).toEqual(a.resposta);
      expect((yield* pelo(`${PPC_ENFERMAGEM}#estagio-2`)).resposta.dados).toMatchObject({
        anterior: `${PPC_ENFERMAGEM}#estagio-1`,
        proxima: SECAO_LONGA,
      });
    }),
  );

  it.effect("seção inexistente ou link de outro tipo: erro", () =>
    Effect.gen(function* () {
      const ctx = contexto();
      expect(yield* erro(lerSecao, { id: `${PPC_ENFERMAGEM}#nao-existe` }, ctx)).toContain("seção não encontrada");
      expect(yield* erro(lerSecao, { id: "ifpr://curso/curitiba/tecnico-em-enfermagem" }, ctx)).toContain(
        "esperava um link ifpr://ppc/",
      );
    }),
  );

  it.effect("seção longa: páginas de linhas inteiras, contínuas, que remontam o texto", () =>
    Effect.gen(function* () {
      const ctx = contexto();
      const paginas: { texto: string; linha_inicio: number; linha_fim: number }[] = [];
      let cursor: string | undefined;
      do {
        const { resposta } = yield* chamar(
          lerSecao,
          { id: SECAO_LONGA, ...(cursor ? { cursor } : {}) },
          ctx,
          TETO_LER_SECAO,
        );
        const s = resposta.dados.secao;
        paginas.push({ texto: s.texto, linha_inicio: s.fonte.linha_inicio, linha_fim: s.fonte.linha_fim });
        expect(resposta.pagina!.total).toBe(LINHAS_SECAO_LONGA);
        cursor = resposta.pagina!.cursor;
      } while (cursor);
      expect(paginas.length).toBeGreaterThan(1);
      const completo = (yield* chamar(
        buscarSecoes,
        { consulta: "anexo plano", integral: true, ppc: PPC_ENFERMAGEM, limite: 1 },
        ctx,
        30000,
      )).resposta.dados.resultados[0]!.texto!;
      expect(paginas.map((p) => p.texto).join("\n")).toBe(completo);
      expect(paginas[0]!.linha_inicio).toBe(1002);
      for (let i = 1; i < paginas.length; i += 1) expect(paginas[i]!.linha_inicio).toBe(paginas[i - 1]!.linha_fim + 1);
      expect(paginas.at(-1)!.linha_fim).toBe(1001 + LINHAS_SECAO_LONGA);
    }),
  );
});

describe("listar_cursos", () => {
  it.effect("linha compacta por curso, com CNCT, PPC e turnos", () =>
    Effect.gen(function* () {
      const { resposta, texto } = yield* chamar(listarCursos, { campus: "curitiba" }, contexto(), TETO_LISTAR_CURSOS);
      expect(resposta.dados.cursos).toEqual([
        {
          id: `curso:${CURSO_ENFERMAGEM}`,
          nome: "Técnico em Enfermagem",
          campus: { id: "curitiba", nome: "Curitiba" },
          nivel: "médio",
          forma_oferta: "subsequente",
          modalidade: "presencial",
          situacao: "ativo",
          cnct: { id: "cnct:tecnico-em-enfermagem", nome: "Técnico em Enfermagem", eixo: "Ambiente e Saúde" },
          ppc: { id: `ppc:${PPC_ENFERMAGEM}`, ano: 2023 },
          suap: { id: 151, codigo: "CTB008" },
          turnos: ["matutino"],
          link: `ifpr://curso/${CURSO_ENFERMAGEM}`,
        },
        {
          id: `curso:${CURSO_INFORMATICA}`,
          nome: "Técnico em Informática",
          campus: { id: "curitiba", nome: "Curitiba" },
          nivel: "médio",
          forma_oferta: "integrado",
          modalidade: "presencial",
          situacao: "ativo",
          cnct: { id: "cnct:tecnico-em-informatica", nome: "Técnico em Informática", eixo: "Informação e Comunicação" },
          ppc: { id: `ppc:${PPC_INFORMATICA}`, ano: 2022 },
          suap: null,
          turnos: ["noturno"],
          link: `ifpr://curso/${CURSO_INFORMATICA}`,
        },
      ]);
      expect(texto).toContain("ficha_curso");
    }),
  );

  it.effect("filtros de eixo, turno, processo e nível", () =>
    Effect.gen(function* () {
      const ctx = contexto();
      const ids = (args: Record<string, unknown>) =>
        Effect.map(resp(listarCursos, args, ctx), (r) => r.resposta.dados.cursos.map((c) => c.id));
      expect(yield* ids({ eixo: "Informação e Comunicação" })).toEqual([`curso:${CURSO_INFORMATICA}`]);
      expect(yield* ids({ turno: "matutino" })).toEqual([`curso:${CURSO_ENFERMAGEM}`]);
      expect(yield* ids({ processo: "processo-seletivo-2025" })).toEqual([`curso:${CURSO_ENFERMAGEM}`]);
      expect(yield* ids({ nivel: "superior" })).toEqual([`curso:${CURSO_FISICA}`]);
      expect(yield* ids({ cnct: "tecnico-em-enfermagem" })).toEqual([`curso:${CURSO_ENFERMAGEM}`]);
      expect((yield* resp(listarCursos, { campus: "irati" }, ctx)).resposta.avisos.map((a) => a.tipo)).toEqual([
        "nao-encontrado",
      ]);
    }),
  );

  it.effect("paginação de um em um: todos os cursos, sem repetição", () =>
    Effect.gen(function* () {
      const paginas = yield* todasAsPaginas(listarCursos, { limite: 1 }, contexto(), TETO_LISTAR_CURSOS, (d) =>
        d.cursos.map((c) => c.id),
      );
      const ids = paginas.flat();
      expect(paginas.every((p) => p.length === 1)).toBe(true);
      expect(new Set(ids).size).toBe(ids.length);
      expect(ids).toEqual([
        `curso:${CURSO_ENFERMAGEM}`,
        `curso:${CURSO_INFORMATICA}`,
        "curso:foz-do-iguacu/licenciatura-em-fisica",
        "curso:foz-do-iguacu/tecnico-em-aquicultura",
      ]);
    }),
  );
});

describe("fatos_ppc", () => {
  it.effect("fatos com status, trecho e fonte; SUAP e cruzamento; aviso fato-extraido sempre", () =>
    Effect.gen(function* () {
      const { resposta, texto } = yield* chamar(fatosPpc, { ppc: PPC_ENFERMAGEM }, contexto(), TETO_FATOS);
      expect(resposta.avisos.map((a) => a.tipo)).toEqual(["fato-extraido"]);
      const p = resposta.dados.ppcs[0]!;
      expect(p.fatos[0]).toEqual({
        fato: "carga_horaria_total_h",
        valor: "1600",
        valor_num: 1600,
        unidade: "hora-relogio",
        status_curadoria: "extraido",
        revisor: null,
        revisado_em: null,
        regra: "rotulo-corpo",
        trecho_fonte: "Carga horária total em hora relógio: 1.600 horas",
        fonte: {
          path: `base-conhecimento/institucional/ifpr/ppcs/${PPC_ENFERMAGEM}.md`,
          linha_inicio: 122,
          linha_fim: 122,
        },
      });
      expect(p.suap?.matrizes.map((m) => m.matriz_id)).toEqual([538]);
      expect(p.cruzamento.map((c) => [c.aspecto, c.resultado])).toEqual([
        ["carga_horaria", "confere"],
        ["estagio", "diverge"],
      ]);
      expect(resposta.dados.totais).toBeUndefined();
      expect(texto).toContain("status `extraido`");
      expect(texto).toContain("> Carga horária total em hora relógio: 1.600 horas");
      expect(texto).toContain(`fonte: \`base-conhecimento/institucional/ifpr/ppcs/${PPC_ENFERMAGEM}.md:122-122\``);
    }),
  );

  it.effect("divergências: só as linhas divergentes, com os totais; filtros de campus e nível", () =>
    Effect.gen(function* () {
      const ctx = contexto();
      const div = (yield* resp(fatosPpc, { divergencias: true }, ctx)).resposta.dados;
      expect(div.ppcs.map((p) => [p.ppc, p.cruzamento.map((c) => c.aspecto)])).toEqual([
        [`ppc:${PPC_ENFERMAGEM}`, ["estagio"]],
      ]);
      expect(div.totais).toEqual({
        carga_horaria: { confere: 1, "sem-fato-ppc": 1 },
        estagio: { diverge: 1 },
      });
      expect((yield* resp(fatosPpc, { campus: "foz-do-iguacu" }, ctx)).resposta.dados.ppcs.map((p) => p.ppc)).toEqual([
        `ppc:${PPC_FISICA}`,
      ]);
      expect((yield* resp(fatosPpc, { nivel: "superior" }, ctx)).resposta.dados.ppcs.map((p) => p.ppc)).toEqual([
        `ppc:${PPC_FISICA}`,
      ]);
      const nada = (yield* resp(fatosPpc, { ppc: "curitiba/nao-existe" }, ctx)).resposta;
      expect(nada.avisos.map((a) => a.tipo)).toEqual(["fato-extraido", "nao-encontrado"]);
    }),
  );

  it.effect("paginação completa", () =>
    Effect.gen(function* () {
      const paginas = yield* todasAsPaginas(fatosPpc, { limite: 1 }, contexto(), TETO_FATOS, (d) =>
        d.ppcs.map((p) => p.ppc),
      );
      expect(paginas.flat()).toEqual([`ppc:${PPC_ENFERMAGEM}`, `ppc:${PPC_INFORMATICA}`, `ppc:${PPC_FISICA}`].sort());
    }),
  );
});

describe("ficha_curso", () => {
  it.effect("composta: as mesmas respostas de listar_cursos, fatos_ppc, citacoes_da_norma e adequacao_art71", () =>
    Effect.gen(function* () {
      const ctx = criarBancoFixtureRegencia();
      const { resposta, texto } = yield* chamar(
        fichaCurso,
        { curso: `curso:${CURSO_ENFERMAGEM}` },
        ctx,
        TETO_FICHA_CURSO,
      );
      const d = resposta.dados;
      expect(d.curso).toEqual({
        id: `curso:${CURSO_ENFERMAGEM}`,
        nome: "Técnico em Enfermagem",
        nivel: "médio",
        forma_oferta: "subsequente",
        modalidade: "presencial",
        situacao: "ativo",
        link: `ifpr://curso/${CURSO_ENFERMAGEM}`,
      });
      expect(d.campus).toEqual({ id: "curitiba", nome: "Curitiba", link: "ifpr://campus/curitiba" });
      expect(d.cnct).toEqual({
        id: "cnct:tecnico-em-enfermagem",
        nome: "Técnico em Enfermagem",
        eixo: "Ambiente e Saúde",
        carga_horaria_minima: 1200,
        link: "ifpr://cnct/tecnico-em-enfermagem",
      });
      expect(d.suap).toEqual({
        id: 151,
        codigo: "CTB008",
        vagas: null,
        situacao: "Única ativa",
        carga_horaria_comum_h: null,
        coletado_em: null,
        matrizes: [
          {
            matriz_id: 538,
            descricao: "TÉCNICO EM ENFERMAGEM SUBSEQUENTE - 2024 CURITIBA",
            ano: 2024,
            ch_exibida_h: 1600,
            estagio_exigido: false,
            ch_estagio_h: null,
            url: null,
          },
        ],
      });
      expect(d.ppc?.secoes.map((s) => s.id)).toEqual([
        `${PPC_ENFERMAGEM}#avaliacao-1`,
        `${PPC_ENFERMAGEM}#estagio-1`,
        `${PPC_ENFERMAGEM}#estagio-2`,
        SECAO_LONGA,
      ]);
      expect(d.ofertas).toEqual([
        { processo: "processo-seletivo-2026", turno: "matutino", vagas: 30 },
        { processo: "processo-seletivo-2025", turno: "matutino", vagas: 30 },
      ]);
      // fatos: os de fatos_ppc
      expect(d.fatos).toEqual((yield* resp(fatosPpc, { ppc: PPC_ENFERMAGEM }, ctx)).resposta.dados.ppcs[0]!);
      // normas citadas: cada contagem é o total de citacoes_da_norma para o PPC
      expect(d.normas_citadas.map((n) => [n.id, n.ocorrencias])).toEqual([
        ["br/cne-cp/res/2021/1", 2],
        ["br/lei/1996/9394", 1],
      ]);
      for (const n of d.normas_citadas) {
        const c = (yield* resp(citacoesDaNorma, { id: n.id, ppc: PPC_ENFERMAGEM }, ctx)).resposta.dados;
        expect(c.total_ocorrencias).toBe(n.ocorrencias);
        expect(n.status_vigencia).toBe(c.norma.status_vigencia);
      }
      // adequação: o indicador de adequacao_art71, com a DCN mais recente citada
      expect((yield* resp(adequacaoArt71, { curso: CURSO_ENFERMAGEM }, ctx)).resposta.dados.cursos[0]!.indicador).toBe(
        "cita-so-antecessora",
      );
      expect(d.adequacao_art71).toEqual({
        indicador: "cita-so-antecessora",
        dcn_mais_recente: { id: DCN_2021, titulo: "Resolução CNE/CP nº 1/2021" },
      });
      expect(d.transicoes_aplicaveis.map((t) => t.id)).toEqual(["dcnept-2026-art71"]);
      expect(resposta.avisos.map((a) => a.tipo)).toEqual(["fato-extraido", "citacao-baixa-confianca"]);
      expect(texto).toContain("## [Técnico em Enfermagem](ifpr://curso/curitiba/tecnico-em-enfermagem)");
      expect(texto).toContain("`#estagio-1` estagio-1 [estagio_praticas]");
      expect(texto).toContain("\n\nSUAP: 151, código CTB008.\n\n");
    }),
  );

  it.effect("curso sem PPC convertido e curso superior (fora do art. 71)", () =>
    Effect.gen(function* () {
      const ctx = criarBancoFixtureRegencia();
      const semPpc = (yield* resp(fichaCurso, { curso: "ifpr://curso/foz-do-iguacu/tecnico-em-aquicultura" }, ctx))
        .resposta;
      expect(semPpc.dados).toMatchObject({
        ppc: null,
        fatos: null,
        normas_citadas: [],
        adequacao_art71: { indicador: "sem-ppc-convertido", dcn_mais_recente: null },
      });
      expect(semPpc.avisos).toEqual([]);
      const fisica = (yield* resp(fichaCurso, { curso: CURSO_FISICA }, ctx)).resposta.dados;
      expect(fisica.adequacao_art71).toBeNull();
      // a tecnologia também tem o prazo do art. 71, com a DCN da cadeia dela
      const tecnologia = yield* resp(fichaCurso, { curso: CURSO_TECNOLOGIA }, ctx);
      expect(tecnologia.resposta.dados.adequacao_art71).toEqual({
        indicador: "cita-so-antecessora",
        dcn_mais_recente: { id: DCN_TECNOLOGIA_2002, titulo: "Resolução CNE/CP nº 3/2002" },
      });
      expect(tecnologia.texto).toContain(
        "**cita só DCN anterior à Res. CNE/CP nº 2/2026** (a mais recente citada: [Resolução CNE/CP nº 3/2002](ifpr://norma/br/cne-cp/res/2002/3)).",
      );
      expect(fisica.cnct).toBeNull();
      expect(fisica.suap).toBeNull();
      expect(fisica.fatos?.suap).toEqual({
        codigo: null,
        situacao: null,
        carga_horaria_comum_h: null,
        coletado_em: null,
        matrizes: [],
      });
    }),
  );

  it.effect("curso inexistente: erro com a dica", () =>
    Effect.gen(function* () {
      expect(yield* erro(fichaCurso, { curso: "curitiba/nao-existe" }, contexto())).toContain("listar_cursos");
      expect(yield* erro(fichaCurso, { curso: "curitiba" }, contexto())).toContain('esperava "campus/curso"');
    }),
  );
});

describe("pelo protocolo MCP: o SDK valida a saída no outputSchema", () => {
  it.effect("cada caso volta sem erro, com structuredContent igual à chamada direta", () =>
    Effect.gen(function* () {
      const ctx = contexto();
      const cliente = yield* conectarEmMemoria(ctx);
      for (const [f, args] of CASOS) {
        const r = yield* Effect.promise(() =>
          cliente.callTool({ name: f.nome, arguments: args as Record<string, unknown> }),
        );
        expect(r.isError).toBeFalsy();
        // a chamada direta passa pelo JSON, como a resposta no HTTP: `-0` (pontuação arredondada
        // da busca de seções) vira `0` no fio, e o `toEqual` distingue os dois
        const direta = (yield* resp(f, args, ctx)).resposta;
        expect(r.structuredContent).toEqual(JSON.parse(JSON.stringify(direta)));
      }
      const erro = yield* Effect.promise(() =>
        cliente.callTool({ name: "ler_secao", arguments: { id: `${PPC_ENFERMAGEM}#nao-existe` } }),
      );
      expect(erro.isError).toBe(true);
      expect((erro.content as { text: string }[])[0]!.text).toContain("seção não encontrada");
    }).pipe(Effect.scoped),
  );
});

describe("PPCs substituídos", () => {
  it.effect("ficam fora das consultas por padrão; incluir_substituidos e o ID da versão os trazem", () =>
    Effect.gen(function* () {
      const ctx = contexto();
      const citam = (args: object) =>
        Effect.map(resp(citacoesDaNorma, { id: "br/cne-cp/res/2021/1", ...args }, ctx), (r) =>
          r.resposta.dados.ppcs.map((p) => [p.ppc, p.substituido_por ?? null]),
        );
      expect(yield* citam({})).toEqual([
        [PPC_ENFERMAGEM, null],
        [PPC_INFORMATICA, null],
      ]);
      expect(yield* citam({ incluir_substituidos: true })).toEqual([
        [PPC_ENFERMAGEM_ANTERIOR, PPC_ENFERMAGEM],
        [PPC_ENFERMAGEM, null],
        [PPC_INFORMATICA, null],
      ]);
      // pela versão, o substituído entra mesmo sem a opção; pelo curso, vale o vigente
      expect(yield* citam({ ppc: PPC_ENFERMAGEM_ANTERIOR })).toEqual([[PPC_ENFERMAGEM_ANTERIOR, PPC_ENFERMAGEM]]);
      expect(yield* citam({ ppc: CURSO_ENFERMAGEM })).toEqual([[PPC_ENFERMAGEM, null]]);

      const secoes = (args: object) =>
        Effect.map(resp(buscarSecoes, { consulta: "estágio obrigatório", ...args }, ctx), (r) =>
          r.resposta.dados.resultados.map((s) => s.id),
        );
      expect(yield* secoes({})).not.toContain(`${PPC_ENFERMAGEM_ANTERIOR}#estagio_praticas-1`);
      expect(yield* secoes({ incluir_substituidos: true })).toContain(`${PPC_ENFERMAGEM_ANTERIOR}#estagio_praticas-1`);

      const impacto = (yield* resp(impactoDaNorma, { id: "br/cne-cp/res/2021/1", incluir_substituidos: true }, ctx))
        .resposta.dados.ppcs;
      expect(impacto.total).toBe(3);
    }),
  );

  it.effect("ficha_curso lista as versões anteriores; ler_secao sem versão abre o vigente", () =>
    Effect.gen(function* () {
      const ctx = contexto();
      const { resposta, texto } = yield* chamar(fichaCurso, { curso: CURSO_ENFERMAGEM }, ctx, TETO_FICHA_CURSO);
      expect(resposta.dados.ppcs_substituidos).toEqual([
        {
          id: `ppc:${PPC_ENFERMAGEM_ANTERIOR}`,
          versao: "2018",
          ano: 2018,
          substituido_por: PPC_ENFERMAGEM,
          link: `ifpr://ppc/${PPC_ENFERMAGEM_ANTERIOR}`,
        },
      ]);
      expect(texto).toContain("PPCs anteriores (substituídos, ficam na base)");
      const vigente = (yield* resp(lerSecao, { id: `${CURSO_ENFERMAGEM}#avaliacao-1` }, ctx)).resposta.dados.secao;
      expect(vigente.id).toBe(`${PPC_ENFERMAGEM}#avaliacao-1`);
    }),
  );
});
