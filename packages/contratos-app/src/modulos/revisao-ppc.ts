/**
 * O contrato do módulo `revisao-ppc` (a tarefa "Revisar um PPC"): a prévia sem IA, a revisão com IA e a
 * lista viva das pendências. Exportado à parte, como `@simplifica-if/contratos-app/modulos/revisao-ppc`:
 * a raiz do pacote só junta o `GrupoRevisaoPpc` ao `GrupoApp` (`contratos.ts`, arquivo de composição).
 */
import {
  CRITICIDADES,
  DESCRICAO_CRITICIDADE,
  DESCRICAO_ESCOPO_CRITERIO,
  DESCRICAO_MODO_EXECUCAO,
  DESCRICAO_MOTIVO_ESCALONAMENTO,
  DESCRICAO_SUBTIPO_TRANSVERSAL,
  ehCriticidadeCriterio,
  ehEscopoCriterio,
  ehSubtipoTransversal,
  ESCOPOS_CRITERIO,
  esquemaEscopoCriterio,
  esquemaModoExecucao,
  esquemaMotivoEscalonamento,
  esquemaSubtipoTransversal,
  MODOS_EXECUCAO,
  MOTIVOS_ESCALONAMENTO,
  SUBTIPOS_TRANSVERSAL,
  TEMAS_UI,
  TEMAS_UI_LOCAIS,
  type CriticidadeCriterio,
  type EscopoCriterio,
  type ModoExecucao,
  type MotivoEscalonamento,
  type SubtipoTransversal,
  type TemaUi,
  type TemaUiLocal,
} from "@simplifica-if/kb/revisao-ppc/constantes";
import { Ancora } from "@simplifica-if/mcp/grupo-leitura";
import { FalhaProvider } from "@simplifica-if/motor/erros";
import { NivelEsforco } from "@simplifica-if/motor/estados-provider";
import { Provider } from "@simplifica-if/motor/eventos";
import * as Schema from "effect/Schema";
import { Rpc, RpcGroup } from "effect/rpc";
import { FalhaPasta } from "../pasta.ts";
import { AvisoNaoAceito } from "../preferencias.ts";

export {
  CRITICIDADES,
  DESCRICAO_CRITICIDADE,
  DESCRICAO_ESCOPO_CRITERIO,
  DESCRICAO_MODO_EXECUCAO,
  DESCRICAO_MOTIVO_ESCALONAMENTO,
  DESCRICAO_SUBTIPO_TRANSVERSAL,
  ehCriticidadeCriterio,
  ehEscopoCriterio,
  ehSubtipoTransversal,
  ESCOPOS_CRITERIO,
  MODOS_EXECUCAO,
  MOTIVOS_ESCALONAMENTO,
  SUBTIPOS_TRANSVERSAL,
  TEMAS_UI,
  TEMAS_UI_LOCAIS,
  type CriticidadeCriterio,
  type EscopoCriterio,
  type ModoExecucao,
  type MotivoEscalonamento,
  type SubtipoTransversal,
  type TemaUi,
  type TemaUiLocal,
};

/** Uma fonte da pendência, legível para quem não conhece o `ifpr://`: nome e dispositivo, e o endereço oficial. */
export const FonteRevisao = Schema.Struct({
  /** O título ou a citação da norma, com o dispositivo ("Nota Técnica PROENS/IFPR nº 1/2025"); nunca o ID. */
  rotulo: Schema.String,
  /** Endereço oficial (http), quando a base o registra. */
  url: Schema.NullOr(Schema.String),
  /** O link `ifpr://` (abre no painel de leitura). */
  link: Schema.String,
});

/** Uma evidência literal localizada no PPC: seção e trecho (e papel curto opcional em cruzamentos). */
export const EvidenciaRevisao = Schema.Struct({
  secao: Schema.NullOr(Schema.String),
  trecho: Schema.String,
  papel: Schema.optionalKey(Schema.String),
});
export type EvidenciaRevisao = typeof EvidenciaRevisao.Type;

export const PendenciaRevisao = Schema.Struct({
  /** A ficha da revisão de PPC (`referencias-vigencia-atualizada`) ou `TRIAGEM`. Código interno: a interface mostra `tituloFicha`. */
  ficha: Schema.String,
  /** O título humano da ficha (nunca o código). */
  tituloFicha: Schema.String,
  /** `local`: critério de uma parte do PPC; `transversal`: cruzamento entre duas ou mais seções. */
  escopo: esquemaEscopoCriterio,
  /** O tema na navegação da interface, e a posição dele (0 = "Antes de começar", 12 = "Cruzamentos entre seções"). */
  tema: Schema.String,
  ordemTema: Schema.Number,
  /** `nao_atende`: pendência; `a_conferir`: a pessoa confere (nunca é erro afirmado). */
  estado: Schema.Literals(["nao_atende", "a_conferir"]),
  /** O problema numa frase: o título da linha. */
  titulo: Schema.String,
  /** O resto da explicação (o raciocínio da IA, a regra de transição); `null` quando o título diz tudo. */
  explicacao: Schema.NullOr(Schema.String),
  /** O que falta no PPC, item a item; vazio quando a pendência não é de ausência. */
  faltas: Schema.Array(Schema.String),
  /**
   * O que a IA disse não ter recebido e de que a decisão dependia (o limite da leitura, não do PPC):
   * uma nota à parte na tela.
   */
  naoVisto: Schema.Array(Schema.String),
  oQueFazer: Schema.String,
  /** As evidências literais localizadas no PPC (1 nas locais; 2+ nos cruzamentos transversais). */
  evidencias: Schema.Array(EvidenciaRevisao),
  /**
   * A seção que a pendência julga inteira quando `evidencias` está vazia (ex.: ementário); nula nos outros
   * casos. O "Ver no PPC" abre no título dela.
   */
  secaoAlvo: Schema.NullOr(Schema.String),
  fontes: Schema.Array(FonteRevisao),
  /** Outras fichas que apontam o mesmo trecho ou a mesma norma ausente ("Também em …"). */
  tambemEm: Schema.Array(Schema.Struct({ ficha: Schema.String, titulo: Schema.String })),
  /** `codigo`: conferido pela base; `ia`: avaliação da IA, com trechos e normas conferidos pelo app. */
  origem: Schema.Literals(["codigo", "ia"]),
  /**
   * A pendência existe porque o curso não foi identificado no CNCT (denominação, eixo, carga horária,
   * ingresso, legislação profissional): a interface as junta em "Qual é o curso?", que chama
   * `revisaoPpc.trocarCurso` com o `cnct` escolhido.
   */
  dependeDoCurso: Schema.Boolean,
});
export type PendenciaRevisao = typeof PendenciaRevisao.Type;

/**
 * A situação de um critério: a decisão (`atende`, `nao_atende`, `a_conferir`, `nao_se_aplica`) ou
 * `nao_lido`, que ninguém decidiu ainda (ficha S ou J sem a revisão com IA, ou fora do modo rápido).
 */
export const EstadoCriterio = Schema.Literals(["atende", "nao_atende", "a_conferir", "nao_se_aplica", "nao_lido"]);
export type EstadoCriterio = typeof EstadoCriterio.Type;

/** Um critério da revisão (uma ficha da base), com a decisão do código, a da IA ou `nao_lido`. */
export const CriterioRevisao = Schema.Struct({
  ficha: Schema.String,
  /** O título humano da ficha (nunca o código). */
  titulo: Schema.String,
  escopo: esquemaEscopoCriterio,
  tema: Schema.String,
  ordemTema: Schema.Number,
  estado: EstadoCriterio,
  /** O que a decisão diz; vazio no `nao_lido`. */
  mensagem: Schema.String,
  /** Quem decidiu (no `nao_lido`, quem decide: a IA). */
  origem: Schema.Literals(["codigo", "ia"]),
  /** Motivos fixos (sem texto do PPC) quando o verificador em código pediu escalonamento para a IA. */
  escalarParaIa: Schema.optionalKey(Schema.Array(esquemaMotivoEscalonamento)),
});
export type CriterioRevisao = typeof CriterioRevisao.Type;

export const LeituraIaRevisao = Schema.Literals(["nenhuma", "parcial", "completa"]);
export type LeituraIaRevisao = typeof LeituraIaRevisao.Type;

/**
 * O resultado de uma revisão: os arquivos, o curso, a régua e as contagens. As pendências não vêm aqui:
 * a lista viva (`ListaPendencias.pendencias`) é a única cópia delas.
 */
export const ResultadoRevisaoPpc = Schema.Struct({
  arquivoOriginal: Schema.String,
  curso: Schema.Struct({
    cnct: Schema.NullOr(Schema.Struct({ slug: Schema.String, denominacao: Schema.String })),
    forma: Schema.NullOr(Schema.String),
    origem: Schema.Literals(["documento", "pessoa"]),
  }),
  /**
   * A régua: todos os critérios da revisão (as fichas da base), na ordem dos temas, cada um com a decisão
   * ou `nao_lido`. `criterios.length === totalCriterios`.
   */
  criterios: Schema.Array(CriterioRevisao),
  /** Quantos critérios o código conferiu (as fichas híbridas decididas em código), de quantos a revisão tem. */
  conferidos: Schema.Number,
  /** Quantos a IA decidiu (0 na pré-conferência), quantos foram à IA e ficaram para conferir, e os títulos dos que ficaram de fora (modo rápido). */
  conferidosIa: Schema.Number,
  paraConferirIa: Schema.Number,
  foraDaRevisao: Schema.Array(Schema.String),
  totalCriterios: Schema.Number,
  /**
   * Quanto a leitura com IA cobriu: `nenhuma` (só a pré-conferência), `parcial` (os blocos prontos de
   * uma leitura em andamento, pausada ou encerrada antes do fim) ou `completa`.
   */
  leituraIa: LeituraIaRevisao,
  /** O dia em que a revisão calculou a vigência das normas (AAAA-MM-DD). */
  dataBase: Schema.String,
});
export type ResultadoRevisaoPpc = typeof ResultadoRevisaoPpc.Type;

/** As etapas da leitura do PPC, na ordem em que começam. */
export const EtapaLeituraPpc = Schema.Literals(["lendo", "identificando", "conferindo"]);
export type EtapaLeituraPpc = typeof EtapaLeituraPpc.Type;

/**
 * O andamento de `revisaoPpc.revisar`: cada etapa quando ela começa (`lendo` o documento,
 * `identificando` o curso no CNCT, `conferindo` os critérios automáticos, `gravando` a cópia
 * comentada) e, no fim, `pronto` com o id da lista viva (`revisaoPpc.lista` a abre).
 */
export const EventoRevisaoPpc = Schema.Union([
  Schema.Struct({ tipo: Schema.Literal("etapa"), etapa: EtapaLeituraPpc }),
  Schema.Struct({ tipo: Schema.Literal("pronto"), lista: Schema.String }),
]);
export type EventoRevisaoPpc = typeof EventoRevisaoPpc.Type;

/** A revisão não terminou; `motivo` é a frase para a pessoa (arquivo grande, protegido, corrompido, tempo). */
export class FalhaRevisaoPpc extends Schema.TaggedError<FalhaRevisaoPpc>()("FalhaRevisaoPpc", {
  arquivo: Schema.String,
  motivo: Schema.String,
  /**
   * O arquivo não está liberado nesta execução do app (a liberação vale até fechar o app): a interface
   * pede para escolher o mesmo arquivo de novo e repete a ação.
   */
  escolherDeNovo: Schema.optionalKey(Schema.Boolean),
}) {
  override get message(): string {
    return this.motivo;
  }
}

export const ehFalhaRevisaoPpc = Schema.is(FalhaRevisaoPpc);

/* ---------------------------------------------------------------- revisão com IA (etapa 4) */

/**
 * `rapido`: as fichas que bloqueiam a submissão e os temas que mais devolvem; `completo`: todas as S e J
 * (as que pedem leitura: `totalCriterios - conferidos` do resultado, número que vem da base).
 */
export const ModoRevisaoIa = Schema.Literals(["rapido", "completo"]);
export type ModoRevisaoIa = typeof ModoRevisaoIa.Type;

/** O que a revisão deve gastar, mostrado antes de começar (método em `apps/server/src/revisao-ppc/estimativa.ts`). */
export const EstimativaRevisaoIa = Schema.Struct({
  provider: Provider,
  blocos: Schema.Number,
  fichas: Schema.Number,
  tokensEntrada: Schema.Number,
  tokensSaida: Schema.Number,
  minutos: Schema.Number,
  /** US$ equivalentes na API, quando o preço do modelo é conhecido (Claude). */
  custoUsd: Schema.NullOr(Schema.Number),
  percentualJanela: Schema.Number,
  /** De que é a porcentagem, como a frase a diz: "do limite de 5 horas do plano Pro", "da cota diária do plano gratuito". */
  limiteDoPlano: Schema.String,
});
export type EstimativaRevisaoIa = typeof EstimativaRevisaoIa.Type;

export const UsoRevisaoIa = Schema.Struct({
  entrada: Schema.Number,
  saida: Schema.Number,
  cacheLeitura: Schema.Number,
  cacheEscrita: Schema.Number,
  custoUsd: Schema.Number,
});
export type UsoRevisaoIa = typeof UsoRevisaoIa.Type;

/**
 * O que um bloco em andamento está fazendo: `aguardando` a primeira resposta da IA, `recebendo` o
 * texto, o app `conferindo` a resposta ou a `nova_tentativa` com os problemas da primeira.
 */
export const EtapaBlocoIa = Schema.Literals(["aguardando", "recebendo", "conferindo", "nova_tentativa"]);
export type EtapaBlocoIa = typeof EtapaBlocoIa.Type;

/** Um bloco da revisão: um lote `local` (com alvos isolados por ficha) ou um bloco `transversal`, numa sessão curta do provider. */
export const BlocoRevisaoIa = Schema.Struct({
  id: Schema.String,
  tipo: Schema.Literals(["local", "transversal"]),
  tema: Schema.String,
  ordemTema: Schema.Number,
  fichas: Schema.Number,
  /** Os títulos humanos dos critérios do bloco (nunca o código). */
  titulosFichas: Schema.Array(Schema.String),
  estado: Schema.Literals(["pendente", "em_andamento", "pronto"]),
  /** Só no `em_andamento`. */
  etapa: Schema.NullOr(EtapaBlocoIa),
  /** Quando o bloco começou nesta execução e quando a IA deu sinal de vida pela última vez (ISO). */
  iniciadoEm: Schema.NullOr(Schema.String),
  ultimaAtividadeEm: Schema.NullOr(Schema.String),
  /** Fichas que ficaram "a conferir" porque a resposta não passou na conferência. */
  naoConferidas: Schema.Number,
  /** Nos blocos prontos: quantos pontos (para corrigir ou conferir) o bloco encontrou. */
  pendenciasEncontradas: Schema.Number,
  segundos: Schema.NullOr(Schema.Number),
});
export type BlocoRevisaoIa = typeof BlocoRevisaoIa.Type;

/**
 * - `preparada`: o plano e a estimativa prontos, esperando a confirmação;
 * - `em_andamento`, `pausada` (limite de taxa, cota, provider caído, app fechado ou a pedido; `motivo`
 *   diz qual), `concluida` (com `resultado`) ou `falhou` (`motivo`).
 */
export const SituacaoRevisaoIa = Schema.Literals(["preparada", "em_andamento", "pausada", "concluida", "falhou"]);
export type SituacaoRevisaoIa = typeof SituacaoRevisaoIa.Type;

export const EstadoRevisaoIa = Schema.Struct({
  id: Schema.String,
  /** A lista viva de onde a leitura nasceu; nula se a lista saiu (apagada, expirada ou substituída). */
  lista: Schema.NullOr(Schema.String),
  /** O arquivo da lista quando a leitura foi preparada. */
  arquivoOriginal: Schema.String,
  provider: Provider,
  modelo: Schema.NullOr(Schema.String),
  modo: ModoRevisaoIa,
  situacao: SituacaoRevisaoIa,
  motivo: Schema.NullOr(Schema.String),
  /**
   * A pausa veio do limite de uso da assinatura (cota ou limite de taxa): a pessoa espera a janela ou
   * continua com outra IA (`revisaoPpc.continuarIaCom`). O serviço fora do ar não conta.
   */
  limite: Schema.Boolean,
  /** O bloco que parou a leitura (tempo, falha do provider), ao lado do `motivo`; só em memória. */
  blocoPausado: Schema.NullOr(Schema.String),
  blocos: Schema.Array(BlocoRevisaoIa),
  estimativa: EstimativaRevisaoIa,
  uso: UsoRevisaoIa,
  resultado: Schema.NullOr(ResultadoRevisaoPpc),
  criadaEm: Schema.String,
  atualizadaEm: Schema.String,
});
export type EstadoRevisaoIa = typeof EstadoRevisaoIa.Type;

const EntradaRevisaoIa = Schema.Struct({ revisao: Schema.String });

/* ---------------------------------------------------------------- lista viva e conversa (etapa 5b) */

/**
 * A situação de uma pendência na lista viva: `aberta`; `resolvida` (a pessoa marca "Feito", ou a
 * revisão do arquivo novo decide); `contestada_aceita` (retirada: a resposta da IA trouxe trecho ou
 * norma que o app conferiu) e `contestada_mantida` (a discordância fica registrada).
 */
export const SituacaoPendencia = Schema.Literals(["aberta", "resolvida", "contestada_aceita", "contestada_mantida"]);
export type SituacaoPendencia = typeof SituacaoPendencia.Type;

export const AcaoPendencia = Schema.Literals(["marcar", "contestar", "sugerir", "revisarDeNovo"]);
export type AcaoPendencia = typeof AcaoPendencia.Type;

/** Um passo do histórico de uma pendência, com o uso da IA quando houve. */
export const EventoPendencia = Schema.Struct({
  em: Schema.String,
  acao: AcaoPendencia,
  situacao: SituacaoPendencia,
  /** A frase para a pessoa (o que mudou e por quê). */
  texto: Schema.String,
  /** O motivo escrito pela pessoa, na contestação. */
  motivo: Schema.NullOr(Schema.String),
  uso: Schema.NullOr(UsoRevisaoIa),
});
export type EventoPendencia = typeof EventoPendencia.Type;

/** A redação sugerida pela IA, com os fatos que o app não conferiu. Nunca aplicada ao documento. */
export const SugestaoTexto = Schema.Struct({
  texto: Schema.String,
  observacao: Schema.String,
  completar: Schema.Array(Schema.String),
  naoConferidos: Schema.Array(
    Schema.Struct({ fato: Schema.String, tipo: Schema.Literals(["numero", "norma", "nome", "sigla", "data"]) }),
  ),
});
export type SugestaoTexto = typeof SugestaoTexto.Type;

export const PendenciaViva = Schema.Struct({
  chave: Schema.String,
  pendencia: PendenciaRevisao,
  situacao: SituacaoPendencia,
  /** Quem decidiu a `resolvida`: a palavra da pessoa ou a revisão do arquivo novo. */
  resolvidaPor: Schema.NullOr(Schema.Literals(["pessoa", "revisarDeNovo"])),
  historico: Schema.Array(EventoPendencia),
  sugestao: Schema.NullOr(SugestaoTexto),
  /** "Discordo…" e "Sugerir texto" valem para fichas da revisão (não para a triagem). */
  aceitaIa: Schema.Boolean,
  /**
   * A IA que julgou a pendência da leitura com IA ("julgada pelo Claude"); nula nas do código e nas de
   * antes de a leitura gravar a IA de cada bloco.
   */
  julgadaPor: Schema.NullOr(Provider),
  /**
   * O modelo usado no julgamento da pendência pela IA (nome legível ou id); nulo nas do código.
   */
  julgadaModelo: Schema.NullOr(Schema.String),
});
export type PendenciaViva = typeof PendenciaViva.Type;

export const ListaPendencias = Schema.Struct({
  id: Schema.String,
  arquivoOriginal: Schema.String,
  sha256: Schema.String,
  /** A revisão com IA de onde a lista veio, ou nulo (só a pré-conferência). */
  revisao: Schema.NullOr(Schema.String),
  provider: Schema.NullOr(Provider),
  resultado: ResultadoRevisaoPpc,
  /**
   * As conversas ao lado desta revisão, na ordem em que se abriram ("Conversas desta revisão"). Cada uma tem
   * a sua pasta, com o Markdown do PPC, que fica no computador quando a revisão é apagada; `pendencia` é a
   * chave da pendência de que ela nasceu ("Conversar sobre esta pendência" a retoma), nula na conversa geral.
   * `titulo` é o da conversa (vazio antes de a primeira mensagem dar um). A conversa que continuou com outra
   * IA aparece pela continuação.
   */
  conversas: Schema.Array(
    Schema.Struct({
      conversa: Schema.String,
      pasta: Schema.String,
      pendencia: Schema.NullOr(Schema.String),
      titulo: Schema.String,
    }),
  ),
  pendencias: Schema.Array(PendenciaViva),
  /** O uso somado das ações com IA desta lista. */
  uso: UsoRevisaoIa,
  criadaEm: Schema.String,
  atualizadaEm: Schema.String,
});
export type ListaPendencias = typeof ListaPendencias.Type;

/** A estimativa de uma ação com IA, mostrada antes de confirmar. */
export const EstimativaAcao = Schema.Struct({
  provider: Provider,
  tokensEntrada: Schema.Number,
  tokensSaida: Schema.Number,
  segundos: Schema.Number,
  custoUsd: Schema.NullOr(Schema.Number),
});
export type EstimativaAcao = typeof EstimativaAcao.Type;

const EntradaLista = Schema.Struct({ lista: Schema.String });

/**
 * Uma marcação de pendência localizada no Markdown do PPC (`DocumentoRevisado`): evita que a interface
 * faça parsing de IDs para ligar a âncora (`p-<chave>` ou `p-<chave>~<i>`) à pendência viva.
 */
export const MarcacaoPendenciaDocumento = Schema.Struct({
  /** O `id` da âncora correspondente em `ancoras` (`p-<chave>` nas locais, `p-<chave>~<i>` nas transversais). */
  id: Schema.String,
  /** A chave da pendência viva (`viva.chave`). */
  chave: Schema.String,
  /** O trecho literal para realce; nulo quando a marcação aponta o título da seção inteira. */
  texto: Schema.NullOr(Schema.String),
  escopo: esquemaEscopoCriterio,
  /** A seção do PPC onde a evidência está, quando conhecida. */
  secao: Schema.NullOr(Schema.String),
  /** Índice 0-based da ponta dentro das evidências localizadas desta pendência (0 em locais). */
  indice: Schema.Number,
  /** Total de pontas localizadas desta pendência no documento (1 em locais). */
  total: Schema.Number,
});
export type MarcacaoPendenciaDocumento = typeof MarcacaoPendenciaDocumento.Type;

/** Uma seção do quadro de identificação extraída em código do PPC. */
export const SecaoQuadroExtraida = Schema.Struct({
  titulo: Schema.String,
  tipo: Schema.String,
  valor: Schema.String,
  linhaInicio: Schema.Number,
  cortadoParaIa: Schema.Boolean,
});
export type SecaoQuadroExtraida = typeof SecaoQuadroExtraida.Type;

/** Um valor alternativo de um fato extraído em outra linha do PPC. */
export const AlternativaFatoPpc = Schema.Struct({
  valor: Schema.String,
  linha: Schema.Number,
});
export type AlternativaFatoPpc = typeof AlternativaFatoPpc.Type;

/** Um fato extraído em código do PPC (carga horária total, estágio), com linha de origem e alternativas. */
export const FatoExtraidoPpc = Schema.Struct({
  fato: Schema.String,
  valor: Schema.String,
  unidade: Schema.NullOr(Schema.String),
  linha: Schema.Number,
  trechoFonte: Schema.String,
  regra: Schema.String,
  alternativas: Schema.Array(AlternativaFatoPpc),
});
export type FatoExtraidoPpc = typeof FatoExtraidoPpc.Type;

const NumerosPorCampo = Schema.Record(Schema.String, Schema.Number);

/** Um componente na matriz estruturada extraída do `.docx`. */
export const ComponenteMatrizEstruturada = Schema.Struct({
  nome: Schema.String,
  aulasSemanais: Schema.NullOr(Schema.Number),
  chHoraAula: Schema.NullOr(Schema.Number),
  chHoraRelogio: Schema.NullOr(Schema.Number),
  chTotal: Schema.NullOr(Schema.Number),
  chFtp: Schema.NullOr(Schema.Number),
  chFgb: Schema.NullOr(Schema.Number),
  chNp: Schema.NullOr(Schema.Number),
  chTeorica: Schema.NullOr(Schema.Number),
  chPratica: Schema.NullOr(Schema.Number),
});
export type ComponenteMatrizEstruturada = typeof ComponenteMatrizEstruturada.Type;

/** Um período/ano na matriz estruturada, com subtotais declarados vs. somas calculadas. */
export const PeriodoMatrizEstruturada = Schema.Struct({
  nome: Schema.String,
  componentes: Schema.Array(ComponenteMatrizEstruturada),
  subtotaisDeclarados: NumerosPorCampo,
  subtotaisCalculados: NumerosPorCampo,
});
export type PeriodoMatrizEstruturada = typeof PeriodoMatrizEstruturada.Type;

/** Linha-modelo da matriz fora dos períodos (estágio supervisionado, atividades complementares). */
export const LinhaModeloMatrizEstruturada = Schema.Struct({
  nome: Schema.String,
  chHoraAula: Schema.NullOr(Schema.Number),
  chHoraRelogio: Schema.NullOr(Schema.Number),
  chTotal: Schema.NullOr(Schema.Number),
  chFtp: Schema.NullOr(Schema.Number),
  chFgb: Schema.NullOr(Schema.Number),
  chNp: Schema.NullOr(Schema.Number),
});
export type LinhaModeloMatrizEstruturada = typeof LinhaModeloMatrizEstruturada.Type;

/** Divergência aritmética entre um subtotal/total declarado na tabela e a soma calculada dos componentes. */
export const DivergenciaMatriz = Schema.Struct({
  escopo: Schema.String,
  campo: Schema.String,
  declarado: Schema.Number,
  calculado: Schema.Number,
});
export type DivergenciaMatriz = typeof DivergenciaMatriz.Type;

/** Matriz curricular estruturada extraída diretamente das tabelas do `.docx`. */
export const MatrizEstruturadaPpc = Schema.Struct({
  formato: Schema.Literals(["legacy", "nucleos_ftp_fgb_np", "periodos"]),
  minutosHoraAula: Schema.NullOr(Schema.Number),
  semanasAnoLetivo: Schema.NullOr(Schema.Number),
  periodos: Schema.Array(PeriodoMatrizEstruturada),
  linhasModelo: Schema.Array(LinhaModeloMatrizEstruturada),
  totaisDeclarados: NumerosPorCampo,
  totaisCalculados: NumerosPorCampo,
  divergencias: Schema.Array(DivergenciaMatriz),
});
export type MatrizEstruturadaPpc = typeof MatrizEstruturadaPpc.Type;

/** A matriz curricular extraída das tabelas do PPC, preservando o alinhamento das colunas. */
export const MatrizExtraida = Schema.Struct({
  origem: Schema.NullOr(Schema.Literals(["matriz_curricular", "organizacao_curricular"])),
  linhaInicio: Schema.NullOr(Schema.Number),
  linhas: Schema.Array(Schema.Array(Schema.String)),
  componentes: Schema.Array(Schema.String),
  cortadaParaIa: Schema.Boolean,
  estruturada: Schema.NullOr(MatrizEstruturadaPpc),
});
export type MatrizExtraida = typeof MatrizExtraida.Type;

export const DATA_URL_IMAGEM_BITMAP_REGEX = /^data:image\/(?:png|jpeg|gif|bmp|webp);base64,[A-Za-z0-9+/=]+$/;

const DataUrlImagemBitmap = Schema.String.check(Schema.isPattern(DATA_URL_IMAGEM_BITMAP_REGEX));

/** A representação gráfica do processo formativo extraída do `.docx`. */
export const RepresentacaoGraficaExtraida = Schema.Struct({
  secao: Schema.String,
  metodo: Schema.Literals([
    "bitmap",
    "vetorial_arquivo_cru",
    "vetorial_nao_renderizada",
    "figura_nao_localizada",
    "falha_imagem_ausente",
  ]),
  temBitmap: Schema.Boolean,
  temDesenhosVetoriais: Schema.Boolean,
  extensao: Schema.NullOr(Schema.String),
  tamanhoBytes: Schema.NullOr(Schema.Number),
  textoAlternativo: Schema.String,
  dataUrl: Schema.NullOr(DataUrlImagemBitmap),
  imagemOmitidaPorTamanho: Schema.Boolean,
});
export type RepresentacaoGraficaExtraida = typeof RepresentacaoGraficaExtraida.Type;

/** Metadados ricos persistidos da conversão do `.docx` (matriz estruturada e representação gráfica). */
export const DadosConversaoPpc = Schema.Struct({
  matriz: Schema.NullOr(MatrizEstruturadaPpc),
  representacaoGrafica: Schema.NullOr(RepresentacaoGraficaExtraida),
});
export type DadosConversaoPpc = typeof DadosConversaoPpc.Type;

/** Uma norma reconhecida nas citações do PPC, com vigência e presença nas referências. */
export const NormaCitadaExtraida = Schema.Struct({
  id: Schema.String,
  titulo: Schema.String,
  situacao: Schema.Literals([
    "vigente",
    "alterada",
    "parcialmente revogada",
    "revogada",
    "ainda-nao-vigente",
    "a confirmar",
  ]),
  origemBase: Schema.Literals(["base", "stub", "externo", "fora"]),
  ocorrencias: Schema.Number,
  primeiraLinha: Schema.Number,
  nasReferencias: Schema.Boolean,
  segura: Schema.Boolean,
  regra: Schema.String,
});
export type NormaCitadaExtraida = typeof NormaCitadaExtraida.Type;

/** Uma citação normativa que o extrator encontrou mas não conseguiu resolver para um ato único. */
export const CitacaoNaoResolvidaExtraida = Schema.Struct({
  trecho: Schema.String,
  linha: Schema.Number,
  regra: Schema.String,
});
export type CitacaoNaoResolvidaExtraida = typeof CitacaoNaoResolvidaExtraida.Type;

/** Normas citadas e citações não resolvidas extraídas em código do PPC. */
export const NormasExtraidas = Schema.Struct({
  normas: Schema.Array(NormaCitadaExtraida),
  naoResolvidas: Schema.Array(CitacaoNaoResolvidaExtraida),
});
export type NormasExtraidas = typeof NormasExtraidas.Type;

/** Uma seção do PPC com o tipo classificado e a origem da classificação. */
export const SecaoClassificadaExtraida = Schema.Struct({
  titulo: Schema.String,
  tipo: Schema.String,
  rotuloTipo: Schema.String,
  origem: Schema.Literals(["titulo", "numeracao", "contexto", "pretextual"]),
  linhaInicio: Schema.Number,
  linhaFim: Schema.Number,
});
export type SecaoClassificadaExtraida = typeof SecaoClassificadaExtraida.Type;

/** Uma das 14 seções esperadas do modelo de PPC técnico da PROENS. */
export const SecaoEsperadaExtraida = Schema.Struct({
  tipo: Schema.String,
  nome: Schema.String,
  encontrada: Schema.Boolean,
  linhaInicio: Schema.NullOr(Schema.Number),
});
export type SecaoEsperadaExtraida = typeof SecaoEsperadaExtraida.Type;

/** Mapa de classificação de seções e checklist das seções esperadas do modelo. */
export const SecoesExtraidas = Schema.Struct({
  classificadas: Schema.Array(SecaoClassificadaExtraida),
  esperadas: Schema.Array(SecaoEsperadaExtraida),
});
export type SecoesExtraidas = typeof SecoesExtraidas.Type;

/** Um componente do ementário extraído em código, com ementa, referências e sinais de leitura. */
export const ComponenteEmentarioExtraido = Schema.Struct({
  nome: Schema.String,
  linha: Schema.Number,
  ementa: Schema.Array(Schema.String),
  basicas: Schema.Array(Schema.String),
  complementares: Schema.Array(Schema.String),
  separado: Schema.Boolean,
  foraDoTeto: Schema.Boolean,
});
export type ComponenteEmentarioExtraido = typeof ComponenteEmentarioExtraido.Type;

/** O ementário extraído em código, com cobertura, bibliografia agrupada e lista de componentes. */
export const EmentarioExtraido = Schema.Struct({
  linhaInicio: Schema.NullOr(Schema.Number),
  esperados: Schema.Number,
  separados: Schema.Number,
  abaixoDaCoberturaMinima: Schema.Boolean,
  bibliografiaAgrupada: Schema.NullOr(Schema.Struct({ texto: Schema.String, linhaInicio: Schema.Number })),
  componentes: Schema.Array(ComponenteEmentarioExtraido),
});
export type EmentarioExtraido = typeof EmentarioExtraido.Type;

/**
 * Os dados estruturados que o código extrai de forma determinística do PPC (dados gerais, matriz
 * curricular, representação gráfica, ementário, normas citadas e mapa de seções classificadas),
 * exibidos para revisão rápida e conferência de erros de leitura.
 */
export const ExtracaoPpc = Schema.Struct({
  quadro: Schema.Struct({
    secoes: Schema.Array(SecaoQuadroExtraida),
    fatos: Schema.Array(FatoExtraidoPpc),
    cortadoParaIa: Schema.Boolean,
  }),
  matriz: MatrizExtraida,
  representacaoGrafica: Schema.NullOr(RepresentacaoGraficaExtraida),
  ementario: EmentarioExtraido,
  normas: NormasExtraidas,
  secoes: SecoesExtraidas,
});
export type ExtracaoPpc = typeof ExtracaoPpc.Type;

/**
 * O PPC revisado, para o leitor (`ifpr://revisao-ppc/<lista>/<versão>#p-<chave>`): o Markdown convertido do `.docx`
 * que a lista guarda, com as seções, as marcações das pendências e a extração determinística do documento.
 */
export const DocumentoRevisado = Schema.Struct({
  /** O nome do arquivo `.docx` importado. */
  titulo: Schema.String,
  markdown: Schema.String,
  /** As seções (`secao-<n>`) e as âncoras das pendências (`p-<chave>` / `p-<chave>~<i>`), na ordem do documento. */
  ancoras: Schema.Array(Ancora),
  /** Metadados de cada marcação de pendência no documento, ligando `id` da âncora à `chave` da pendência. */
  marcacoes: Schema.Array(MarcacaoPendenciaDocumento),
  /** Dados gerais, matriz curricular, representação gráfica, ementário, normas citadas e mapa de seções extraídos em código. */
  extracao: ExtracaoPpc,
});
export type DocumentoRevisado = typeof DocumentoRevisado.Type;

/**
 * A ficha de um critério da revisão (`ifpr://revisao-ppc/<lista>/criterio/<ID>`), em linguagem de quem
 * revisa: o que confere, por que (as normas, com a situação de vigência na data da base), o que conta
 * como atendido e como não atendido, quando fica "a conferir", como o app confere e o estado neste PPC.
 * É critério da tarefa, não fonte normativa.
 */
export const FichaCriterio = Schema.Struct({
  /** O código da ficha (`formacao-pedagogica-docente`). */
  id: Schema.String,
  titulo: Schema.String,
  /** `BLOQ`, `OBRIG` ou `REC`; `null` se a ficha não diz. */
  criticidade: Schema.NullOr(Schema.String),
  /** O que o critério confere (a pergunta da ficha). */
  pergunta: Schema.NullOr(Schema.String),
  /**
   * As referências que fundamentam o critério, uma por referência, com os dispositivos na ordem da ficha:
   * uma norma da base, o CNCT (`cnct:catalogo`) ou uma referência externa, sem texto na base
   * (`externo:abnt/nbr/6023`).
   */
  normas: Schema.Array(
    Schema.Struct({
      /** O ID na ficha (`br/cne-cp/res/2026/2`, `cnct:catalogo`, `externo:ifpr/pdi`). */
      norma: Schema.String,
      tipo: Schema.Literals(["norma", "cnct", "externo"]),
      /**
       * O título (da base; o do CNCT, com o curso da revisão quando há); `null` se a base não tem a norma.
       */
      titulo: Schema.NullOr(Schema.String),
      /** Onde abre no Ler (a norma, ou o curso da revisão no CNCT); `null` sem destino (a referência externa). */
      link: Schema.NullOr(Schema.String),
      /** Os dispositivos citados (`art57`), sem o `#`; vazio quando a ficha cita a norma inteira. */
      dispositivos: Schema.Array(Schema.String),
      /** A situação de vigência na data da base (`vigente`, `revogada`…); `null` se a base não a tem. */
      vigencia: Schema.NullOr(Schema.String),
    }),
  ),
  /** O que conta como atendido e como não atendido, e quando fica "a conferir". */
  atendido: Schema.NullOr(Schema.String),
  naoAtendido: Schema.NullOr(Schema.String),
  aConferir: Schema.NullOr(Schema.String),
  /** Como o app confere: `hibrido` ou `ia`. */
  modo: esquemaModoExecucao,
  /** Escopo do critério: `local` ou `transversal`. */
  escopo: esquemaEscopoCriterio,
  /** Nos critérios transversais: `consistencia` ou `coerencia`; nulo nos locais. */
  subtipoTransversal: Schema.NullOr(esquemaSubtipoTransversal),
  /** O porquê do modo, como a ficha o escreve. */
  justificativa: Schema.NullOr(Schema.String),
  /** Os rótulos das seções do PPC em que o critério atua (escopo local ou pontas cruzadas). */
  secoes: Schema.Array(Schema.String),
  /** O critério nesta revisão: o estado na régua e, se há, a pendência dele (a primeira, na ordem da lista). */
  nestePpc: Schema.Struct({
    estado: EstadoCriterio,
    /** O que a decisão diz; vazio no `nao_lido`. */
    mensagem: Schema.String,
    pendencia: Schema.NullOr(
      Schema.Struct({
        chave: Schema.String,
        /** Aberta, feita ou retirada (a lista viva): o "Neste PPC" acompanha a marcação. */
        situacao: SituacaoPendencia,
        titulo: Schema.String,
        evidencias: Schema.Array(EvidenciaRevisao),
        secaoAlvo: Schema.NullOr(Schema.String),
      }),
    ),
  }),
});
export type FichaCriterio = typeof FichaCriterio.Type;

/** "Importar nova versão do PPC": a lista reconferida contra o arquivo novo e o que mudou. */
export const ResultadoArquivoNovo = Schema.Struct({
  /** A lista, agora sobre o arquivo novo (`arquivoOriginal` e `resultado` dele). */
  lista: ListaPendencias,
  /** Pendências do código que o arquivo novo resolveu (`resolvida`, `resolvidaPor: "revisarDeNovo"`). */
  resolvidas: Schema.Number,
  /** Pendências do código que o arquivo novo ainda aponta (ficam ou voltam a `aberta`). */
  continuam: Schema.Number,
  /** Pendências do código que só o arquivo novo aponta (entram abertas). */
  novas: Schema.Number,
});
export type ResultadoArquivoNovo = typeof ResultadoArquivoNovo.Type;

/**
 * O que `revisaoPpc.conversarSobre` preparou: a conversa ao lado (`nova` se as conversas da lista mudaram:
 * a que acabou de abrir, ou a que continuou a pedida com outra IA) e o Markdown do PPC na pasta dela.
 */
export const ConversaSobre = Schema.Struct({
  conversa: Schema.String,
  nova: Schema.Boolean,
  ppc: Schema.NullOr(
    Schema.Struct({ arquivo: Schema.String, instrucao: Schema.String, atualizadoEm: Schema.NullOr(Schema.String) }),
  ),
});
export type ConversaSobre = typeof ConversaSobre.Type;

/**
 * Uma revisão na lista "Seus trabalhos" (`docs/plans/navegacao.md`, decisão 10): o resumo leve, sem as
 * pendências nem o texto do PPC.
 */
export const ResumoRevisaoPpc = Schema.Struct({
  /** O id da lista viva. */
  id: Schema.String,
  /** "PPC <curso>": o curso no CNCT ou, sem ele, o nome do arquivo (o mesmo nome da origem das conversas). */
  titulo: Schema.String,
  /** O nome do `.docx` revisado, sem a pasta. */
  arquivo: Schema.String,
  /** O curso no CNCT, quando identificado (o título já o traz). */
  curso: Schema.NullOr(Schema.String),
  /** A rota da revisão (`/revisao-ppc?id=…`), a mesma da origem das conversas ao lado dela. */
  rota: Schema.String,
  /** A última mudança da lista (ISO 8601). */
  atualizadaEm: Schema.String,
  /** Quando a pessoa arquivou a revisão (ISO 8601 UTC); ausente nas revisões ativas. */
  arquivadaEm: Schema.optionalKey(Schema.String),
});
export type ResumoRevisaoPpc = typeof ResumoRevisaoPpc.Type;

/** Dias sem uso que uma lista viva fica guardada (com o texto do PPC e os motivos) antes de sair sozinha. */
export const DIAS_LISTA = 30;

export class GrupoRevisaoPpc extends RpcGroup.make(
  /**
   * Revisão prévia sem IA de um PPC em DOCX (M1.11, etapa 3): conversão, pré-conferência das fichas D
   * e cópia comentada do DOCX, com uma lista viva nova. `arquivo` é o caminho absoluto liberado pelo
   * desktop (`escolherDocx` ou `soltarDocx`); `cnct` (slug) e `forma` substituem o curso identificado
   * no documento ("Qual é o curso?": a lista nova substitui a anterior). Em stream: as etapas, quando
   * cada uma começa, e por último o `pronto`, com o id da lista viva.
   */
  Rpc.make("revisaoPpc.revisar", {
    payload: Schema.Struct({
      arquivo: Schema.String,
      cnct: Schema.optionalKey(Schema.String),
      forma: Schema.optionalKey(Schema.String),
    }),
    success: EventoRevisaoPpc,
    error: FalhaRevisaoPpc,
    stream: true,
  }),
  /**
   * Prepara a revisão com IA (etapa 4) de uma lista viva: monta os blocos e os pedidos sobre o texto e o
   * curso que a lista guarda (o contexto normativo vem do `kb.sqlite`) e estima o custo, sem reler o
   * `.docx`. Nada vai ao provider. A preparada anterior da mesma lista sai.
   */
  Rpc.make("revisaoPpc.prepararIa", {
    payload: Schema.Struct({
      lista: Schema.String,
      provider: Provider,
      modo: ModoRevisaoIa,
      modelo: Schema.optionalKey(Schema.String),
    }),
    success: EstadoRevisaoIa,
    error: Schema.Union([FalhaRevisaoPpc, AvisoNaoAceito]),
  }),
  /** Começa ou retoma a revisão preparada (ou pausada); só os blocos pendentes vão ao provider. */
  Rpc.make("revisaoPpc.iniciarIa", {
    payload: EntradaRevisaoIa,
    success: EstadoRevisaoIa,
    error: Schema.Union([FalhaRevisaoPpc, AvisoNaoAceito]),
  }),
  /** Pausa: os blocos em andamento param e voltam a pendentes; os prontos ficam gravados. */
  Rpc.make("revisaoPpc.pausarIa", { payload: EntradaRevisaoIa, success: EstadoRevisaoIa, error: FalhaRevisaoPpc }),
  /**
   * A leitura com IA da lista, pausada (no limite da assinatura, por exemplo), continua com outra IA: só os
   * blocos que faltam vão a ela, e cada pendência nova diz que IA a julgou.
   */
  Rpc.make("revisaoPpc.continuarIaCom", {
    payload: Schema.Struct({ lista: Schema.String, provider: Provider }),
    success: EstadoRevisaoIa,
    error: Schema.Union([FalhaRevisaoPpc, AvisoNaoAceito]),
  }),
  /** O estado agora e a cada mudança (bloco pronto, pausa, fim); termina quando a revisão termina. */
  Rpc.make("revisaoPpc.acompanharIa", {
    payload: EntradaRevisaoIa,
    success: EstadoRevisaoIa,
    error: FalhaRevisaoPpc,
    stream: true,
  }),
  /** Apaga a revisão com IA: o plano (com o texto do PPC), os blocos e o uso de cada tentativa. */
  Rpc.make("revisaoPpc.apagarIa", { payload: EntradaRevisaoIa }),
  /** As revisões com IA gravadas (sem o resultado), da mais recente para a mais antiga. */
  Rpc.make("revisaoPpc.listarIa", { payload: Schema.Struct({}), success: Schema.Array(EstadoRevisaoIa) }),
  /** A lista viva (etapa 5b): as pendências com a situação e o histórico. */
  Rpc.make("revisaoPpc.lista", { payload: EntradaLista, success: ListaPendencias, error: FalhaRevisaoPpc }),
  /** Todas as listas vivas guardadas, da mais recente para a mais antiga ("Revisões recentes"). */
  Rpc.make("revisaoPpc.listas", { payload: Schema.Struct({}), success: Schema.Array(ListaPendencias) }),
  /** O resumo de cada lista viva guardada, da mais recente para a mais antiga (a lista "Seus trabalhos"). */
  Rpc.make("revisaoPpc.resumos", { payload: Schema.Struct({}), success: Schema.Array(ResumoRevisaoPpc) }),
  /**
   * "Qual é o curso?": a lista refeita com o curso escolhido no CNCT (`cnct`, e a `forma`, se houver).
   * Os resultados conferidos da leitura com IA, se a lista veio dela, entram de novo, como na cópia
   * comentada; a situação, o histórico e a sugestão de cada pendência passam à lista nova, que
   * substitui a anterior.
   */
  Rpc.make("revisaoPpc.trocarCurso", {
    payload: Schema.Struct({ lista: Schema.String, cnct: Schema.String, forma: Schema.optionalKey(Schema.String) }),
    success: ListaPendencias,
    error: FalhaRevisaoPpc,
  }),
  /**
   * As discordâncias registradas contra pendências do código (a conferência automática), em CSV, para a
   * curadoria das regras: se o verificador errou, é defeito da regra. Leva o trecho e o motivo da pessoa.
   */
  Rpc.make("revisaoPpc.exportarDiscordancias", { payload: Schema.Struct({}), success: Schema.String }),
  /**
   * Arquiva (`arquivar: true`) ou desarquiva a revisão na lista "Seus trabalhos". Não altera a data de
   * atualização nem o prazo de expiração; voltar a mexer na lista desarquiva sozinha.
   */
  Rpc.make("revisaoPpc.arquivarLista", {
    payload: Schema.Struct({ lista: Schema.String, arquivar: Schema.Boolean }),
    error: FalhaRevisaoPpc,
  }),
  /**
   * Apaga a revisão: a lista viva (com o texto do PPC), o que a pessoa marcou e escreveu e todas as
   * leituras com IA dela, parando a que estiver rodando. A cópia comentada e o original ficam.
   */
  Rpc.make("revisaoPpc.apagarLista", { payload: EntradaLista }),
  /** "Feito" (`resolvida`, pela palavra da pessoa) ou "Desfazer" (`aberta`): só muda a situação, sem IA. */
  Rpc.make("revisaoPpc.marcar", {
    payload: Schema.Struct({
      lista: Schema.String,
      chave: Schema.String,
      situacao: Schema.Literals(["aberta", "resolvida"]),
    }),
    success: ListaPendencias,
    error: FalhaRevisaoPpc,
  }),
  /** Quanto uma ação com IA deve gastar, antes de confirmar. */
  Rpc.make("revisaoPpc.estimarAcao", {
    payload: Schema.Struct({
      lista: Schema.String,
      chave: Schema.String,
      acao: Schema.Literals(["contestar", "sugerir", "revisarDeNovo"]),
      provider: Schema.optionalKey(Provider),
    }),
    success: EstimativaAcao,
    error: FalhaRevisaoPpc,
  }),
  /** "Discordo…": a IA reavalia com o motivo da pessoa; o código decide se retira. */
  Rpc.make("revisaoPpc.contestar", {
    payload: Schema.Struct({
      lista: Schema.String,
      chave: Schema.String,
      motivo: Schema.String,
      provider: Schema.optionalKey(Provider),
    }),
    success: ListaPendencias,
    error: Schema.Union([FalhaRevisaoPpc, AvisoNaoAceito]),
  }),
  /** "Sugerir texto": a redação proposta, com os fatos conferidos; nunca aplicada ao documento. */
  Rpc.make("revisaoPpc.sugerir", {
    payload: Schema.Struct({ lista: Schema.String, chave: Schema.String, provider: Schema.optionalKey(Provider) }),
    success: ListaPendencias,
    error: Schema.Union([FalhaRevisaoPpc, AvisoNaoAceito]),
  }),
  /**
   * Reconferir uma pendência: com `arquivo`, converte o `.docx` novo antes; sem `arquivo`, reconfere
   * diretamente sobre o Markdown já importado na lista. A situação sai do resultado, nunca da palavra da pessoa.
   */
  Rpc.make("revisaoPpc.revisarDeNovo", {
    payload: Schema.Struct({
      lista: Schema.String,
      chave: Schema.String,
      arquivo: Schema.optionalKey(Schema.String),
      provider: Schema.optionalKey(Provider),
    }),
    success: ListaPendencias,
    error: Schema.Union([FalhaRevisaoPpc, AvisoNaoAceito]),
  }),
  /**
   * "Importar nova versão do PPC": converte e pré-confere o `.docx` novo (só o código, sem IA). Cada
   * pendência do código sai do resultado (resolvida ou aberta), as que só o arquivo novo aponta entram
   * abertas, e o Markdown da lista é atualizado (permitindo reconferir pendências da IA sobre ele).
   */
  Rpc.make("revisaoPpc.revisarArquivoNovo", {
    payload: Schema.Struct({ lista: Schema.String, arquivo: Schema.String }),
    success: ResultadoArquivoNovo,
    error: FalhaRevisaoPpc,
  }),
  /** O texto do PPC revisado em Markdown, com as seções e as marcações das pendências, para o painel de leitura. */
  Rpc.make("revisaoPpc.documento", { payload: EntradaLista, success: DocumentoRevisado, error: FalhaRevisaoPpc }),
  /**
   * A ficha do critério `id` na revisão `lista`, para o painel de leitura: o texto vem das fichas da
   * revisão no `kb.sqlite`, e o "Neste PPC", da lista. Lista que não existe ou critério que a base não
   * tem: `FalhaRevisaoPpc`.
   */
  Rpc.make("revisaoPpc.criterio", {
    payload: Schema.Struct({ lista: Schema.String, id: Schema.String }),
    success: FichaCriterio,
    error: FalhaRevisaoPpc,
  }),
  /**
   * Uma conversa ao lado da revisão, antes de cada mensagem dela. `conversa`: retoma essa (uma das ligadas à
   * lista, ou uma conversa da cadeia de continuações de uma delas). Sem ela, `pendencia` retoma a conversa
   * nascida dessa pendência, se há, ou abre uma nova ligada a ela; sem as duas, abre uma conversa geral nova.
   * Com `ppc`, grava (ou regrava, se o texto da lista mudou) o Markdown do PPC na pasta da conversa.
   * `chave`: a pendência em foco, por cujas seções a instrução de leitura manda começar.
   */
  Rpc.make("revisaoPpc.conversarSobre", {
    payload: Schema.Struct({
      lista: Schema.String,
      conversa: Schema.optionalKey(Schema.String),
      pendencia: Schema.optionalKey(Schema.String),
      tema: Schema.optionalKey(Schema.String),
      chave: Schema.optionalKey(Schema.String),
      provider: Provider,
      modelo: Schema.optionalKey(Schema.String),
      esforco: Schema.optionalKey(NivelEsforco),
      ppc: Schema.Boolean,
    }),
    success: ConversaSobre,
    error: Schema.Union([FalhaRevisaoPpc, AvisoNaoAceito, FalhaProvider, FalhaPasta]),
  }),
) {}
