/**
 * O primeiro uso no motor (M1.8): no login do Codex, só a página oficial da OpenAI vai ao navegador, e o
 * fim é em português; o `claude` só conta como instalado se o `--version` é o do Claude Code, da versão mínima em diante.
 */
import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as DriverClaude from "../src/drivers/claude.ts";
import { VERSAO_MINIMA_CLAUDE, versaoClaudeValida } from "../src/drivers/claude.ts";
import { authUrlOficialCodex, fimLoginCodex } from "../src/drivers/codex.ts";

const servicos = Layer.mergeAll(NodeServices.layer, NodeCrypto.layerSecureRandom);

describe("login do Codex", () => {
  it("aceita só https://auth.openai.com", () => {
    assert.isTrue(authUrlOficialCodex("https://auth.openai.com/oauth/authorize?client_id=x&state=y"));
    for (const url of [
      "http://auth.openai.com/oauth/authorize",
      "https://auth.openai.com.exemplo.com/oauth",
      "https://exemplo.com/?https://auth.openai.com",
      "https://user@auth.openai.com/oauth",
      "https://auth.openai.com:8443/oauth",
      "javascript:alert(1)",
      "não é url",
    ]) {
      assert.isFalse(authUrlOficialCodex(url), url);
    }
  });

  it("o erro da CLI fica no detalhe; a frase é em português", () => {
    assert.deepStrictEqual(fimLoginCodex({ success: true }), { fase: "concluido" });
    const falha = fimLoginCodex({ success: false, error: "Login server error: Login was not completed" });
    assert.strictEqual(falha.fase, "falhou");
    assert.match(falha.mensagem ?? "", /^O login não foi concluído/);
    assert.strictEqual(falha.detalhe, "Login server error: Login was not completed");
    assert.isUndefined(fimLoginCodex({ success: false, error: null }).detalhe);
    // O detalhe é o texto técnico: uma linha, saneado.
    const sujo = fimLoginCodex({ success: false, error: "falhou para fulano@gmail.com\nem /Users/maria/.codex" });
    assert.strictEqual(sujo.detalhe, "falhou para <e-mail> em ~/.codex");
  });
});

describe("executável do Claude", () => {
  it("só conta como Claude Code o que responde ao --version como ele", () => {
    assert.strictEqual(versaoClaudeValida("2.1.30 (Claude Code)"), "2.1.30");
    assert.strictEqual(versaoClaudeValida("2.2.0-beta.1 (Claude Code)\n"), "2.2.0-beta.1");
    for (const linha of [
      "",
      "claude 1.0",
      "2.1.30",
      "Usage: claude [options]",
      "x 2.1.30 (Claude Code)",
      "2.1.9rc1 (Claude Code)",
    ]) {
      assert.isUndefined(versaoClaudeValida(linha), linha);
    }
  });

  /** Uma casa com um `claude` de mentira por pasta, que só responde ao `--version`. */
  const casaCom = Effect.fn("casaCom")(function* (versoes: { readonly path?: string; readonly instalador?: string }) {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const casa = yield* fs.makeTempDirectoryScoped();
    const pastas = { path: path.join(casa, "bin"), instalador: path.join(casa, ".local", "bin") };
    const gravar = Effect.fn("gravar")(function* (onde: keyof typeof pastas, versao: string) {
      yield* fs.makeDirectory(pastas[onde], { recursive: true });
      const roteiro = `#!/bin/sh\n[ "$1" = "--version" ] || exit 1\necho "${versao} (Claude Code)"\n`;
      yield* fs.writeFileString(path.join(pastas[onde], "claude"), roteiro, { mode: 0o755 });
    });
    if (versoes.path !== undefined) yield* gravar("path", versoes.path);
    if (versoes.instalador !== undefined) yield* gravar("instalador", versoes.instalador);
    return { ambiente: { HOME: casa, PATH: pastas.path }, gravar };
  });

  // O `claude` de mentira é um roteiro de shell.
  describe.skipIf(process.platform === "win32")("versão mínima", () => {
    it.live("o antigo não serve, e o app percebe a troca de versão no mesmo caminho, sem reiniciar", () =>
      Effect.gen(function* () {
        const { ambiente, gravar } = yield* casaCom({ path: "2.1.325" });
        const driver = yield* DriverClaude.make({ ambiente });
        const antigo = yield* driver.detectar;
        assert.isFalse(antigo.instalado);
        assert.isFalse(antigo.autenticado);
        assert.strictEqual(antigo.versao, "2.1.325");
        assert.strictEqual(antigo.versaoMinima, VERSAO_MINIMA_CLAUDE);

        yield* gravar("path", VERSAO_MINIMA_CLAUDE);
        const atual = yield* driver.detectar;
        assert.isTrue(atual.instalado);
        assert.strictEqual(atual.versao, VERSAO_MINIMA_CLAUDE);
        assert.isUndefined(atual.versaoMinima);

        yield* gravar("path", "2.1.325");
        assert.strictEqual((yield* driver.detectar).versaoMinima, VERSAO_MINIMA_CLAUDE);
      }).pipe(Effect.scoped, Effect.provide(servicos)),
    );

    it.live("o antigo no PATH não esconde o novo da pasta do instalador oficial", () =>
      Effect.gen(function* () {
        const { ambiente } = yield* casaCom({ path: "2.1.30", instalador: "2.2.0" });
        const estado = yield* (yield* DriverClaude.make({ ambiente })).detectar;
        assert.isTrue(estado.instalado);
        assert.strictEqual(estado.versao, "2.2.0");
      }).pipe(Effect.scoped, Effect.provide(servicos)),
    );

    it.live("sem nenhum, não há versão a mostrar", () =>
      Effect.gen(function* () {
        const { ambiente } = yield* casaCom({});
        const estado = yield* (yield* DriverClaude.make({ ambiente })).detectar;
        assert.isFalse(estado.instalado);
        assert.isUndefined(estado.versao);
        assert.isUndefined(estado.versaoMinima);
      }).pipe(Effect.scoped, Effect.provide(servicos)),
    );
  });
});
