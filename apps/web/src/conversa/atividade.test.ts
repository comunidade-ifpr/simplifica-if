import { assert, describe, it } from "@effect/vitest";
import type { ConversaGravada, Evento } from "@simplifica-if/contratos-app";
import { atividadeDaIa, terminouComResposta, textoDaAtividade } from "./atividade.ts";
import { type Acao, type EstadoConversa, estadoInicial, reduzir } from "./estado.ts";

const aplicar = (estado: EstadoConversa, ...acoes: ReadonlyArray<Acao>) => acoes.reduce(reduzir, estado);
const evento = (e: Evento, turno = 1): Acao => ({
  tipo: "aoVivo",
  item: { _tag: "EventoTurno", turno, ordem: 0, evento: e },
});
const iniciada = (id: string, nome = "ifpr.buscar_norma") =>
  evento({ _tag: "FerramentaIniciada", id, nome, tipo: "mcp-app", entrada: {} });
const concluida = (id: string, nome = "ifpr.buscar_norma") =>
  evento({ _tag: "FerramentaConcluida", id, nome, resumo: "", falhou: false });
const parcial = evento({ _tag: "TextoParcial", texto: "A norma" });
const final = evento({ _tag: "TextoFinal", texto: "A norma diz." });
const fim = (motivo: "concluido" | "interrompido" | "falha") => evento({ _tag: "FimTurno", motivo });
const pedido = evento({
  _tag: "PedidoAprovacao",
  id: "a1",
  ferramenta: "Write",
  tipo: "escrita",
  descricao: "Gravar",
  entrada: {},
});

/** O turno 1 em andamento, com o que aconteceu nele. */
const turno = (...acoes: ReadonlyArray<Acao>) =>
  aplicar(
    estadoInicial("claude", "/pasta"),
    { tipo: "iniciando" },
    { tipo: "iniciada", sessao: "s1" },
    { tipo: "enviada", texto: "Olá" },
    ...acoes,
  );
const tipoDe = (estado: EstadoConversa) => atividadeDaIa(estado)?.tipo;

describe("atividadeDaIa", () => {
  it("o turno aberto sempre tem atividade: antes, entre e depois das consultas, e entre os textos", () => {
    const passos: ReadonlyArray<readonly [Acao, string]> = [
      [iniciada("e1", "ifpr.etapa"), "pensando"],
      [concluida("e1", "ifpr.etapa"), "pensando"],
      [parcial, "escrevendo"],
      [final, "pensando"],
      [iniciada("t1"), "consultando"],
      [concluida("t1"), "pensando"],
      [pedido, "permissao"],
      [{ tipo: "respondendo", aprovacao: "a1" }, "pensando"],
      [{ tipo: "respondida", aprovacao: "a1", decisao: "permitir" }, "pensando"],
      // O aviso de uma ação da pessoa que falhou não encerra o turno.
      [{ tipo: "aviso", erro: { texto: "Não foi possível avaliar." } }, "pensando"],
      [parcial, "escrevendo"],
    ];
    let estado = turno();
    assert.strictEqual(tipoDe(estado), "pensando");
    for (const [acao, esperada] of passos) {
      estado = reduzir(estado, acao);
      assert.strictEqual(tipoDe(estado), esperada, JSON.stringify(acao));
    }
  });

  it("a consulta tem o nome para a pessoa e conta só as que já terminaram neste turno, sem as de etapa", () => {
    const primeira = atividadeDaIa(turno(iniciada("t1")))!;
    assert.strictEqual(textoDaAtividade(primeira), "Buscar norma…");
    const terceira = turno(
      iniciada("t1"),
      concluida("t1"),
      iniciada("e1", "ifpr.etapa"),
      concluida("e1", "ifpr.etapa"),
      iniciada("t2"),
      concluida("t2"),
      iniciada("t3", "ifpr.ler_dispositivos"),
    );
    assert.strictEqual(textoDaAtividade(atividadeDaIa(terceira)!), "Ler dispositivos… · 2 consultas feitas");
    const outroTurno = aplicar(terceira, final, fim("concluido"), { tipo: "enviada", texto: "E agora?" });
    assert.strictEqual(tipoDe(outroTurno), "pensando");
  });

  it("o erro que não encerra o turno não a esconde (o servidor MCP que não iniciou)", () => {
    const comErro = turno(evento({ _tag: "Erro", tipo: "mcp", mensagem: "não iniciou" }));
    assert.strictEqual(tipoDe(comErro), "pensando");
    assert.strictEqual(tipoDe(reduzir(comErro, iniciada("t1"))), "consultando");
  });

  it("volta quando o pedido de interromper não chega ao servidor", () => {
    const erro = { texto: "Sem conexão." };
    const estado = turno(parcial, { tipo: "interrompendo" }, { tipo: "naoInterrompeu", erro });
    assert.strictEqual(tipoDe(estado), "escrevendo");
  });

  it("as quebras de linha que o provider manda antes de uma consulta não são resposta", () => {
    const quebras = evento({ _tag: "TextoParcial", texto: "\n\n" });
    assert.strictEqual(tipoDe(turno(quebras)), "pensando");
    assert.strictEqual(tipoDe(turno(quebras, iniciada("t1"), concluida("t1"))), "pensando");
  });

  it("nada na interrupção, no limite da assinatura, na queda da IA nem fora de um turno", () => {
    assert.isUndefined(atividadeDaIa(turno(parcial, { tipo: "interrompendo" })));
    const aviso: Acao = { tipo: "aviso", erro: { texto: "Não foi possível avaliar." } };
    for (const tipo of ["cota", "queda"] as const)
      assert.isUndefined(atividadeDaIa(turno(evento({ _tag: "Erro", tipo, mensagem: "x" }), aviso)), tipo);
    assert.isUndefined(atividadeDaIa(turno(final, fim("concluido"))));
    assert.isUndefined(atividadeDaIa(estadoInicial()));
  });
});

describe("terminouComResposta", () => {
  it("só o turno que fecha com o texto da IA", () => {
    assert.isTrue(terminouComResposta(turno(iniciada("t1"), concluida("t1"), final, fim("concluido"))));
    assert.isFalse(terminouComResposta(turno(final)));
    assert.isFalse(terminouComResposta(turno(parcial, { tipo: "interrompendo" }, fim("interrompido"))));
    assert.isFalse(
      terminouComResposta(turno(final, evento({ _tag: "Erro", tipo: "desconhecido", mensagem: "x" }), fim("falha"))),
    );
    // Ao retomar a conexão, o texto pela metade vem gravado depois do erro.
    assert.isFalse(
      terminouComResposta(turno(evento({ _tag: "Erro", tipo: "cota", mensagem: "x" }), final, fim("falha"))),
    );
    assert.isFalse(terminouComResposta(turno(final, fim("falha"))));
  });

  it("a conversa gravada reaberta não tem atividade; a que ainda responde tem", () => {
    const gravada = (estado: "liberada" | "respondendo"): ConversaGravada => ({
      conversa: {
        id: "s1",
        provider: "claude",
        titulo: "Olá",
        pastaTrabalho: "/pasta",
        estado,
        turnos: 1,
        criadaEm: "2026-12-23T10:00:00.000Z",
        atualizadaEm: "2026-12-23T10:00:00.000Z",
      },
      itens: [{ _tag: "Mensagem", turno: 1, ordem: 1, texto: "Olá" }],
      avaliacoes: [],
    });
    const abrir = (estado: "liberada" | "respondendo") =>
      reduzir(estadoInicial(), { tipo: "carregada", gravada: gravada(estado) });
    assert.isUndefined(atividadeDaIa(abrir("liberada")));
    assert.strictEqual(tipoDe(abrir("respondendo")), "pensando");
  });
});
