/**
 * As normas que regem um curso numa data, pelas regras de `regencia.yaml` (`regencia.ts`): função pura,
 * sobre fontes já carregadas (o cadastro do curso, as citações do PPC, as regras, a vigência). Usam-na
 * `Cursos.regencia` (a ficha do curso, sobre as regras conferidas do banco) e a curadoria (`kb regencia`,
 * sobre o `regencia.yaml`, com o rascunho).
 *
 * Dois eixos separados, por norma:
 * - situação na data: `vigente` (rege), `futura` (ainda não em vigor; a que aguarda publicação também)
 *   ou `revogada-sem-sucessora` (revogada no todo, alcançava o curso, e nenhuma norma que a revogou o
 *   alcança: a lacuna). A revogada cuja sucessora alcança o curso não rege: aparece como
 *   `antecessora` da vigente, direta ou pela cadeia de revogações no todo de `relacoes.yaml`, com as
 *   transições abertas que a regra da sucessora lista para o curso;
 * - citação no PPC: `cita`, `cita-so-antecessora`, `cita-as-duas`, `nao-cita` ou `sem-ppc`, com as
 *   linhas e se a citação está só na bibliografia.
 *
 * Alcance: campo omitido na regra vale qualquer valor; campo exigido e vazio no cadastro dá alcance
 * `indeterminado`, com os campos que faltam, nunca "não rege"; `eja` exige a marca no cadastro (sem ela,
 * não rege). A `condicao` é mostrada, nunca avaliada.
 * A regra sem `confirmado_em` é rascunho. Ordem: esfera federal, depois IFPR; dentro dela, situação e ID.
 */
import { compararTexto } from "../texto.ts";
import { type CampoAlcance, CAMPOS_ALCANCE, type NormaRegencia, type RegraRegencia } from "./regencia.ts";
import { relacaoParcial } from "./relacoes.ts";
import {
  type FonteVigencia,
  type SituacaoTransicao,
  type StatusVigencia,
  situacaoTransicao,
  statusEm,
} from "./vigencia.ts";

/** O curso como a regência o lê: o cadastro (`null`: vazio) e o PPC vigente. */
export interface CursoParaRegencia {
  readonly id: string;
  readonly nome: string;
  readonly nivel: string | null;
  readonly forma_oferta: string | null;
  readonly modalidade: string | null;
  /** Curso de EJA (Proeja): `eja: true` no cadastro. */
  readonly eja: boolean;
  /** ID do PPC vigente do curso; `null` sem PPC na base. */
  readonly ppc: string | null;
}

/** Uma citação resolvida do PPC (tabela `citacoes`). */
export interface CitacaoDoPpc {
  readonly norma: string;
  readonly linha: number;
  /** `fundamento` ou `referencia-bibliografica`. */
  readonly papel: string;
}

/** O que o cálculo lê: as regras e a vigência (registro, datas, relações, transições, texto consolidado). */
export interface FonteRegencia extends FonteVigencia {
  readonly regencia: ReadonlyArray<NormaRegencia>;
}

/** `rege` (sem condição), `rege-se` (só com condição), `indeterminado` (campo vazio no cadastro). */
export type TipoAlcance = "rege" | "rege-se" | "indeterminado";

/** Uma regra da norma que alcança o curso (ou que não se pode decidir por campo vazio no cadastro). */
export interface RegraAplicada {
  /** Índice da regra na norma, em `regencia.yaml`. */
  readonly indice: number;
  readonly alcance: RegraRegencia["alcance"];
  readonly tipo: TipoAlcance;
  readonly condicao: string | null;
  /** Campos que a regra exige e o cadastro do curso não tem. */
  readonly campos_faltando: ReadonlyArray<CampoAlcance>;
  readonly evidencia: RegraRegencia["evidencia"];
  readonly transicoes: ReadonlyArray<string>;
  readonly nota: string | null;
  readonly rascunho: boolean;
}

export interface AlcanceNoCurso {
  readonly tipo: TipoAlcance;
  readonly condicoes: ReadonlyArray<string>;
  readonly campos_faltando: ReadonlyArray<CampoAlcance>;
  readonly regras: ReadonlyArray<RegraAplicada>;
  /** Alguma regra aplicada sem `confirmado_em`. */
  readonly rascunho: boolean;
}

export interface CitacaoNoPpc {
  readonly norma: string;
  readonly linhas: ReadonlyArray<number>;
  /** Todas as citações estão na bibliografia (`papel: referencia-bibliografica`). */
  readonly so_bibliografia: boolean;
}

export type EixoCitacao = "cita" | "cita-so-antecessora" | "cita-as-duas" | "nao-cita" | "sem-ppc";

export type TransicaoNoCurso = Pick<
  SituacaoTransicao,
  | "id"
  | "norma"
  | "dispositivo"
  | "tipo"
  | "norma_anterior"
  | "aplica_a"
  | "regra"
  | "fim"
  | "inicio_em"
  | "fim_em"
  | "situacao"
>;

export interface Antecessora {
  readonly norma: string;
  readonly titulo: string;
  readonly status: StatusVigencia;
  /** Atos entre a antecessora e a vigente na cadeia de revogações, da antecessora para a vigente. */
  readonly via: ReadonlyArray<string>;
  readonly alcance: AlcanceNoCurso;
  /** Transições em curso que a regra da sucessora direta lista para o curso. */
  readonly transicoes_abertas: ReadonlyArray<TransicaoNoCurso>;
  readonly citacao: CitacaoNoPpc | null;
}

export type SituacaoNaData = "vigente" | "futura" | "revogada-sem-sucessora";

export type Esfera = "federal" | "ifpr" | "outra";

export interface NormaQueRege {
  readonly norma: string;
  readonly titulo: string;
  readonly esfera: Esfera;
  readonly situacao: SituacaoNaData;
  readonly status: StatusVigencia;
  /** Início de vigência; `null` sem data (aguardando publicação, stub sem data do ato). */
  readonly vigente_de: string | null;
  readonly aguardando_publicacao: boolean;
  readonly alcance: AlcanceNoCurso;
  /** As transições das regras aplicadas, com a situação na data. */
  readonly transicoes: ReadonlyArray<TransicaoNoCurso>;
  readonly antecessoras: ReadonlyArray<Antecessora>;
  /** Na `revogada-sem-sucessora`: os atos que a revogaram no todo, que não alcançam o curso. */
  readonly revogada_por: ReadonlyArray<string>;
  /** Na `futura`: os atos que ela revoga no todo quando entrar em vigor. */
  readonly substituira: ReadonlyArray<string>;
  readonly citacao: { readonly eixo: EixoCitacao; readonly norma: CitacaoNoPpc | null };
}

export interface ResultadoRegencia {
  readonly curso: CursoParaRegencia;
  readonly data: string;
  readonly normas: ReadonlyArray<NormaQueRege>;
}

/** Encaixe de uma regra no cadastro: `null` quando um campo preenchido (ou a falta da marca `eja`) a exclui. */
function encaixe(regra: RegraRegencia, curso: CursoParaRegencia): CampoAlcance[] | null {
  if (regra.alcance.eja !== undefined && !curso.eja) return null;
  const faltando: CampoAlcance[] = [];
  for (const campo of CAMPOS_ALCANCE) {
    const exigidos = regra.alcance[campo];
    if (exigidos === undefined) continue;
    const valor = curso[campo];
    if (valor === null) faltando.push(campo);
    else if (!exigidos.includes(valor)) return null;
  }
  return faltando;
}

/** As regras da norma que alcançam o curso; `null` quando nenhuma alcança. */
export function alcanceNoCurso(norma: NormaRegencia | undefined, curso: CursoParaRegencia): AlcanceNoCurso | null {
  if (!norma) return null;
  const regras: RegraAplicada[] = [];
  norma.regras.forEach((regra, indice) => {
    const faltando = encaixe(regra, curso);
    if (faltando === null) return;
    regras.push({
      indice,
      alcance: regra.alcance,
      tipo: faltando.length > 0 ? "indeterminado" : regra.condicao !== undefined ? "rege-se" : "rege",
      condicao: regra.condicao ?? null,
      campos_faltando: faltando,
      evidencia: regra.evidencia,
      transicoes: regra.transicoes ?? [],
      nota: regra.nota ?? null,
      rascunho: regra.confirmado_em === undefined,
    });
  });
  if (regras.length === 0) return null;
  const tipo: TipoAlcance = regras.some((r) => r.tipo === "rege")
    ? "rege"
    : regras.some((r) => r.tipo === "rege-se")
      ? "rege-se"
      : "indeterminado";
  return {
    tipo,
    condicoes: [...new Set(regras.flatMap((r) => (r.tipo === "rege-se" && r.condicao ? [r.condicao] : [])))],
    campos_faltando: [...new Set(regras.flatMap((r) => r.campos_faltando))],
    regras,
    rascunho: regras.some((r) => r.rascunho),
  };
}

function esferaDe(id: string): Esfera {
  if (id.startsWith("br/")) return "federal";
  if (id.startsWith("ifpr/")) return "ifpr";
  return "outra";
}

const ORDEM_ESFERA: Record<Esfera, number> = { federal: 0, ifpr: 1, outra: 2 };
const ORDEM_SITUACAO: Record<SituacaoNaData, number> = { vigente: 0, futura: 1, "revogada-sem-sucessora": 2 };

/** As citações do PPC por norma, com as linhas e se todas estão na bibliografia. */
function citacoesPorNorma(citacoes: ReadonlyArray<CitacaoDoPpc>): Map<string, CitacaoNoPpc> {
  const porNorma = new Map<string, CitacaoDoPpc[]>();
  for (const citacao of citacoes) {
    const lista = porNorma.get(citacao.norma) ?? [];
    lista.push(citacao);
    porNorma.set(citacao.norma, lista);
  }
  return new Map(
    [...porNorma].map(([norma, lista]) => [
      norma,
      {
        norma,
        linhas: [...new Set(lista.map((c) => c.linha))].sort((a, b) => a - b),
        so_bibliografia: lista.every((c) => c.papel === "referencia-bibliografica"),
      },
    ]),
  );
}

function eixoDaCitacao(norma: boolean, antecessora: boolean, semPpc: boolean): EixoCitacao {
  if (semPpc) return "sem-ppc";
  if (norma && antecessora) return "cita-as-duas";
  if (norma) return "cita";
  if (antecessora) return "cita-so-antecessora";
  return "nao-cita";
}

/**
 * As normas que regem o curso na data `data` (AAAA-MM-DD). `citacoes` são as do PPC vigente do curso;
 * `null` sem PPC.
 */
export function normasQueRegemEm(
  curso: CursoParaRegencia,
  citacoes: ReadonlyArray<CitacaoDoPpc> | null,
  data: string,
  fonte: FonteRegencia,
): ResultadoRegencia {
  const citadas = citacoesPorNorma(citacoes ?? []);
  const titulo = (id: string) => fonte.registro.obter(id)?.title ?? id;
  const status = new Map<string, ReturnType<typeof statusEm>>();
  const statusDe = (id: string) => {
    let resultado = status.get(id);
    if (!resultado) status.set(id, (resultado = statusEm(id, data, fonte)));
    return resultado;
  };
  const alcances = new Map(fonte.regencia.map((n) => [n.norma, alcanceNoCurso(n, curso)]));
  const transicoesDe = (ids: ReadonlyArray<string>): TransicaoNoCurso[] =>
    ids.flatMap((id) => {
      const transicao = fonte.transicoes.find((t) => t.id === id);
      if (!transicao) return [];
      const s = situacaoTransicao(transicao, data, fonte);
      return [
        {
          id: s.id,
          norma: s.norma,
          dispositivo: s.dispositivo,
          tipo: s.tipo,
          ...(s.norma_anterior !== undefined ? { norma_anterior: s.norma_anterior } : {}),
          aplica_a: s.aplica_a,
          regra: s.regra,
          fim: s.fim,
          inicio_em: s.inicio_em,
          fim_em: s.fim_em,
          situacao: s.situacao,
        },
      ];
    });
  const transicoesDoAlcance = (alcance: AlcanceNoCurso | null) =>
    alcance ? transicoesDe([...new Set(alcance.regras.flatMap((r) => r.transicoes))]) : [];

  /** Quem revogou o ato no todo, com efeito na data. */
  const revogadoPor = (id: string) =>
    statusDe(id)
      .eventos.filter((e) => e.tipo === "revoga" && !e.parcial && e.ocorreu)
      .map((e) => e.origem);

  /**
   * As pontas da cadeia de revogações no todo a partir de `id` (os atos não revogados que ela alcança),
   * cada uma com o caminho percorrido (de `id` exclusive até a ponta inclusive).
   */
  const pontas = (id: string): { ponta: string; caminho: string[] }[] => {
    const saida: { ponta: string; caminho: string[] }[] = [];
    const visitar = (ato: string, caminho: string[]) => {
      for (const origem of revogadoPor(ato)) {
        if (caminho.includes(origem) || origem === id) continue;
        const seguinte = [...caminho, origem];
        if (statusDe(origem).status === "revogada") visitar(origem, seguinte);
        else saida.push({ ponta: origem, caminho: seguinte });
      }
    };
    visitar(id, []);
    return saida;
  };

  const antecessorasPorVigente = new Map<string, Antecessora[]>();
  const lacunas: NormaQueRege[] = [];
  const itens: NormaQueRege[] = [];

  for (const norma of fonte.regencia) {
    const alcance = alcances.get(norma.norma) ?? null;
    if (!alcance) continue;
    const vigencia = statusDe(norma.norma);
    if (vigencia.status !== "revogada") continue;
    const sucessoras = pontas(norma.norma);
    const alcancada = sucessoras.find((s) => alcances.get(s.ponta));
    if (alcancada) {
      const direta = alcancada.caminho[0]!;
      const lista = antecessorasPorVigente.get(alcancada.ponta) ?? [];
      lista.push({
        norma: norma.norma,
        titulo: titulo(norma.norma),
        status: vigencia.status,
        via: alcancada.caminho.slice(0, -1),
        alcance,
        transicoes_abertas: transicoesDoAlcance(alcances.get(direta) ?? null).filter((t) => t.situacao === "em-curso"),
        citacao: citadas.get(norma.norma) ?? null,
      });
      antecessorasPorVigente.set(alcancada.ponta, lista);
      continue;
    }
    const cita = citadas.get(norma.norma) ?? null;
    lacunas.push({
      norma: norma.norma,
      titulo: titulo(norma.norma),
      esfera: esferaDe(norma.norma),
      situacao: "revogada-sem-sucessora",
      status: vigencia.status,
      vigente_de: vigencia.inicio.data,
      aguardando_publicacao: vigencia.inicio.aguardando,
      alcance,
      transicoes: [],
      antecessoras: [],
      revogada_por: [...new Set(sucessoras.map((s) => s.ponta))],
      substituira: [],
      citacao: { eixo: eixoDaCitacao(cita !== null, false, citacoes === null), norma: cita },
    });
  }

  for (const norma of fonte.regencia) {
    const alcance = alcances.get(norma.norma) ?? null;
    if (!alcance) continue;
    const vigencia = statusDe(norma.norma);
    if (vigencia.status === "revogada") continue;
    const futura = vigencia.status === "ainda-nao-vigente";
    const antecessoras = (antecessorasPorVigente.get(norma.norma) ?? []).sort(
      (a, b) => a.via.length - b.via.length || compararTexto(a.norma, b.norma),
    );
    const cita = citadas.get(norma.norma) ?? null;
    itens.push({
      norma: norma.norma,
      titulo: titulo(norma.norma),
      esfera: esferaDe(norma.norma),
      situacao: futura ? "futura" : "vigente",
      status: vigencia.status,
      vigente_de: vigencia.inicio.data,
      aguardando_publicacao: vigencia.inicio.aguardando,
      alcance,
      transicoes: transicoesDoAlcance(alcance),
      antecessoras,
      revogada_por: [],
      substituira: futura
        ? fonte.relacoes
            .filter(
              (r) => r.tipo === "revoga" && r.origem === norma.norma && !relacaoParcial(r) && alcances.get(r.alvo),
            )
            .map((r) => r.alvo)
        : [],
      citacao: {
        eixo: eixoDaCitacao(
          cita !== null,
          antecessoras.some((a) => a.citacao !== null),
          citacoes === null,
        ),
        norma: cita,
      },
    });
  }

  const normas = [...itens, ...lacunas].sort(
    (a, b) =>
      ORDEM_ESFERA[a.esfera] - ORDEM_ESFERA[b.esfera] ||
      ORDEM_SITUACAO[a.situacao] - ORDEM_SITUACAO[b.situacao] ||
      compararTexto(a.norma, b.norma),
  );
  return { curso, data, normas };
}
