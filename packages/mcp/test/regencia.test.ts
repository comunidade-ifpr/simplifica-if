/**
 * As normas que regem o curso na `ficha_curso` (a regência do banco), sobre a fixture da regência
 * (`fixture-regencia.ts`), na data de referência da fixture (13/11/2026: a Res. CNE/CP nº 2/2026
 * aguarda publicação, e a 1/2021 está em vigor): o técnico que cita só a norma revogada do IFPR, a
 * tecnologia que cita só a diretriz revogada, o FIC (com a nota da regra), o curso sem PPC, o mestrado
 * com condição, e a transição de uma norma citada que não alcança o curso.
 */
import { afterEach, describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import { fichaCurso, TETO_FICHA_CURSO } from "../src/ferramentas/ficha-curso.ts";
import { camadaFerramentas, responder, saidaValida } from "./apoio.ts";
import { limparTemporarios } from "./fixture.ts";
import {
  criarBancoFixtureRegencia,
  CURSO_FIC,
  CURSO_INFORMATICA,
  CURSO_MESTRADO,
  CURSO_TECNOLOGIA,
  DCN_2021,
  DCN_2026,
  DCN_TECNOLOGIA_2002,
  NOTA_FIC,
  ODP_2011,
  ODP_2024,
} from "./fixture-regencia.ts";

afterEach(limparTemporarios);

const ficha = (curso: string) =>
  Effect.gen(function* () {
    const r = yield* responder(fichaCurso, { curso }).pipe(
      Effect.provide(camadaFerramentas(criarBancoFixtureRegencia())),
    );
    expect(saidaValida(fichaCurso, r.resposta)).toBe(true);
    expect(r.texto.length).toBeLessThanOrEqual(TETO_FICHA_CURSO);
    return { dados: r.resposta.dados, texto: r.texto };
  });

/** As normas que regem, só o que distingue cada uma: ID, situação, o que o PPC cita e as anteriores citadas. */
const resumo = (
  normas: ReadonlyArray<{
    id: string;
    situacao: string;
    ppc: string;
    antecessoras_citadas: ReadonlyArray<{ id: string }>;
  }>,
) => normas.map((n) => [n.id, n.situacao, n.ppc, n.antecessoras_citadas.map((a) => a.id)]);

describe("ficha_curso: as normas que regem o curso", () => {
  it.effect("técnico que cita só a norma do IFPR revogada: a 190/2024 rege, e o PPC cita só a anterior", () =>
    Effect.gen(function* () {
      const { dados, texto } = yield* ficha(CURSO_INFORMATICA);
      expect(dados.normas_que_regem.em).toBe("2026-11-13");
      // da federal ao IFPR; a 2/2026, que aguarda publicação, ainda não está em vigor
      expect(resumo(dados.normas_que_regem.normas)).toEqual([
        [DCN_2021, "vigente", "cita", []],
        [DCN_2026, "futura", "nao-cita", []],
        [ODP_2024, "vigente", "cita-so-antecessora", [ODP_2011]],
      ]);
      const [, futura, odp] = dados.normas_que_regem.normas;
      expect(futura).toMatchObject({
        esfera: "federal",
        status_vigencia: "ainda-nao-vigente",
        aguardando_publicacao: true,
      });
      expect(futura?.transicoes.map((t) => [t.id, t.situacao_na_data])).toEqual([["dcnept-2026-art71", "a-iniciar"]]);
      expect(odp).toMatchObject({
        esfera: "ifpr",
        condicoes: [],
        alcance_indeterminado: [],
        antecessoras_citadas: [{ id: ODP_2011, status_vigencia: "revogada", link: `ifpr://norma/${ODP_2011}` }],
        regras: [
          { condicao: null, evidencia: { em: `${ODP_2024}#art4`, link: `ifpr://norma/${ODP_2024}#art4` }, nota: null },
        ],
        link: `ifpr://norma/${ODP_2024}`,
      });
      // normas_citadas continua inteira, com as que regem
      expect(dados.normas_citadas.map((n) => n.id)).toEqual([DCN_2021, ODP_2011]);
      // o texto: as que regem antes das citadas, sem repetir as que já disse
      expect(texto.indexOf("Normas que regem o curso")).toBeGreaterThan(-1);
      expect(texto.indexOf("Normas que regem o curso")).toBeLessThan(texto.indexOf("Outras normas que o PPC cita"));
      expect(texto).toContain('"não cita" não é desconformidade');
      expect(texto).toContain(
        `[Resolução CONSUP/IFPR nº 190/2024](ifpr://norma/${ODP_2024}) (ifpr): vigente; o PPC cita só a anterior, [Resolução CONSUP/IFPR nº 54/2011](ifpr://norma/${ODP_2011})`,
      );
      expect(texto).toContain("Outras normas que o PPC cita: nenhuma além das que regem o curso.");
    }),
  );

  it.effect("transição de uma norma citada que não alcança o curso sai de transicoes_aplicaveis", () =>
    Effect.gen(function* () {
      // o técnico cita a 1/2021: a transição do art. 63 é da tecnologia; a do art. 71 da 2/2026, do técnico
      const tecnico = (yield* ficha(CURSO_INFORMATICA)).dados;
      expect(tecnico.transicoes_aplicaveis.map((t) => t.id)).toEqual(["dcnept-2026-art71"]);
      expect(tecnico.normas_que_regem.normas.find((n) => n.id === DCN_2021)?.transicoes).toEqual([]);
      // na tecnologia, a do art. 63 é a da regra da 1/2021 para o curso
      const tecnologia = (yield* ficha(CURSO_TECNOLOGIA)).dados;
      expect(tecnologia.normas_que_regem.normas.find((n) => n.id === DCN_2021)?.transicoes.map((t) => t.id)).toEqual([
        "dcnept-2021-art63",
      ]);
    }),
  );

  it.effect("tecnologia que cita só a diretriz de 2002: a 1/2021 rege, e o PPC cita só a anterior", () =>
    Effect.gen(function* () {
      const { dados, texto } = yield* ficha(CURSO_TECNOLOGIA);
      expect(resumo(dados.normas_que_regem.normas)).toEqual([
        [DCN_2021, "vigente", "cita-so-antecessora", [DCN_TECNOLOGIA_2002]],
        [DCN_2026, "futura", "nao-cita", []],
      ]);
      expect(dados.normas_citadas.map((n) => n.id)).toEqual([DCN_TECNOLOGIA_2002]);
      expect(texto).toContain("o PPC cita só a anterior, [Resolução CNE/CP nº 3/2002]");
    }),
  );

  it.effect("FIC: a 190/2024 rege, com a nota da regra (decisão do mantenedor, não texto da norma)", () =>
    Effect.gen(function* () {
      const { dados, texto } = yield* ficha(CURSO_FIC);
      expect(resumo(dados.normas_que_regem.normas)).toEqual([[ODP_2024, "vigente", "cita", []]]);
      expect(dados.normas_que_regem.normas[0]?.regras).toEqual([
        {
          condicao: null,
          evidencia: { em: `${ODP_2024}#art74`, trecho: "trecho da evidência", link: `ifpr://norma/${ODP_2024}#art74` },
          nota: NOTA_FIC,
        },
      ]);
      expect(texto).toContain(`(nota: ${NOTA_FIC})`);
    }),
  );

  it.effect("mestrado sem PPC: as diretrizes regem se o programa for profissional, sem o que o PPC cita", () =>
    Effect.gen(function* () {
      const { dados, texto } = yield* ficha(CURSO_MESTRADO);
      expect(dados.ppc).toBeNull();
      expect(resumo(dados.normas_que_regem.normas)).toEqual([
        [DCN_2021, "vigente", "sem-ppc", []],
        [DCN_2026, "futura", "sem-ppc", []],
      ]);
      for (const n of dados.normas_que_regem.normas) {
        expect(n.condicoes).toEqual(["o programa for de mestrado profissional"]);
      }
      expect(texto).toContain("vale se o programa for de mestrado profissional; sem PPC na base");
    }),
  );

  it.effect("técnico sem PPC: as normas, todas sem PPC", () =>
    Effect.gen(function* () {
      const { dados } = yield* ficha("foz-do-iguacu/tecnico-em-aquicultura");
      expect(dados.normas_que_regem.normas.map((n) => [n.id, n.ppc])).toEqual([
        [DCN_2021, "sem-ppc"],
        [DCN_2026, "sem-ppc"],
        [ODP_2024, "sem-ppc"],
      ]);
    }),
  );
});
