import { assert, describe, it } from "@effect/vitest";
import { concluida, evento, fim, final, iniciada, parcial, pedido, turno } from "../../test/turno.ts";
import { textoDaAtividade } from "./atividade.ts";
import { type Acao, type EstadoConversa, reduzir } from "./estado.ts";
import { atividadeAVista, exibicaoInicial, exibir, soltar } from "./exibicao.ts";

/** Uma tela que acompanha a conversa; `passar` é o tempo mínimo do que está à vista acabando. */
function tela(inicial: EstadoConversa) {
  let estado = inicial;
  let exibicao = exibicaoInicial(estado);
  const texto = () => {
    const atividade = atividadeAVista(exibicao, estado);
    return atividade === undefined ? undefined : textoDaAtividade(atividade);
  };
  return {
    /** As ações chegam juntas, antes de a tela se desenhar. */
    chega: (...acoes: ReadonlyArray<Acao>) => {
      estado = acoes.reduce(reduzir, estado);
      exibicao = exibir(exibicao, estado);
      return texto();
    },
    passar: () => {
      exibicao = exibir(soltar(exibicao), estado);
      return texto();
    },
  };
}
const PENSANDO = "Pensando…";
const BUSCAR = "Buscar norma…";
const ESCREVENDO = "Escrevendo a resposta…";
const PERMISSAO = "Esperando a sua permissão";
const ficha = "ifpr.ficha_curso";

/** Uma tela com o "Pensando…" do começo já solto. */
const pensandoHaTempo = () => {
  const t = tela(turno());
  assert.strictEqual(t.passar(), PENSANDO);
  return t;
};

describe("exibicao", () => {
  it("a consulta que começa e termina de uma vez fica à vista até o tempo dela acabar", () => {
    const t = pensandoHaTempo();
    assert.strictEqual(t.chega(iniciada("t1"), concluida("t1")), BUSCAR);
    assert.strictEqual(t.chega(parcial), BUSCAR);
    assert.strictEqual(t.passar(), ESCREVENDO);
  });

  it('entre duas consultas, o "Pensando…" também tem o tempo dele, e a consulta espera a vez', () => {
    const t = pensandoHaTempo();
    t.chega(iniciada("t1"), concluida("t1"));
    assert.strictEqual(t.passar(), PENSANDO);
    assert.strictEqual(t.chega(iniciada("t2"), concluida("t2")), PENSANDO);
    assert.strictEqual(t.passar(), "Buscar norma… · 1 consulta feita");
    assert.strictEqual(t.passar(), PENSANDO);
    assert.strictEqual(t.passar(), PENSANDO);
  });

  it("de várias consultas seguidas, espera a mais recente; a que ainda roda volta depois", () => {
    const t = pensandoHaTempo();
    assert.strictEqual(t.chega(iniciada("t1")), BUSCAR);
    assert.strictEqual(
      t.chega(iniciada("t2"), concluida("t2"), iniciada("t3", ficha)),
      "Buscar norma… · 1 consulta feita",
    );
    t.chega(concluida("t3", ficha));
    assert.strictEqual(t.passar(), "Ficha do curso… · 1 consulta feita");
    assert.strictEqual(t.passar(), "Buscar norma… · 2 consultas feitas");
  });

  it("a permissão e o fim do turno não esperam, e a consulta de antes não volta depois deles", () => {
    const t = pensandoHaTempo();
    t.chega(iniciada("t1"), concluida("t1"));
    assert.strictEqual(t.chega(pedido), PERMISSAO);
    assert.strictEqual(t.chega({ tipo: "respondida", aprovacao: "a1", decisao: "permitir" }), PENSANDO);
    t.chega(iniciada("t2"), concluida("t2"));
    assert.isUndefined(t.chega(final, fim("concluido")));
    assert.strictEqual(t.chega({ tipo: "enviada", texto: "E agora?" }), PENSANDO);
    assert.strictEqual(t.passar(), PENSANDO);
  });

  it("o turno que se fecha e o seguinte chegando juntos: a consulta do anterior não fica", () => {
    const t = pensandoHaTempo();
    assert.strictEqual(t.chega(iniciada("t1"), concluida("t1")), BUSCAR);
    assert.strictEqual(t.chega(final, fim("concluido"), { tipo: "enviada", texto: "E agora?" }), PENSANDO);
  });

  it("a conexão que cai e volta no meio da resposta não traz uma consulta de antes", () => {
    const t = tela(turno(iniciada("t1"), concluida("t1"), parcial));
    assert.strictEqual(t.passar(), ESCREVENDO);
    assert.strictEqual(t.chega({ tipo: "retomando" }), PENSANDO);
    assert.strictEqual(t.chega(evento({ _tag: "TextoParcial", texto: "A norma diz" })), PENSANDO);
    assert.strictEqual(t.passar(), ESCREVENDO);
  });

  it("aberta no meio do turno, as consultas que a conversa já tinha não são novas", () => {
    const t = tela(turno(iniciada("t1"), concluida("t1")));
    assert.strictEqual(t.chega(), PENSANDO);
    assert.strictEqual(t.passar(), PENSANDO);
  });
});
