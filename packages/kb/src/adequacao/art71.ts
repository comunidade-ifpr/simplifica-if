/**
 * Adequação ao art. 71 da Res. CNE/CP nº 2/2026: cursos técnicos e superiores de tecnologia
 * autorizados e em oferta têm até dois anos para se adequar às novas DCN da EPT. O artigo alcança
 * todos esses cursos, não só os que citam a norma de 2021.
 *
 * Tudo sai da regência (`regencia.yaml`, só as regras com `confirmado_em`) e de `relacoes.yaml`:
 *
 * - curso alcançado: situação `ativo` ou `em_oferta` e alguma regra da 2/2026 que lista a transição do
 *   art. 71 (`transicoes.yaml`) o alcança, como a regência decide (`alcanceNoCurso`): campo vazio no
 *   cadastro dá alcance `indeterminado`, que fica na lista, e a `condicao` é mostrada, nunca avaliada;
 * - DCN do curso (`cadeia`): a 2/2026 e as normas que ela revoga no todo, em cadeia, enquanto a
 *   regência diz que a revogada também rege o curso (a 1/2021, depois a 6/2012 e a 4/1999 no técnico;
 *   a 3/2002 na tecnologia). A cadeia para na norma que não alcança o curso;
 * - indicador: das citações resolvidas do PPC convertido do curso (`ppc.markdown_path`), a DCN da
 *   cadeia mais recente que o PPC cita. Sem relógio.
 */
import { partesIdNorma } from "../normas/ids.ts";
import { type AlcanceNoCurso, alcanceNoCurso, type CursoParaRegencia } from "../normas/regencia-curso.ts";
import { type NormaRegencia, regenciaConfirmada } from "../normas/regencia.ts";
import type { Registro } from "../normas/registro.ts";
import { relacaoParcial, type Relacao } from "../normas/relacoes.ts";
import type { Transicao } from "../normas/vigencia.ts";
import { compararTexto } from "../texto.ts";

/** A norma do art. 71 e o dispositivo dele: o ponto de partida da cadeia. */
export const NORMA_ART71 = "br/cne-cp/res/2026/2";
const DISPOSITIVO_ART71 = "#art71";

export const INDICADORES = ["cita-cne-cp-2-2026", "cita-so-antecessora", "nao-cita-dcn", "sem-ppc-convertido"] as const;
export type Indicador = (typeof INDICADORES)[number];

export const ROTULOS_INDICADOR: Readonly<Record<Indicador, string>> = {
  "cita-cne-cp-2-2026": "cita a Res. CNE/CP nº 2/2026",
  "cita-so-antecessora": "cita só DCN anterior à Res. CNE/CP nº 2/2026",
  "nao-cita-dcn": "não cita DCN da EPT",
  "sem-ppc-convertido": "sem PPC convertido na base",
};

/** Situações que contam como "autorizado e em oferta" (as mesmas dos gabaritos da avaliação). */
export const SITUACOES_EM_OFERTA = ["ativo", "em_oferta"] as const;

/** O alcance da regra do art. 71 no curso, como a regência o dá. */
export type AlcanceArt71 = Pick<AlcanceNoCurso, "tipo" | "condicoes" | "campos_faltando">;

export interface DcnCitada {
  id: string;
  titulo: string;
  linhas: number[];
  /** Regras do resolvedor (para conferência). */
  regras: string[];
}

export interface CursoAdequacao {
  curso: string;
  nome: string;
  nivel: string | null;
  forma_oferta: string | null;
  situacao: string;
  ppc: string | null;
  ppc_ano: number | null;
  alcance: AlcanceArt71;
  /** As DCN da EPT que regem o curso, da 2/2026 para trás. */
  cadeia: string[];
  indicador: Indicador;
  /** A DCN mais recente da cadeia que o PPC cita; `null` se nenhuma. */
  dcn_mais_recente: string | null;
  /** DCN da cadeia citadas, na ordem da cadeia, com as linhas e as regras do resolvedor. */
  dcn_citadas: DcnCitada[];
}

/** Cursos pela DCN mais recente que o PPC cita. */
export interface TotalPorDcn {
  id: string;
  titulo: string;
  cursos: number;
}

export interface RelatorioAdequacao {
  criterio: string;
  total: number;
  totais: Record<Indicador, number>;
  por_dcn: TotalPorDcn[];
  cursos: CursoAdequacao[];
}

/** Curso como a adequação o lê (da tabela `cursos` do `kb.sqlite`): o cadastro da regência, a situação e o PPC. */
export interface CursoParaAdequacao extends CursoParaRegencia {
  readonly situacao: string | null;
  readonly ppc_markdown_path: string | null;
  readonly ppc_ano: number | null;
}

/**
 * O que a adequação lê, já carregado do `kb.sqlite` pelo serviço `Cursos`: os cursos, as citações
 * resolvidas do PPC convertido de cada um, a regência, as relações, as transições e o registro.
 */
export interface FonteAdequacao {
  readonly cursos: ReadonlyArray<CursoParaAdequacao>;
  /**
   * Citações de cada PPC da base, pelo `markdown_path` (relativo a `base-conhecimento/`). Um PPC fora
   * do mapa não está na base.
   */
  readonly citacoesPorPpc: ReadonlyMap<string, ReadonlyArray<{ id: string | null; linha: number; regra: string }>>;
  /** As regras de `regencia.yaml`; a sem `confirmado_em` não conta. */
  readonly regencia: ReadonlyArray<NormaRegencia>;
  readonly relacoes: ReadonlyArray<Relacao>;
  readonly transicoes: ReadonlyArray<Transicao>;
  readonly registro: Pick<Registro, "obter">;
}

/** Os atos que `ato` revoga no todo. */
const revogadasPor = (ato: string, relacoes: ReadonlyArray<Relacao>) =>
  relacoes.filter((r) => r.tipo === "revoga" && r.origem === ato && !relacaoParcial(r)).map((r) => r.alvo);

/**
 * As normas que a 2/2026 revoga no todo, em cadeia, a partir dela (ela inclusive): as candidatas às
 * DCN de um curso, cujas citações a adequação precisa ler.
 */
export function normasDaCadeia(relacoes: ReadonlyArray<Relacao>): string[] {
  const vistas = [NORMA_ART71];
  for (let i = 0; i < vistas.length; i++) {
    for (const alvo of revogadasPor(vistas[i]!, relacoes)) if (!vistas.includes(alvo)) vistas.push(alvo);
  }
  return vistas;
}

/**
 * As DCN que regem o curso: a 2/2026 e, nível a nível da cadeia de revogações no todo, as revogadas
 * que a regência diz que também alcançam o curso (alcance `indeterminado` também). No mesmo nível,
 * pelo ID.
 */
function cadeiaDoCurso(
  curso: CursoParaRegencia,
  porNorma: ReadonlyMap<string, NormaRegencia>,
  relacoes: ReadonlyArray<Relacao>,
): string[] {
  const cadeia = [NORMA_ART71];
  let nivel = [NORMA_ART71];
  while (nivel.length > 0) {
    nivel = [...new Set(nivel.flatMap((ato) => revogadasPor(ato, relacoes)))]
      .filter((alvo) => !cadeia.includes(alvo) && alcanceNoCurso(porNorma.get(alvo), curso) !== null)
      .sort(compararTexto);
    cadeia.push(...nivel);
  }
  return cadeia;
}

/** Adequação ao art. 71 sobre os dados carregados. */
export function adequacaoArt71Em(fonte: FonteAdequacao): RelatorioAdequacao {
  const titulo = (id: string) => fonte.registro.obter(id)?.title ?? id;
  const porNorma = new Map(regenciaConfirmada(fonte.regencia).map((n) => [n.norma, n]));
  const transicoesArt71 = new Set(
    fonte.transicoes.filter((t) => t.norma === NORMA_ART71 && t.dispositivo === DISPOSITIVO_ART71).map((t) => t.id),
  );
  // só as regras da 2/2026 que listam a transição do art. 71 decidem quem ele alcança
  const daNorma = porNorma.get(NORMA_ART71);
  const regrasArt71: NormaRegencia | undefined = daNorma && {
    norma: daNorma.norma,
    regras: daNorma.regras.filter((r) => (r.transicoes ?? []).some((id) => transicoesArt71.has(id))),
  };
  const situacoes = new Set<string>(SITUACOES_EM_OFERTA);

  const cursos: CursoAdequacao[] = fonte.cursos.flatMap((curso): CursoAdequacao[] => {
    if (!situacoes.has(curso.situacao ?? "")) return [];
    const alcance = alcanceNoCurso(regrasArt71, curso);
    if (alcance === null) return [];
    const cadeia = cadeiaDoCurso(curso, porNorma, fonte.relacoes);
    const base = {
      curso: curso.id,
      nome: curso.nome,
      nivel: curso.nivel,
      forma_oferta: curso.forma_oferta,
      situacao: curso.situacao ?? "",
      ppc: curso.ppc_markdown_path,
      ppc_ano: curso.ppc_ano,
      alcance: { tipo: alcance.tipo, condicoes: alcance.condicoes, campos_faltando: alcance.campos_faltando },
      cadeia,
    };
    const citacoes = curso.ppc_markdown_path ? (fonte.citacoesPorPpc.get(curso.ppc_markdown_path) ?? null) : null;
    if (!citacoes) {
      return [{ ...base, ppc: null, indicador: "sem-ppc-convertido", dcn_mais_recente: null, dcn_citadas: [] }];
    }
    const dcnCitadas = cadeia.flatMap((id): DcnCitada[] => {
      const daDcn = citacoes.filter((citacao) => citacao.id === id);
      if (daDcn.length === 0) return [];
      return [
        {
          id,
          titulo: titulo(id),
          linhas: [...new Set(daDcn.map((citacao) => citacao.linha))].sort((a, b) => a - b),
          regras: [...new Set(daDcn.map((citacao) => citacao.regra))].sort(compararTexto),
        },
      ];
    });
    const maisRecente = dcnCitadas[0]?.id ?? null;
    const indicador: Indicador =
      maisRecente === null
        ? "nao-cita-dcn"
        : maisRecente === NORMA_ART71
          ? "cita-cne-cp-2-2026"
          : "cita-so-antecessora";
    return [{ ...base, indicador, dcn_mais_recente: maisRecente, dcn_citadas: dcnCitadas }];
  });
  cursos.sort((a, b) => compararTexto(a.curso, b.curso));

  return {
    criterio:
      `Cursos de institucional/ifpr/cursos/ com situação ${SITUACOES_EM_OFERTA.join(" ou ")} alcançados por uma regra ` +
      "conferida da Res. CNE/CP nº 2/2026 em regencia.yaml que lista a transição do art. 71. DCN do curso: a 2/2026 e as normas que ela revoga no todo, em cadeia " +
      "(relacoes.yaml), enquanto a regência diz que também regem o curso. Indicador: a DCN mais recente dessa cadeia " +
      "citada no PPC convertido (citações resolvidas por resolverCitacao, inclusive a DCN de 2021 com órgão trocado).",
    total: cursos.length,
    totais: totaisPorIndicador(cursos),
    por_dcn: totaisPorDcn(cursos),
    cursos,
  };
}

/** Cursos por indicador, com todo indicador presente. */
export function totaisPorIndicador(cursos: ReadonlyArray<{ indicador: string }>): Record<Indicador, number> {
  const totais = Object.fromEntries(INDICADORES.map((indicador) => [indicador, 0])) as Record<Indicador, number>;
  for (const curso of cursos) totais[curso.indicador as Indicador] += 1;
  return totais;
}

/** Cursos pela DCN mais recente citada, da norma mais nova para a mais antiga. */
export function totaisPorDcn(
  cursos: ReadonlyArray<{
    dcn_mais_recente: string | null;
    dcn_citadas: ReadonlyArray<{ id: string; titulo: string }>;
  }>,
): TotalPorDcn[] {
  const porDcn = new Map<string, TotalPorDcn>();
  for (const curso of cursos) {
    const dcn = curso.dcn_citadas.find((d) => d.id === curso.dcn_mais_recente);
    if (!dcn) continue;
    const total = porDcn.get(dcn.id) ?? { id: dcn.id, titulo: dcn.titulo, cursos: 0 };
    total.cursos += 1;
    porDcn.set(dcn.id, total);
  }
  const ano = (id: string) => partesIdNorma(id)?.ano ?? 0;
  return [...porDcn.values()].sort((a, b) => ano(b.id) - ano(a.id) || compararTexto(a.id, b.id));
}
