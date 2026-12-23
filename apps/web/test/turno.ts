/** Os eventos e um turno de conversa, para os testes das funções puras sobre o `EstadoConversa`. */
import type { Evento } from "@simplifica-if/contratos-app";
import { type Acao, type EstadoConversa, estadoInicial, reduzir } from "../src/conversa/estado.ts";

export const aplicar = (estado: EstadoConversa, ...acoes: ReadonlyArray<Acao>) => acoes.reduce(reduzir, estado);
export const evento = (e: Evento, turno = 1): Acao => ({
  tipo: "aoVivo",
  item: { _tag: "EventoTurno", turno, ordem: 0, evento: e },
});
export const iniciada = (id: string, nome = "ifpr.buscar_norma") =>
  evento({ _tag: "FerramentaIniciada", id, nome, tipo: "mcp-app", entrada: {} });
export const concluida = (id: string, nome = "ifpr.buscar_norma") =>
  evento({ _tag: "FerramentaConcluida", id, nome, resumo: "", falhou: false });
export const parcial = evento({ _tag: "TextoParcial", texto: "A norma" });
export const final = evento({ _tag: "TextoFinal", texto: "A norma diz." });
export const fim = (motivo: "concluido" | "interrompido" | "falha") => evento({ _tag: "FimTurno", motivo });
export const pedido = evento({
  _tag: "PedidoAprovacao",
  id: "a1",
  ferramenta: "Write",
  tipo: "escrita",
  descricao: "Gravar",
  entrada: {},
});

/** O turno 1 em andamento, com o que aconteceu nele. */
export const turno = (...acoes: ReadonlyArray<Acao>) =>
  aplicar(
    estadoInicial("claude", "/pasta"),
    { tipo: "iniciando" },
    { tipo: "iniciada", sessao: "s1" },
    { tipo: "enviada", texto: "Olá" },
    ...acoes,
  );
