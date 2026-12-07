/**
 * Vocabulário único dos critérios da revisão de PPC: modos de execução, escopos, subtipos
 * transversais, estruturas extraídas, temas da UI, criticidades e estados.
 *
 * Fonte única para os contratos Effect Schema (`scripts/base/revisao-ppc/esquemas.ts`), o `kb`,
 * a revisão em `packages/ppc`, o servidor, o MCP e a interface do app (`@simplifica-if/contratos-app`).
 */
import * as Schema from "effect/Schema";

export const MODOS_EXECUCAO = ["hibrido", "ia"] as const;
export type ModoExecucao = (typeof MODOS_EXECUCAO)[number];

export const DESCRICAO_MODO_EXECUCAO: Readonly<
  Record<ModoExecucao, { readonly rotulo: string; readonly descricao: string }>
> = {
  hibrido: {
    rotulo: "Híbrido",
    descricao: "O app confere primeiro em código; se não conseguir concluir, a IA analisa o trecho.",
  },
  ia: {
    rotulo: "IA",
    descricao: "A IA analisa as seções do escopo do critério e o app confere os trechos e as normas citadas.",
  },
};

export const ehModoExecucao = (valor: unknown): valor is ModoExecucao =>
  typeof valor === "string" && (MODOS_EXECUCAO as readonly string[]).includes(valor);

export const esquemaModoExecucao = Schema.Literals(MODOS_EXECUCAO).annotate({
  description: MODOS_EXECUCAO.map((m) => `${m}: ${DESCRICAO_MODO_EXECUCAO[m].descricao}`).join(" "),
});

export const ESCOPOS_CRITERIO = ["local", "transversal"] as const;
export type EscopoCriterio = (typeof ESCOPOS_CRITERIO)[number];

export const DESCRICAO_ESCOPO_CRITERIO: Readonly<
  Record<EscopoCriterio, { readonly rotulo: string; readonly descricao: string }>
> = {
  local: {
    rotulo: "Local",
    descricao: "Confere um conjunto estreito de seções próprias de um tema do PPC.",
  },
  transversal: {
    rotulo: "Transversal",
    descricao: "Cruza duas ou mais seções distintas do PPC para conferir consistência ou coerência.",
  },
};

export const ehEscopoCriterio = (valor: unknown): valor is EscopoCriterio =>
  typeof valor === "string" && (ESCOPOS_CRITERIO as readonly string[]).includes(valor);

export const esquemaEscopoCriterio = Schema.Literals(ESCOPOS_CRITERIO).annotate({
  description: ESCOPOS_CRITERIO.map((e) => `${e}: ${DESCRICAO_ESCOPO_CRITERIO[e].descricao}`).join(" "),
});

export const SUBTIPOS_TRANSVERSAL = ["consistencia", "coerencia"] as const;
export type SubtipoTransversal = (typeof SUBTIPOS_TRANSVERSAL)[number];

export const DESCRICAO_SUBTIPO_TRANSVERSAL: Readonly<
  Record<SubtipoTransversal, { readonly rotulo: string; readonly descricao: string }>
> = {
  consistencia: {
    rotulo: "Consistência",
    descricao: "Cruza dados objetivos entre seções (carga horária, duração, horário, estágio, vagas).",
  },
  coerencia: {
    rotulo: "Coerência",
    descricao: "Confere alinhamento pedagógico e institucional entre seções, exigindo lacuna ou conflito concreto.",
  },
};

export const ehSubtipoTransversal = (valor: unknown): valor is SubtipoTransversal =>
  typeof valor === "string" && (SUBTIPOS_TRANSVERSAL as readonly string[]).includes(valor);

export const esquemaSubtipoTransversal = Schema.Literals(SUBTIPOS_TRANSVERSAL).annotate({
  description: SUBTIPOS_TRANSVERSAL.map((s) => `${s}: ${DESCRICAO_SUBTIPO_TRANSVERSAL[s].descricao}`).join(" "),
});

export const ESTRUTURAS_PPC = ["quadro_identificacao", "matriz_tsv", "indice_ementario"] as const;
export type EstruturaPpc = (typeof ESTRUTURAS_PPC)[number];

export const ehEstruturaPpc = (valor: unknown): valor is EstruturaPpc =>
  typeof valor === "string" && (ESTRUTURAS_PPC as readonly string[]).includes(valor);

export const esquemaEstruturaPpc = Schema.Literals(ESTRUTURAS_PPC).annotate({
  description:
    "quadro_identificacao: quadro resumo de identificação e fatos; matriz_tsv: tabela da matriz curricular em TSV; indice_ementario: índice TSV do ementário.",
});

export const TEMAS_UI_LOCAIS = [
  { id: "identificacao_oferta", titulo: "Identificação e oferta" },
  { id: "justificativa_objetivos", titulo: "Justificativa e objetivos" },
  { id: "concepcao_curso", titulo: "Concepção do curso" },
  { id: "perfil_egresso", titulo: "Perfil do egresso e CNCT" },
  { id: "organizacao_matriz", titulo: "Organização curricular e matriz" },
  { id: "ementario", titulo: "Ementário e bibliografias" },
  { id: "estagio_tfc", titulo: "Estágio, aproveitamento e TFC" },
  { id: "metodologias_avaliacao", titulo: "Metodologias e avaliação" },
  { id: "atendimento_inclusao", titulo: "Atendimento, inclusão e AEE" },
  { id: "equipe_infraestrutura", titulo: "Equipe, gestão e infraestrutura" },
  { id: "base_legal", titulo: "Base legal e referências" },
] as const;

export const TEMAS_UI = [...TEMAS_UI_LOCAIS, { id: "cruzamentos", titulo: "Cruzamentos entre seções" }] as const;

export type TemaUiLocal = (typeof TEMAS_UI_LOCAIS)[number]["id"];
export type TemaUi = (typeof TEMAS_UI)[number]["id"];

const IDS_TEMAS_UI_LOCAIS = [
  "identificacao_oferta",
  "justificativa_objetivos",
  "concepcao_curso",
  "perfil_egresso",
  "organizacao_matriz",
  "ementario",
  "estagio_tfc",
  "metodologias_avaliacao",
  "atendimento_inclusao",
  "equipe_infraestrutura",
  "base_legal",
] as const satisfies readonly TemaUiLocal[];

const IDS_TEMAS_UI = [...IDS_TEMAS_UI_LOCAIS, "cruzamentos"] as const satisfies readonly TemaUi[];

export const ehTemaUiLocal = (valor: unknown): valor is TemaUiLocal =>
  typeof valor === "string" && (IDS_TEMAS_UI_LOCAIS as readonly string[]).includes(valor);

export const ehTemaUi = (valor: unknown): valor is TemaUi =>
  typeof valor === "string" && (IDS_TEMAS_UI as readonly string[]).includes(valor);

export const esquemaTemaUiLocal = Schema.Literals(IDS_TEMAS_UI_LOCAIS);
export const esquemaTemaUi = Schema.Literals(IDS_TEMAS_UI);

const TITULO_POR_TEMA = new Map<string, string>(TEMAS_UI.map((t) => [t.id, t.titulo]));
const ORDEM_POR_TEMA = new Map<string, number>(TEMAS_UI.map((t, indice) => [t.id, indice]));

/** Título legível de um tema da UI (`TEMAS_UI`), ou o próprio ID se desconhecido. */
export const tituloTemaUi = (id: string): string => TITULO_POR_TEMA.get(id) ?? id;

/** Ordem (desde 0) de um tema da UI (`TEMAS_UI`); desconhecido fica no fim. */
export const ordemTemaUi = (id: string): number => ORDEM_POR_TEMA.get(id) ?? TEMAS_UI.length;

const tipoSecao = Schema.String.check(Schema.isPattern(/^[a-z_]+$/));

export const esquemaEscopoLocal = Schema.Struct({
  tipo: Schema.Literal("local"),
  secoes: Schema.Array(tipoSecao).check(Schema.isMinLength(1)),
  estruturas: Schema.optionalKey(Schema.Array(esquemaEstruturaPpc)),
  tema_ui: esquemaTemaUiLocal,
});
export type EscopoFichaLocal = typeof esquemaEscopoLocal.Type;

export const esquemaEscopoTransversal = Schema.Struct({
  tipo: Schema.Literal("transversal"),
  subtipo: esquemaSubtipoTransversal,
  pontas: Schema.Array(tipoSecao).check(Schema.isMinLength(2)),
  estruturas: Schema.optionalKey(Schema.Array(esquemaEstruturaPpc)),
});
export type EscopoFichaTransversal = typeof esquemaEscopoTransversal.Type;

export const esquemaEscopoFicha = Schema.Union([esquemaEscopoLocal, esquemaEscopoTransversal]);
export type EscopoFicha = typeof esquemaEscopoFicha.Type;

export const CRITICIDADES = ["bloqueante", "obrigatorio", "recomendado"] as const;
export type CriticidadeCriterio = (typeof CRITICIDADES)[number];

export const DESCRICAO_CRITICIDADE: Readonly<
  Record<CriticidadeCriterio, { readonly rotulo: string; readonly descricao: string }>
> = {
  bloqueante: {
    rotulo: "Bloqueia a submissão",
    descricao: "Pendência que impede o encaminhamento do PPC à PROENS.",
  },
  obrigatorio: {
    rotulo: "Obrigatório",
    descricao: "Requisito normativo ou institucional obrigatório no PPC.",
  },
  recomendado: {
    rotulo: "Recomendado",
    descricao: "Boa prática ou orientação recomendada, sem caráter bloqueante.",
  },
};

export const ehCriticidadeCriterio = (valor: unknown): valor is CriticidadeCriterio =>
  typeof valor === "string" && (CRITICIDADES as readonly string[]).includes(valor);

export const esquemaCriticidade = Schema.Literals(CRITICIDADES).annotate({
  description: CRITICIDADES.map((c) => `${c}: ${DESCRICAO_CRITICIDADE[c].descricao}`).join(" "),
});

export const ESTADOS_CRITERIO = ["atende", "nao_atende", "a_conferir", "nao_se_aplica"] as const;
export type EstadoCriterioBase = (typeof ESTADOS_CRITERIO)[number];

export const ehEstadoCriterioBase = (valor: unknown): valor is EstadoCriterioBase =>
  typeof valor === "string" && (ESTADOS_CRITERIO as readonly string[]).includes(valor);

export const esquemaEstadoCriterio = Schema.Literals(ESTADOS_CRITERIO).annotate({
  description:
    "atende: critério atendido; nao_atende: pendência identificada; a_conferir: requer verificação humana ou evidência incompleta; nao_se_aplica: não se aplica a este curso/PPC.",
});

export const MOTIVOS_ESCALONAMENTO = ["nao_encontrado", "divergente", "citacao_incerta", "citacao_historica"] as const;
export type MotivoEscalonamento = (typeof MOTIVOS_ESCALONAMENTO)[number];

/** Textos fixos (sem texto do PPC) enviados à IA quando um verificador híbrido escala o critério. */
export const DESCRICAO_MOTIVO_ESCALONAMENTO: Readonly<Record<MotivoEscalonamento, string>> = {
  nao_encontrado: "A verificação automática em código não localizou o dado esperado no texto.",
  divergente: "A verificação automática em código encontrou um valor divergente ou fora do padrão esperado.",
  citacao_incerta: "A verificação automática em código identificou uma citação normativa com confiança menor.",
  citacao_historica:
    "A verificação automática em código encontrou norma revogada junto da sucessora ou em contexto histórico.",
};

export const esquemaMotivoEscalonamento = Schema.Literals(MOTIVOS_ESCALONAMENTO);
