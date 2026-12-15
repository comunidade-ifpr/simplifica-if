// @effect-diagnostics globalDate:off -- aritmética de datas AAAA-MM-DD da base, sem relógio
/**
 * Vigência das normas na data de referência da base, para os verificadores: o status que o `kb`
 * calcula (`statusEm`; a norma que aguarda publicação, como a Res. CNE/CP nº 2/2026, está
 * `ainda-nao-vigente`) e as regras de transição que preservam a norma revogada.
 *
 * E os marcos normativos da revisão (`base-conhecimento/revisao-ppc/marcos-normativos.json`,
 * carregados do `kb.sqlite` por `montarBaseRevisao`): para cada linha normativa, a ficha
 * responsável, a única que eleva a gravidade de um fato do marco a `nao_atende`; as demais fichas
 * de base legal registram o mesmo fato como `a_conferir`.
 *
 * E a regência (`regencia.yaml`, só as regras conferidas, do `kb.sqlite`): as normas que regem o curso
 * em revisão na data (`normasQueRegemEm`), sobre o curso que o documento dá (`cursoDaRevisao`).
 */
import { type NormaRegencia, regenciaConfirmada } from "@simplifica-if/kb/normas/regencia";
import {
  type CursoParaRegencia,
  normasQueRegemEm,
  type ResultadoRegencia,
} from "@simplifica-if/kb/normas/regencia-curso";
import { type EntradaRegistro, Registro } from "@simplifica-if/kb/normas/registro";
import { sucessorasDe, type Relacao } from "@simplifica-if/kb/normas/relacoes";
import {
  type DatasNorma,
  type FonteVigencia,
  statusEm,
  type Transicao,
  type TextoConsolidado,
  transicoesAplicaveis,
} from "@simplifica-if/kb/normas/vigencia";

export type TransicaoVigente = { id: string; norma: string; dispositivo: string; regra: string };

export type VigenciaNorma = {
  status: string;
  /** Regras de transição em curso que preservam a norma: prazo de adequação, ressalva de revogação, faculdade de adequação. */
  transicoes: TransicaoVigente[];
  /** Quando a revogação total passou a valer (AAAA-MM-DD), se a base registra; só para `revogada`. */
  revogadaEm?: string | null;
};

/** A consulta, com a data em que a vigência é calculada (as consultas montadas aqui a trazem). */
export type ConsultaVigencia = ((id: string) => VigenciaNorma) & { readonly data?: string };

/** Tipos de transição que deixam citar a norma revogada sem desconformidade (o direito de conclusão é dos estudantes, não do PPC). */
const TIPOS_QUE_PRESERVAM = new Set(["prazo-de-adequacao", "ressalva-de-revogacao", "faculdade-de-adequacao"]);

const diasAntes = (data: string, dias: number) =>
  new Date(Date.parse(`${data}T00:00:00Z`) - dias * 86_400_000).toISOString().slice(0, 10);

/** Os dados da vigência, planos (atravessam o `postMessage` de um Worker): do `kb.sqlite` no app. */
export type DadosVigencia = {
  normas: readonly EntradaRegistro[];
  datas: ReadonlyMap<string, DatasNorma>;
  relacoes: readonly Relacao[];
  transicoes: readonly Transicao[];
  consolidado: TextoConsolidado;
};

/** A fonte da vigência sobre dados já carregados, sem ler arquivo nenhum (o app empacotado não tem o checkout). */
export const fonteDeDados = (dados: DadosVigencia): FonteVigencia => ({
  registro: new Registro(dados.normas),
  datas: dados.datas,
  relacoes: dados.relacoes,
  transicoes: dados.transicoes,
  consolidado: dados.consolidado,
});

/** A consulta memorizada sobre os dados da vigência (dos arquivos do checkout ou do `kb.sqlite`). */
export function consultarVigencia(fonte: FonteVigencia, data: string): ConsultaVigencia {
  const cache = new Map<string, VigenciaNorma>();
  const consulta = (id: string): VigenciaNorma => {
    const salvo = cache.get(id);
    if (salvo) return salvo;
    const status = statusEm(id, data, fonte);
    const transicoes = transicoesAplicaveis(id, data, fonte)
      .filter(
        (t) =>
          t.norma_anterior === status.id &&
          TIPOS_QUE_PRESERVAM.has(t.tipo) &&
          t.situacao !== "encerrada" &&
          t.situacao !== "a-iniciar",
      )
      .map((t) => ({ id: t.id, norma: t.norma, dispositivo: t.dispositivo, regra: t.regra }));
    const revogacoes = status.eventos
      .filter((e) => e.tipo === "revoga" && !e.parcial && e.ocorreu)
      .map((e) => e.efeito_de)
      .filter((d): d is string => d !== null)
      .sort();
    const vigencia: VigenciaNorma = {
      status: status.status,
      transicoes,
      revogadaEm: status.status === "revogada" ? (revogacoes[0] ?? null) : null,
    };
    cache.set(id, vigencia);
    return vigencia;
  };
  return Object.assign(consulta, { data });
}

/** Meses em que uma revogação conta como recente quando a data do PPC não é conhecida. */
export const MESES_REVOGACAO_RECENTE = 12;

/**
 * Revogação recente (menos de `MESES_REVOGACAO_RECENTE` meses na data de referência) que pode ser
 * posterior ao PPC: posterior à data dele, quando conhecida (só o ano: o fim do ano); sem ela, basta
 * ser recente. Revogação antiga não entra: o PPC revisto agora já devia citar a sucessora. Sem a data
 * da revogação ou a de referência, não.
 */
export function revogacaoRecente(
  revogadaEm: string | null | undefined,
  dataPpc: string | null | undefined,
  referencia: string | undefined,
): boolean {
  if (!revogadaEm || !referencia) return false;
  if (revogadaEm <= diasAntes(referencia, Math.round(MESES_REVOGACAO_RECENTE * 30.44))) return false;
  if (dataPpc) return revogadaEm > (/^\d{4}$/.test(dataPpc) ? `${dataPpc}-12-31` : dataPpc);
  return true;
}

/* ------------------------------------------------------------------ marcos */

export type Marco = { id: string; linha: readonly string[]; responsavel: string };

/** Todas as normas que sucedem `id` por revogação total, em cadeia (6/2012 → 1/2021 → 2/2026), sem filtro de status. */
export function sucessorasEmCadeia(id: string, relacoes: readonly Relacao[]): string[] {
  const vistas = new Set<string>();
  const fila = [id];
  while (fila.length) {
    for (const sucessora of sucessorasDe(fila.shift()!, relacoes))
      if (!vistas.has(sucessora)) {
        vistas.add(sucessora);
        fila.push(sucessora);
      }
  }
  return [...vistas];
}

/** Marco da norma: o que a tem na linha, ou cuja linha contém uma sucessora dela (a 53/2011, revogada pela 239/2025). */
export function marcoDa(id: string, relacoes: readonly Relacao[], marcos: readonly Marco[]): Marco | null {
  const cadeia = [id, ...sucessorasEmCadeia(id, relacoes)];
  return marcos.find((m) => cadeia.some((n) => m.linha.includes(n))) ?? null;
}

/** Ficha que eleva a gravidade de um fato sobre a norma: a responsável do marco; fora de marco, referencias-vigencia-atualizada (a ficha da vigência). */
export const fichaResponsavel = (id: string, relacoes: readonly Relacao[], marcos: readonly Marco[]) =>
  marcoDa(id, relacoes, marcos)?.responsavel ?? "referencias-vigencia-atualizada";

/* ------------------------------------------------------------------ regência */

/** As normas que regem um curso na data da consulta (só as regras conferidas). */
export type ConsultaRegencia = (curso: CursoParaRegencia) => ResultadoRegencia;

/** A consulta memorizada da regência; a regra sem `confirmado_em` (rascunho) não conta. */
export function consultarRegencia(
  fonte: FonteVigencia,
  regencia: readonly NormaRegencia[],
  data: string,
): ConsultaRegencia {
  const fonteRegencia = { ...fonte, regencia: regenciaConfirmada(regencia) };
  const cache = new Map<string, ResultadoRegencia>();
  return (curso) => {
    const chave = JSON.stringify([curso.nivel, curso.forma_oferta, curso.modalidade, curso.eja]);
    let resultado = cache.get(chave);
    if (!resultado) cache.set(chave, (resultado = normasQueRegemEm(curso, null, data, fonteRegencia)));
    return resultado;
  };
}

/** A forma de oferta da revisão no vocabulário do cadastro (`forma_oferta`). */
const FORMA_NO_CADASTRO: Readonly<Record<string, string>> = {
  integrado: "integrado",
  subsequente: "subsequente",
  concomitante: "concomitante",
  // o Proeja do IFPR é integrado, com a marca de EJA
  proeja: "integrado",
};

/**
 * O curso em revisão como a regência o lê, com o que o documento dá: um técnico de nível médio (a
 * revisão é de cursos técnicos) na forma declarada. Forma vazia ou desconhecida e modalidade, que a
 * revisão não identifica, ficam vazias: a regra que as exige sai indeterminada, nunca "não rege".
 */
export const cursoDaRevisao = (forma: string): CursoParaRegencia => ({
  id: "",
  nome: "",
  nivel: "médio",
  forma_oferta: FORMA_NO_CADASTRO[forma] ?? null,
  modalidade: null,
  eja: forma === "proeja",
  ppc: null,
});
