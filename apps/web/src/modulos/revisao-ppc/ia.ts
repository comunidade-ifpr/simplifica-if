/**
 * Os textos da leitura com IA como a pessoa os lê, em funções puras: a estimativa na faixa, o detalhe
 * do uso, o andamento por tema, o painel "Ver andamento" (bloco a bloco), a frase do fim e as revisões
 * que ficaram por terminar.
 */
import type { ModeloProvider } from "@simplifica-if/contratos-app";
import type {
  BlocoRevisaoIa,
  EstadoRevisaoIa,
  EtapaBlocoIa,
  EstimativaAcao,
  EstimativaRevisaoIa,
  ModoRevisaoIa,
  ResultadoRevisaoPpc,
} from "@simplifica-if/contratos-app/modulos/revisao-ppc";
import { dolares } from "../../lib/formato.ts";
import { plural } from "../../lib/texto.ts";

/** "14 %", com o espaço rígido. */
const porcento = (n: number) => `${n} %`;

/**
 * A segunda frase da faixa, só o tempo: "O Claude lê em cerca de 6 minutos." No escopo menor, quando ele
 * não cobre tudo o que falta, diz quantos lê: "O Claude lê os 30 que mais devolvem PPC em cerca de…". O
 * quanto usa do plano e o modelo ficam nas opções (`textoUso`, `textoModelo`).
 */
export function textoEstimativa(e: EstimativaRevisaoIa, modo: ModoRevisaoIa, nomeIa: string, faltam: number): string {
  const quais =
    modo === "rapido" && e.fichas < faltam
      ? ` ${e.fichas === 1 ? "o que mais devolve" : `os ${e.fichas} que mais devolvem`} PPC`
      : "";
  return `O ${nomeIa} lê${quais} em cerca de ${plural(e.minutos, "minuto", "minutos")}.`;
}

/** Quanto a conferência usa do plano: "Usa perto de 14 % do limite de 5 horas do plano Pro." */
export const textoUso = (e: EstimativaRevisaoIa): string =>
  `Usa perto de ${porcento(e.percentualJanela)} ${e.limiteDoPlano}.`;

/**
 * O modelo que a conferência usa, antes de começar: "Modelo: Sonnet 5.5, o mesmo em toda conferência com o
 * Claude." O modelo é fixo por IA (`MODELO_PADRAO` do servidor), para o resultado e a estimativa
 * valerem de uma revisão para outra; sem modelo fixo, o padrão da conta, pelo nome quando ela o diz. O
 * identificador técnico do modelo não aparece: sem o nome, a frase fala só do modelo fixo.
 */
export function textoModelo(modelo: string | null, modelos: ReadonlyArray<ModeloProvider>, nomeIa: string): string {
  if (modelo === null) {
    const padrao = modelos.find((m) => m.padrao === true)?.nome;
    return padrao === undefined ? "Modelo: o padrão da sua conta." : `Modelo: ${padrao}, o padrão da sua conta.`;
  }
  const nome = modelos.find((m) => m.id === modelo)?.nome;
  return nome === undefined
    ? `Modelo: sempre o mesmo, em toda conferência com o ${nomeIa}.`
    : `Modelo: ${nome}, o mesmo em toda conferência com o ${nomeIa}.`;
}

/** "Cerca de 10 segundos." ("Reconferir com a IA" as feitas, no acompanhamento); sem IA, nada a estimar. */
export function textoEstimativaAcao(e: EstimativaAcao): string {
  if (e.tokensEntrada + e.tokensSaida === 0) return "";
  const custo = e.custoUsd === null ? "" : ` Pago por uso, cerca de ${dolares(e.custoUsd)}.`;
  return `Cerca de ${plural(Math.max(1, Math.round(e.segundos)), "segundo", "segundos")}.${custo}`;
}

export interface TemaAndamento {
  readonly tema: string;
  readonly ordem: number;
  readonly prontos: number;
  readonly total: number;
  readonly emAndamento: boolean;
}

/** Os blocos agrupados por tema, na ordem do parecer. */
export function andamentoPorTema(estado: Pick<EstadoRevisaoIa, "blocos">): ReadonlyArray<TemaAndamento> {
  const temas = new Map<number, { tema: string; prontos: number; total: number; emAndamento: boolean }>();
  for (const b of estado.blocos) {
    const t = temas.get(b.ordemTema) ?? { tema: b.tema, prontos: 0, total: 0, emAndamento: false };
    t.total += 1;
    if (b.estado === "pronto") t.prontos += 1;
    if (b.estado === "em_andamento") t.emAndamento = true;
    temas.set(b.ordemTema, t);
  }
  return [...temas].sort(([a], [b]) => a - b).map(([ordem, t]) => ({ ordem, ...t }));
}

/** "5 de 17 temas": os temas com todos os blocos prontos. */
export function contagemTemas(estado: Pick<EstadoRevisaoIa, "blocos">): string {
  const temas = andamentoPorTema(estado);
  return `${temas.filter((t) => t.prontos === t.total).length} de ${plural(temas.length, "tema", "temas")}`;
}

/** "a, b e c". */
const juntar = (partes: ReadonlyArray<string>): string =>
  partes.length <= 1 ? (partes[0] ?? "") : `${partes.slice(0, -1).join(", ")} e ${partes.at(-1)!}`;

/**
 * "Conferindo Identificação e oferta e Matriz curricular — 1 de 4 temas": os temas em andamento (os blocos
 * vão em paralelo); sem bloco em andamento, só a contagem.
 */
export function textoAndamento(estado: Pick<EstadoRevisaoIa, "blocos">): string {
  const atuais = andamentoPorTema(estado)
    .filter((t) => t.emAndamento)
    .map((t) => t.tema);
  return atuais.length === 0
    ? `Conferindo — ${contagemTemas(estado)}`
    : `Conferindo ${juntar(atuais)} — ${contagemTemas(estado)}`;
}

/** Os blocos prontos (o "Encerrar leitura por aqui" só aparece com algum). */
export const blocosProntos = (estado: Pick<EstadoRevisaoIa, "blocos">): number =>
  estado.blocos.filter((b) => b.estado === "pronto").length;

/** Progresso contínuo da conferência com IA (para a barra e contador ao vivo). */
export function progressoRevisaoIa(estado: Pick<EstadoRevisaoIa, "blocos">): {
  readonly blocosProntos: number;
  readonly blocosTotal: number;
  readonly criteriosProntos: number;
  readonly criteriosTotal: number;
  /** Porcentagem 0..100, contando um leve avanço dos blocos em andamento para a barra não parecer travada. */
  readonly percentual: number;
} {
  const blocosTotal = estado.blocos.length;
  let prontos = 0;
  let criteriosProntos = 0;
  let criteriosTotal = 0;
  let emAndamentoPeso = 0;
  for (const b of estado.blocos) {
    const peso = Math.max(1, b.fichas);
    criteriosTotal += peso;
    if (b.estado === "pronto") {
      prontos += 1;
      criteriosProntos += peso;
    } else if (b.estado === "em_andamento") {
      emAndamentoPeso += peso * 0.25;
    }
  }
  const percentual =
    criteriosTotal === 0
      ? 0
      : prontos === blocosTotal
        ? 100
        : Math.min(
            96,
            Math.max(
              prontos > 0 || emAndamentoPeso > 0 ? 4 : 0,
              Math.round(((criteriosProntos + emAndamentoPeso) / criteriosTotal) * 100),
            ),
          );
  return { blocosProntos: prontos, blocosTotal, criteriosProntos, criteriosTotal, percentual };
}

/* ---------------------------------------------------------------- "Ver andamento" */

const ETAPA: Readonly<Record<EtapaBlocoIa, string>> = {
  aguardando: "esperando a resposta da IA",
  recebendo: "recebendo a resposta",
  conferindo: "conferindo a resposta",
  nova_tentativa: "pedindo de novo o que não passou na conferência",
};

/** "42 s", "3 min 5 s", "1 min". */
export function duracao(segundos: number): string {
  const s = Math.max(0, Math.round(segundos));
  if (s < 60) return `${s} s`;
  const min = Math.floor(s / 60);
  return s % 60 === 0 ? `${min} min` : `${min} min ${s % 60} s`;
}

const desde = (iso: string | null, agora: number): number | null =>
  iso === null ? null : Math.max(0, (agora - Date.parse(iso)) / 1000);

export type SituacaoBlocoPainel = "pronto" | "lendo" | "pausado" | "fila";

export interface LinhaAndamento {
  readonly id: string;
  /** A ordem do tema no parecer (para saltar direto para ele na lista). */
  readonly ordemTema: number;
  /** Se o bloco é transversal (não tem tema único na coluna da esquerda). */
  readonly transversal: boolean;
  /** O tema do bloco ("Critérios transversais" no T). */
  readonly titulo: string;
  readonly situacao: SituacaoBlocoPainel;
  /** O que aconteceu ou está acontecendo, numa frase curta; vazio na fila (o rótulo já diz). */
  readonly detalhe: string;
  /** Texto amigável da etapa em andamento (sem os tempos). */
  readonly etapaTexto: string;
  /** Tempos e último sinal da IA, separados para alinhar à direita em `tabular-nums`. */
  readonly telemetria: string;
  /** Quantos pontos o bloco pronto encontrou (0 = tudo certo). */
  readonly pendenciasEncontradas: number;
  /** Os critérios do bloco (títulos humanos). */
  readonly criterios: ReadonlyArray<string>;
}

const tituloDoBloco = (b: BlocoRevisaoIa) => (b.tipo === "transversal" ? "Critérios transversais" : b.tema);

/**
 * As linhas do painel "Ver andamento", na ordem do parecer: pronto (tempo e pontos encontrados), lendo
 * (a etapa, há quanto tempo e o último sinal da IA), o que parou a leitura e os que estão na fila. O
 * tempo decorrido é calculado aqui, com o relógio da tela (`agora`, em ms), sem tique do servidor.
 */
export function linhasAndamento(
  estado: Pick<EstadoRevisaoIa, "blocos" | "blocoPausado" | "situacao">,
  agora: number,
): ReadonlyArray<LinhaAndamento> {
  const ordenados = [...estado.blocos].sort((a, b) => a.ordemTema - b.ordemTema);
  // Um tema grande vira mais de um bloco: "Matriz (1 de 2)", para as linhas não parecerem repetidas.
  const porTema = new Map<number, number>();
  for (const b of ordenados) porTema.set(b.ordemTema, (porTema.get(b.ordemTema) ?? 0) + 1);
  const vistos = new Map<number, number>();
  return ordenados.map((b) => {
    const total = porTema.get(b.ordemTema) ?? 1;
    const n = (vistos.get(b.ordemTema) ?? 0) + 1;
    vistos.set(b.ordemTema, n);
    const titulo = total > 1 ? `${tituloDoBloco(b)} (${n} de ${total})` : tituloDoBloco(b);
    const base = {
      id: b.id,
      ordemTema: b.ordemTema,
      transversal: b.tipo === "transversal",
      titulo,
      criterios: b.titulosFichas,
      pendenciasEncontradas: b.pendenciasEncontradas,
    };
    if (b.estado === "pronto") {
      const pontos =
        b.pendenciasEncontradas === 0
          ? "nenhum ponto"
          : plural(b.pendenciasEncontradas, "ponto encontrado", "pontos encontrados");
      const tempo = b.segundos === null ? "" : ` em ${duracao(b.segundos)}`;
      return {
        ...base,
        situacao: "pronto",
        detalhe: `Conferido${tempo}; ${pontos}.`,
        etapaTexto: "",
        telemetria: b.segundos === null ? "" : duracao(b.segundos),
      };
    }
    if (b.estado === "em_andamento") {
      const ha = desde(b.iniciadoEm, agora);
      const sinal = desde(b.ultimaAtividadeEm, agora);
      const etapa = ETAPA[b.etapa ?? "aguardando"];
      const etapaCap = `${etapa.charAt(0).toUpperCase()}${etapa.slice(1)}`;
      const partes = [
        etapaCap,
        ha === null ? "" : `conferindo há ${duracao(ha)}`,
        sinal === null ? "" : `último sinal da IA há ${duracao(sinal)}`,
      ].filter(Boolean);
      const tel = [ha === null ? "" : duracao(ha), sinal === null ? "" : `sinal há ${duracao(sinal)}`].filter(Boolean);
      return {
        ...base,
        situacao: "lendo",
        detalhe: `${partes.join("; ")}.`,
        etapaTexto: etapaCap,
        telemetria: tel.join(" · "),
      };
    }
    if (estado.blocoPausado === b.id && (estado.situacao === "pausada" || estado.situacao === "falhou"))
      return {
        ...base,
        situacao: "pausado",
        detalhe: "A conferência parou neste tema.",
        etapaTexto: "A conferência parou neste tema",
        telemetria: "",
      };
    return { ...base, situacao: "fila", detalhe: "", etapaTexto: "", telemetria: "" };
  });
}

const MILHAR = new Intl.NumberFormat("pt-BR");

/** O rodapé do painel: o modelo, pelo nome (sem o identificador técnico), e o uso somado até aqui. */
export function rodapeAndamento(
  estado: Pick<EstadoRevisaoIa, "modelo" | "uso">,
  modelos: ReadonlyArray<ModeloProvider> = [],
): string {
  const u = estado.uso;
  const uso = `${MILHAR.format(u.entrada + u.cacheLeitura + u.cacheEscrita)} tokens de entrada e ${MILHAR.format(u.saida)} de saída até aqui`;
  const nome = modelos.find((m) => m.id === estado.modelo)?.nome;
  return nome === undefined ? `Uso: ${uso}.` : `Modelo ${nome}. Uso: ${uso}.`;
}

/** "O Claude conferiu 72 critérios e encontrou mais 5 pontos." */
export function textoConclusao(nomeIa: string, r: ResultadoRevisaoPpc, encontrados: number): string {
  const lidos = r.conferidosIa + r.paraConferirIa;
  const achou =
    encontrados === 0 ? "não encontrou pontos novos" : `encontrou mais ${plural(encontrados, "ponto", "pontos")}`;
  return `O ${nomeIa} conferiu ${plural(lidos, "critério", "critérios")} e ${achou}.`;
}

/**
 * As leituras com IA que ficaram por terminar (em andamento ou pausadas), da mais recente para a mais
 * antiga. A preparada e nunca começada não conta: é só a estimativa da faixa.
 */
export const leiturasPorTerminar = (lista: ReadonlyArray<EstadoRevisaoIa>): ReadonlyArray<EstadoRevisaoIa> =>
  lista.filter((e) => e.situacao === "em_andamento" || e.situacao === "pausada");
