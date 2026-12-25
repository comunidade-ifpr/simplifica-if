/**
 * Cadastro de contribuidores (`@simplifica-if/mcp/contribuidores`) e conferência de referências em tarefas.
 */
import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import {
  type Contribuidor,
  contribuidoresParaOCanal,
  lerContribuidoresDoCanal,
  lerTextoContribuidores,
} from "../src/contribuidores.ts";
import { autoresDe, conferirContribuidores } from "../src/tarefas.ts";

const YAML_VALIDO = [
  "- id: gustavo-rahal",
  "  nome: Gustavo Rahal",
  "  tipo: pessoa",
  "  descricao: Servidor do IFPR",
  "  email: gustavo.rahal@ifpr.edu.br",
  "  github: comunidade-ifpr",
  "- id: dentec-proens",
  "  nome: DENTEC/PROENS",
  "  tipo: unidade",
  "  descricao: Diretoria de Ensino Técnico · PROENS",
  "",
].join("\n");

describe("contribuidores", () => {
  it.effect("lê lista válida em ordem de id e vai/volta pelo canal", () =>
    Effect.gen(function* () {
      const lido = yield* lerTextoContribuidores(YAML_VALIDO, "contribuidores.yaml", { estrito: true });
      assert.deepStrictEqual(lido.invalidos, []);
      assert.deepStrictEqual(
        lido.contribuidores.map((item) => item.id),
        ["dentec-proens", "gustavo-rahal"],
      );
      const noCanal = JSON.parse(
        JSON.stringify(contribuidoresParaOCanal(lido.contribuidores)),
      ) as ReadonlyArray<unknown>;
      assert.deepStrictEqual(lerContribuidoresDoCanal(noCanal), lido);
    }),
  );

  it.effect("recusa e-mail que não é institucional (@ifpr.edu.br), tipo inválido e id repetido", () =>
    Effect.gen(function* () {
      const yaml = [
        "- id: particular",
        "  nome: Fulano",
        "  tipo: pessoa",
        "  descricao: Professor",
        "  email: fulano@gmail.com",
        "- id: tipo-errado",
        "  nome: Outro",
        "  tipo: robo",
        "  descricao: Teste",
        "- id: repetido",
        "  nome: Primeira",
        "  tipo: unidade",
        "  descricao: Setor A",
        "- id: repetido",
        "  nome: Segunda",
        "  tipo: unidade",
        "  descricao: Setor B",
      ].join("\n");
      const lido = yield* lerTextoContribuidores(yaml, "contribuidores.yaml", { estrito: true });
      assert.deepStrictEqual(
        lido.contribuidores.map((item) => item.id),
        ["repetido"],
      );
      assert.strictEqual(lido.invalidos.length, 3);
      assert.include(lido.invalidos[0]?.message, "e-mail institucional (@ifpr.edu.br)");
      assert.include(lido.invalidos[1]?.message, "tipo:");
      assert.include(lido.invalidos[2]?.message, 'id "repetido" repetido');
    }),
  );

  it("conferirContribuidores: exige mantenedor e autores cadastrados, sem repetir autor; o github é opcional", () => {
    const porId = new Map<string, Contribuidor>([
      [
        "mantenedor-ok",
        {
          id: "mantenedor-ok",
          nome: "Pessoa A",
          tipo: "pessoa",
          descricao: "Professora",
          github: "pessoa-a",
        },
      ],
      [
        "sem-github",
        {
          id: "sem-github",
          nome: "Setor B",
          tipo: "unidade",
          descricao: "Diretoria",
        },
      ],
    ]);

    const ok = conferirContribuidores(
      { id: "t1", mantenedor: "mantenedor-ok", autoria: ["sem-github", "mantenedor-ok"] },
      porId,
    );
    assert.isUndefined(ok.erros);
    assert.strictEqual(ok.resolvidos?.mantenedor.id, "mantenedor-ok");
    assert.deepStrictEqual(
      ok.resolvidos?.autoria.map((item) => item.id),
      ["sem-github", "mantenedor-ok"],
    );
    assert.deepStrictEqual(autoresDe({ autoria: "sem-github" }), ["sem-github"]);
    assert.deepStrictEqual(autoresDe({}), []);

    const semGithub = conferirContribuidores({ id: "t2", mantenedor: "sem-github" }, porId);
    assert.isUndefined(semGithub.erros);
    assert.strictEqual(semGithub.resolvidos?.mantenedor.id, "sem-github");

    const ausentes = conferirContribuidores(
      { id: "t3", mantenedor: "fantasma", autoria: ["sem-github", "sem-github", "outro"] },
      porId,
    );
    assert.strictEqual(ausentes.erros?.length, 3);
  });
});
