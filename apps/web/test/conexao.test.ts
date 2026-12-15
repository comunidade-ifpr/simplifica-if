// @effect-diagnostics nodeBuiltinImport:off -- teste: o servidor da reconexão num processo filho (node:child_process)
/**
 * A conexão da interface com o `apps/server` de verdade (drivers de demonstração): o ingresso, o
 * cliente RPC sobre WebSocket, as recusas e a reconexão automática com um ingresso novo quando o
 * servidor cai e volta na mesma porta.
 *
 * Sem os serviços de teste: o WebSocket e o `fetch` usam o relógio de verdade (prazo de abertura, ping).
 */
import * as NodeChildProcess from "node:child_process";
import * as NodePath from "node:path";
import { afterAll, assert, describe, it, layer } from "@effect/vitest";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as SubscriptionRef from "effect/SubscriptionRef";
import * as TestClock from "effect/testing/TestClock";
import { FetchHttpClient, HttpClient } from "effect/http";
import * as Socket from "effect/socket/Socket";
import * as Servidor from "@simplifica-if/server";
import * as Conexao from "../src/conexao/Conexao.ts";
import { comprarIngresso, PRAZO_INGRESSO, urlRpc } from "../src/conexao/ingresso.ts";
import { layerServidor, limparTemporarios, TOKEN, urlServidor } from "./apoio.ts";

afterAll(limparTemporarios);

const PRAZO = Duration.seconds(10);

/** Espera a conexão chegar à fase dada. */
const esperarFase = (conexao: Conexao.Conexao["Service"], fase: Conexao.EstadoConexao["fase"]) =>
  SubscriptionRef.changes(conexao.estado).pipe(
    Stream.filter((estado) => estado.fase === fase),
    Stream.runHead,
    Effect.timeout(PRAZO),
  );

const SERVIDOR_TESTE = NodePath.resolve(import.meta.dirname, "servidor-teste.ts");
const decodificarPartida = Schema.decodeUnknownEffect(Schema.fromJsonString(Schema.Struct({ porta: Schema.Number })));

/** Derruba o servidor de teste (SIGTERM) e espera o processo sair, o que libera a porta. */
const derrubarProcesso = (filho: NodeChildProcess.ChildProcess) =>
  Effect.callback<void>((resume) => {
    if (filho.exitCode !== null || filho.signalCode !== null) return resume(Effect.void);
    filho.once("exit", () => resume(Effect.void));
    filho.kill("SIGTERM");
  });

/**
 * O servidor de teste num processo à parte, como no app, com o `TOKEN`: devolve a porta e o efeito que o
 * derruba. Derrubado também no fim do escopo.
 *
 * Num processo à parte porque reabrir a porta no processo dos testes falha às vezes com EADDRINUSE: no
 * macOS, um processo filho que outra thread do Vitest cria naquele instante herda por um momento o socket
 * que escutava a porta, e ele segue aberto mesmo depois do `close`.
 */
const subirServidor = (porta: number) =>
  Effect.gen(function* () {
    const filho = yield* Effect.acquireRelease(
      Effect.sync(() =>
        NodeChildProcess.spawn(process.execPath, [SERVIDOR_TESTE, "--porta", String(porta)], {
          stdio: ["pipe", "pipe", "pipe"],
          env: { ...process.env, SIMPLIFICA_SERVIDOR_TOKEN: TOKEN },
        }),
      ),
      derrubarProcesso,
    );
    const stderr: Array<string> = [];
    filho.stderr.on("data", (pedaco: Buffer) => stderr.push(pedaco.toString("utf8")));
    const linha = yield* Effect.callback<string>((resume) => {
      let acumulado = "";
      const aoDado = (pedaco: Buffer) => {
        acumulado += pedaco.toString("utf8");
        const fim = acumulado.indexOf("\n");
        if (fim >= 0) resume(Effect.succeed(acumulado.slice(0, fim)));
      };
      const aoSair = (codigo: number | null) =>
        resume(
          Effect.die(new Error(`o servidor de teste saiu antes de ficar pronto (${codigo}):\n${stderr.join("")}`)),
        );
      filho.stdout.on("data", aoDado);
      filho.once("exit", aoSair);
      return Effect.sync(() => {
        filho.stdout.off("data", aoDado);
        filho.off("exit", aoSair);
      });
    });
    const partida = yield* decodificarPartida(linha).pipe(Effect.orDie);
    return { porta: partida.porta, derrubar: derrubarProcesso(filho) };
  });

describe("comprarIngresso", () => {
  it.effect("sem resposta no prazo, falha como indisponível (e o laço tenta de novo)", () =>
    Effect.gen(function* () {
      const compra = yield* Effect.forkChild(
        Effect.flip(comprarIngresso({ urlServidor: "http://127.0.0.1:1", token: TOKEN })),
      );
      yield* TestClock.adjust(PRAZO_INGRESSO);
      const falha = yield* Fiber.join(compra);
      assert.strictEqual(falha.motivo, "indisponivel");
    }).pipe(
      Effect.provide(
        Layer.succeed(
          HttpClient.HttpClient,
          HttpClient.make(() => Effect.never),
        ),
      ),
    ),
  );
});

describe("urlRpc", () => {
  it("monta o WebSocket do RPC com o ingresso na URL", () => {
    assert.strictEqual(urlRpc("http://127.0.0.1:4321", "a+b/c"), "ws://127.0.0.1:4321/rpc?ingresso=a%2Bb%2Fc");
    assert.strictEqual(urlRpc("https://exemplo:8443", "x"), "wss://exemplo:8443/rpc?ingresso=x");
  });
});

layer(layerServidor(), { excludeTestServices: true })("com o servidor local", (it) => {
  it.effect("o token compra um ingresso; um token errado é recusado", () =>
    Effect.gen(function* () {
      const { porta } = yield* Servidor.ServidorApp;
      const { ingresso, expiraEm } = yield* comprarIngresso({ urlServidor: urlServidor(porta), token: TOKEN });
      assert.isAbove(ingresso.length, 20);
      assert.isAbove(expiraEm, 0);
      const recusa = yield* Effect.flip(comprarIngresso({ urlServidor: urlServidor(porta), token: `${TOKEN}x` }));
      assert.strictEqual(recusa.motivo, "token-recusado");
    }).pipe(Effect.provide(FetchHttpClient.layer)),
  );

  it.effect("conecta pelo ingresso e chama os três grupos do RPC", () =>
    Effect.gen(function* () {
      const { porta } = yield* Servidor.ServidorApp;
      const conexao = yield* Conexao.Conexao;
      yield* esperarFase(conexao, "conectada");
      const cliente = yield* conexao.cliente;
      const claude = yield* cliente["providers.detectar"]({ provider: "claude" });
      assert.deepInclude(claude, { provider: "claude", instalado: true, autenticado: true, plano: "max" });
      const ficha = yield* cliente.fichaNorma({ id: "br/cne-cp/res/2021/1" });
      assert.include(JSON.stringify(ficha), "ifpr://norma/br/cne-cp/res/2021/1");
      assert.isAbove(porta, 0);
    }).pipe(
      Effect.provide(
        Layer.unwrap(
          Effect.map(Effect.service(Servidor.ServidorApp), ({ porta }) =>
            Conexao.layerGlobal({
              tipo: "navegador",
              credenciais: { urlServidor: urlServidor(porta), token: TOKEN },
            }),
          ),
        ),
      ),
    ),
  );

  it.effect("com o token errado, fica tentando e mostra o motivo", () =>
    Effect.gen(function* () {
      const conexao = yield* Conexao.Conexao;
      yield* esperarFase(conexao, "reconectando");
      const atual = yield* SubscriptionRef.get(conexao.estado);
      assert.strictEqual(atual.fase === "reconectando" ? atual.motivo : atual.fase, "token-recusado");
    }).pipe(
      Effect.provide(
        Layer.unwrap(
          Effect.map(Effect.service(Servidor.ServidorApp), ({ porta }) =>
            Conexao.layerGlobal(
              { tipo: "navegador", credenciais: { urlServidor: urlServidor(porta), token: "errado" } },
              { atraso: () => 60_000 },
            ),
          ),
        ),
      ),
    ),
  );
});

describe("reconexão", () => {
  it.live("quando o servidor cai e volta na mesma porta, reconecta com um ingresso novo", () =>
    Effect.gen(function* () {
      const { porta, derrubar } = yield* subirServidor(0);

      const conexao = yield* Conexao.make(
        { tipo: "navegador", credenciais: { urlServidor: urlServidor(porta), token: TOKEN } },
        { atraso: () => 50 },
      );
      yield* esperarFase(conexao, "conectada");
      const primeiro = yield* conexao.cliente;
      assert.strictEqual((yield* primeiro["providers.detectar"]({ provider: "codex" })).instalado, false);

      // O servidor cai: o estado mostra a queda e o cliente some.
      yield* derrubar;
      const caiu = yield* esperarFase(conexao, "reconectando");
      assert.isTrue(caiu._tag === "Some");

      // Volta na mesma porta: a conexão se refaz sozinha, com outro ingresso (o primeiro já foi gasto). A
      // tentativa que chega enquanto o servidor sobe (porta aberta, handler ainda não) espera o `PRAZO_INGRESSO`.
      yield* subirServidor(porta);
      yield* esperarFase(conexao, "conectada");
      const segundo = yield* conexao.cliente;
      assert.notStrictEqual(segundo, primeiro);
      assert.strictEqual((yield* segundo["providers.detectar"]({ provider: "claude" })).autenticado, true);
    }).pipe(
      Effect.scoped,
      Effect.provide(Layer.mergeAll(FetchHttpClient.layer, Socket.layerWebSocketConstructorGlobal)),
    ),
  );

  it.effect("sem origem, fica em sem-servidor", () =>
    Effect.gen(function* () {
      const conexao = yield* Conexao.make({ tipo: "ausente" });
      assert.deepStrictEqual(yield* SubscriptionRef.get(conexao.estado), { fase: "sem-servidor" });
    }).pipe(
      Effect.scoped,
      Effect.provide(Layer.mergeAll(FetchHttpClient.layer, Socket.layerWebSocketConstructorGlobal)),
    ),
  );
});
