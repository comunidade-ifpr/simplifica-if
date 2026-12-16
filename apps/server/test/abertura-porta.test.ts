// @effect-diagnostics nodeBuiltinImport:off -- teste: espia o `listen` do `node:http` e pede direto ao socket
/**
 * A porta só abre quando o servidor já responde: um pedido que chega logo depois do `listen` é atendido,
 * não aceito e esquecido. Cada servidor HTTP que a layer abre (o do RPC e o do MCP) recebe um pedido no
 * instante em que passa a escutar; quando o Node aceita essa conexão (a primeira vez em que um pedido
 * poderia chegar), o handler de `request` e o de `upgrade` já têm de estar registrados.
 */
import * as NodeHttp from "node:http";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { afterAll, assert, it } from "@effect/vitest";
import * as Context from "effect/Context";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";
import { CAMINHO_INGRESSO } from "@simplifica-if/contratos-app";
import * as Servidor from "../src/servidor.ts";
import { bancoFixture, layerDriversFalsos, limparTemporarios, novoRegistro, TOKEN } from "./apoio.ts";

afterAll(limparTemporarios);

/** O que se viu de um servidor: os handlers quando a primeira conexão chegou e o status da resposta. */
interface Espiado {
  readonly porta: number;
  readonly handlers: Deferred.Deferred<{ readonly request: number; readonly upgrade: number }>;
  readonly status: Deferred.Deferred<number>;
  readonly pedido: NodeHttp.ClientRequest;
}

/**
 * Troca o `listen` dos servidores `node:http` por um que, ao terminar de escutar, manda um `POST /ingresso`
 * à porta. Devolve o que se viu de cada servidor; no fim do escopo, o `listen` volta e os pedidos caem.
 */
const espiarAberturas = Effect.acquireRelease(
  Effect.sync(() => {
    const espiados: Array<Espiado> = [];
    const prototipo = NodeHttp.Server.prototype;
    const original = prototipo.listen;
    const espiao = function (this: NodeHttp.Server, ...argumentos: Array<unknown>) {
      const ultimo = argumentos.at(-1);
      const aoEscutar = typeof ultimo === "function" ? (argumentos.pop() as () => void) : undefined;
      const servidor = this;
      return Reflect.apply(original, servidor, [
        ...argumentos,
        () => {
          const endereco = servidor.address();
          const porta = typeof endereco === "object" && endereco !== null ? endereco.port : 0;
          const handlers = Deferred.makeUnsafe<{ readonly request: number; readonly upgrade: number }>();
          const status = Deferred.makeUnsafe<number>();
          servidor.once("connection", () =>
            Deferred.doneUnsafe(
              handlers,
              Effect.succeed({
                request: servidor.listenerCount("request"),
                upgrade: servidor.listenerCount("upgrade"),
              }),
            ),
          );
          const pedido = NodeHttp.request({
            host: "127.0.0.1",
            port: porta,
            method: "POST",
            path: CAMINHO_INGRESSO,
            headers: { authorization: `Bearer ${TOKEN}` },
            agent: false,
          });
          pedido.on("response", (resposta) => {
            resposta.resume();
            Deferred.doneUnsafe(status, Effect.succeed(resposta.statusCode ?? 0));
          });
          // O pedido que cai no fim do teste (sem resposta) não é falha deste teste.
          pedido.on("error", () => undefined);
          pedido.end();
          espiados.push({ porta, handlers, status, pedido });
          aoEscutar?.();
        },
      ]);
    };
    prototipo.listen = espiao as typeof original;
    return { espiados, restaurar: () => (prototipo.listen = original) };
  }),
  ({ restaurar }) => Effect.sync(restaurar),
);

const camada = Servidor.layer({
  primeiroUsoFeito: true,
  banco: bancoFixture(),
  token: Redacted.make(TOKEN),
}).pipe(Layer.provide(layerDriversFalsos(novoRegistro())), Layer.provide(NodeServices.layer));

it.live("a porta do RPC só abre com o handler HTTP e o do WebSocket registrados", () =>
  Effect.gen(function* () {
    const { espiados, restaurar } = yield* espiarAberturas;
    const contexto = yield* Layer.build(camada);
    restaurar();
    // Os pedidos sem resposta (a porta aberta cedo demais) caem antes de o servidor fechar: sem isso, o
    // `close` do Node esperaria por eles.
    yield* Effect.addFinalizer(() => Effect.sync(() => espiados.forEach(({ pedido }) => pedido.destroy())));
    const { porta } = Context.get(contexto, Servidor.ServidorApp);

    assert.strictEqual(espiados.length, 2, "esperava dois servidores, o do RPC e o do MCP");
    assert.include(
      espiados.map((espiado) => espiado.porta),
      porta,
      "o listen do servidor do RPC não passou pelo espião",
    );
    for (const { porta, handlers } of espiados) {
      assert.deepStrictEqual(yield* Deferred.await(handlers), { request: 1, upgrade: 1 }, `porta ${porta}`);
    }
    // Com os handlers no lugar, o pedido feito no instante do `listen` tem resposta: o ingresso.
    for (const { porta: portaEspiada, status } of espiados) {
      if (portaEspiada === porta) assert.strictEqual(yield* Deferred.await(status), 200);
    }
  }).pipe(Effect.scoped),
);
