/**
 * Os textos do leitor `ifpr://` (M1.6), em funções puras: o selo de vigência, os nomes das relações
 * entre normas e a "citação" que "Copiar citação" põe na área de transferência (o trecho literal e a
 * referência formal, no feitio da ABNT NBR 6023 para legislação).
 */
import type { LinkLido } from "@simplifica-if/contratos-app";
import type { Vigencia } from "../explorar/colecoes.ts";
import { dataCurta, dataPorExtenso } from "../lib/formato.ts";

export type FichaNorma = Extract<LinkLido, { tipo: "norma" }>["resposta"]["dados"];
export type DispositivoLido = Extract<LinkLido, { tipo: "dispositivo" }>["resposta"]["dados"]["dispositivos"][number];
export type Relacao = FichaNorma["relacoes"]["saida"][number];

/* ================================================================== selo de vigência */

export type VarianteSelo = "success" | "error" | "warning" | "info";

export interface Selo {
  readonly rotulo: string;
  readonly variante: VarianteSelo;
  /** A explicação, em linguagem comum. */
  readonly detalhe: string;
  /** A forma do sinal de vigência (`explorar/Vigencia.tsx`); `null` no selo que não é de vigência. */
  readonly sinal: Vigencia | null;
}

const STATUS: Readonly<
  Record<
    string,
    {
      readonly rotulo: string;
      readonly variante: VarianteSelo;
      readonly sinal: Vigencia | null;
    }
  >
> = {
  vigente: { rotulo: "Em vigor", variante: "success", sinal: "vigente" },
  alterada: {
    rotulo: "Em vigor, com alterações",
    variante: "info",
    sinal: "alterada",
  },
  "parcialmente revogada": {
    rotulo: "Revogada em parte",
    variante: "warning",
    sinal: "parcialmente revogada",
  },
  revogada: { rotulo: "Revogada", variante: "error", sinal: "revogada" },
  "ainda-nao-vigente": {
    rotulo: "Ainda não está em vigor",
    variante: "warning",
    sinal: "ainda-nao-vigente",
  },
};

/**
 * Desde quando o estado da norma vale, numa frase que diz o que a data é ("Revogada desde 12/11/2026."):
 * o efeito do evento que o decide, ou o início da vigência.
 */
function quandoDoEstado(ficha: FichaNorma): string | null {
  const { status, eventos, inicio } = ficha.vigencia;
  const tipo =
    status === "revogada" || status === "parcialmente revogada" ? "revoga" : status === "alterada" ? "altera" : null;
  if (tipo !== null) {
    const evento = eventos.filter((e) => e.tipo === tipo && e.ocorreu !== "não").at(-1);
    // sem relação registrada, o estado vem do próprio texto (dispositivo revogado, nota de redação)
    if (evento === undefined) return "É o que o texto consolidado mostra; os atos estão em “Alterada por”.";
    if (evento.efeito_de === null) return null;
    const desde = dataCurta(evento.efeito_de);
    if (status === "revogada") return `Revogada desde ${desde}.`;
    if (status === "parcialmente revogada") return `Revogada em parte desde ${desde}.`;
    return `A alteração mais recente vale desde ${desde}.`;
  }
  if (inicio.aguardando) return "Assinada e ainda não publicada: entra em vigor com a publicação.";
  if (status === "vigente" && inicio.data !== null) return `Em vigor desde ${dataCurta(inicio.data)}.`;
  if (status === "ainda-nao-vigente" && inicio.data !== null) return `Entra em vigor em ${dataCurta(inicio.data)}.`;
  return null;
}

/**
 * Os selos da norma no dia da consulta: o estado (em vigor, revogada, ainda não em vigor…) e, quando a
 * base não o conferiu (stub com status "a confirmar"), "Vigência a confirmar". O detalhe diz desde quando o
 * estado vale e, por último, o dia em que ele foi calculado, cada data com o seu nome.
 */
export function selosDaNorma(ficha: FichaNorma): ReadonlyArray<Selo> {
  const dia = dataCurta(ficha.vigencia.data);
  const selos: Selo[] = [];
  if (ficha.norma.situacao !== "base") {
    selos.push({
      rotulo: ficha.norma.situacao === "stub" ? "Sem o texto na base" : "Referência externa",
      variante: "info",
      detalhe: "A base guarda só a referência desta norma, não o texto.",
      sinal: null,
    });
  }
  const conhecido = STATUS[ficha.vigencia.status];
  if (conhecido !== undefined) {
    const quando = quandoDoEstado(ficha);
    const transicao =
      ficha.vigencia.status === "revogada"
        ? "Norma revogada ainda pode valer em situações de transição: veja as regras de transição."
        : null;
    selos.push({
      rotulo: conhecido.rotulo,
      variante: conhecido.variante,
      sinal: conhecido.sinal,
      detalhe: [quando, transicao, `Situação no dia da consulta, ${dia}.`].filter((p) => p !== null).join(" "),
    });
  }
  if (conhecido === undefined) {
    selos.push({
      rotulo: "Vigência a confirmar",
      variante: "warning",
      sinal: "a confirmar",
      detalhe: "A base não conferiu a situação desta norma; confira na fonte oficial.",
    });
  }
  return selos;
}

/* ================================================================== datas do ato */

/**
 * As datas do ato para o cabeçalho: "Ato de 11/11/2026" (a assinatura) e a publicação oficial só
 * quando a norma a registra, como está ("Publicação no DOU: a confirmar"); no stub, só a data que
 * tem evidência.
 */
export function datasDoCabecalho(
  norma: Pick<FichaNorma["norma"], "id" | "assinada_em" | "publicada_em">,
): ReadonlyArray<string> {
  const partes: string[] = [];
  if (norma.assinada_em !== null) partes.push(`Ato de ${dataCurta(norma.assinada_em)}`);
  if (norma.publicada_em !== null) {
    const onde = norma.id.startsWith("br/") ? "Publicação no DOU" : "Publicação oficial";
    const quando = /^\d{4}-\d{2}-\d{2}/.test(norma.publicada_em) ? dataCurta(norma.publicada_em) : norma.publicada_em;
    partes.push(`${onde}: ${quando}`);
  }
  return partes;
}

/* ================================================================== relações */

/** Como a relação se lê do lado desta norma: "Revoga" (ela é a origem) ou "Revogada por" (o alvo). */
const RELACOES: Readonly<Record<string, { readonly saida: string; readonly entrada: string }>> = {
  revoga: { saida: "Revoga", entrada: "Revogada por" },
  altera: { saida: "Altera", entrada: "Alterada por" },
  regulamenta: { saida: "Regulamenta", entrada: "Regulamentada por" },
  "fundamenta-se-em": { saida: "Fundamenta-se em", entrada: "Serve de fundamento a" },
};

export function nomeDaRelacao(tipo: string, sentido: "saida" | "entrada"): string {
  return RELACOES[tipo]?.[sentido] ?? tipo.replace(/-/g, " ");
}

/** As situações de uma regra de transição na data, em linguagem comum. */
export function situacaoDaTransicao(situacao: string): string {
  switch (situacao) {
    case "a-iniciar":
      return "ainda não começou";
    case "em-curso":
      return "em curso";
    default:
      return "encerrada";
  }
}

/* ================================================================== citação */

/** Quem emite a norma, pelo prefixo do ID: `br/` é a União, `ifpr/` o Instituto. */
function autoria(id: string): string | null {
  if (id.startsWith("br/")) return "BRASIL";
  if (id.startsWith("ifpr/")) return "INSTITUTO FEDERAL DO PARANÁ";
  if (id.startsWith("pr/")) return "PARANÁ";
  return null;
}

const comPonto = (texto: string) => (/[.!?]$/.test(texto.trim()) ? texto.trim() : `${texto.trim()}.`);

/** A referência formal da norma: "BRASIL. Resolução CNE/CP nº 2/2026, de 11 de novembro de 2026. Ementa. Referência da fonte. Disponível em: …". */
export function referenciaDaNorma(norma: FichaNorma["norma"]): string {
  const partes: string[] = [];
  const autor = autoria(norma.id);
  if (autor !== null) partes.push(`${autor}.`);
  const titulo =
    norma.assinada_em !== null && !/\bde \d{1,2} de /.test(norma.titulo)
      ? `${norma.titulo}, de ${dataPorExtenso(norma.assinada_em)}`
      : norma.titulo;
  partes.push(comPonto(titulo));
  if (norma.ementa !== null && norma.ementa.trim() !== "") partes.push(comPonto(norma.ementa));
  if (norma.fonte_referencia !== null) partes.push(comPonto(norma.fonte_referencia));
  if (norma.fonte_url !== null) partes.push(`Disponível em: ${norma.fonte_url}.`);
  return partes.join(" ");
}

const TETO_TRECHO = 2_000;

/** O trecho até `TETO_TRECHO` caracteres, cortado no último espaço antes do limite (sem partir palavra). */
export function trechoLimitado(texto: string): string {
  const limpo = texto.trim();
  if (limpo.length <= TETO_TRECHO) return limpo;
  const corte = limpo.slice(0, TETO_TRECHO + 1);
  const espaco = corte.search(/\s\S*$/);
  return `${(espaco > 0 ? corte.slice(0, espaco) : corte.slice(0, TETO_TRECHO)).trimEnd()} […]`;
}

/**
 * A citação de um dispositivo: o texto literal entre aspas, com o caput herdado e "[…]" em cada salto
 * (do caput do artigo ao parágrafo, do parágrafo ao inciso: o que fica entre eles foi omitido), os
 * incisos e parágrafos subordinados, o nome curto entre parênteses e a referência.
 */
export function citacaoDoDispositivo(opcoes: {
  readonly dispositivo: DispositivoLido;
  readonly norma: FichaNorma["norma"];
  readonly nomeCurto: string;
}): string {
  const { dispositivo, norma, nomeCurto } = opcoes;
  const linhas = [
    ...dispositivo.caput.map((c) => `${c} […]`),
    dispositivo.texto,
    ...dispositivo.subordinados.map((s) => s.texto),
  ];
  return [`“${trechoLimitado(linhas.join("\n"))}”`, `(${nomeCurto})`, "", referenciaDaNorma(norma)].join("\n");
}

/** A citação de um PPC ou de uma seção dele. */
export function citacaoDoPpc(opcoes: {
  readonly curso: string;
  readonly campus: string;
  readonly secao?: { readonly titulo: string; readonly texto: string } | undefined;
}): string {
  const curso = opcoes.curso.trim();
  const referencia = `INSTITUTO FEDERAL DO PARANÁ. Campus ${opcoes.campus}. Projeto Pedagógico do Curso ${curso}.`;
  if (opcoes.secao === undefined) return referencia;
  return [
    `“${trechoLimitado(opcoes.secao.texto)}”`,
    `(PPC do curso ${curso}, Campus ${opcoes.campus}, seção “${opcoes.secao.titulo}”)`,
    "",
    referencia,
  ].join("\n");
}
