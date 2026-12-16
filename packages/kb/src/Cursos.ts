/**
 * `Cursos`: cursos de `base-conhecimento/institucional/ifpr/` com CNCT e ofertas (`kb listar-cursos`, ferramenta
 * `listar_cursos`) e a adequação dos cursos em oferta ao art. 71 da Res. CNE/CP nº 2/2026
 * (`kb adequacao-art71`). A regra da adequação é `adequacaoArt71Em`, pura; a fonte dela (cursos,
 * citações dos PPCs, regência e relações) é carregada do banco antes. E a regência: as normas que regem um curso numa data
 * (`regencia`, a ficha do curso), pela regra pura `normasQueRegemEm` sobre as regras conferidas do banco
 * (`FontesNormativas.regencia`); e, para a curadoria (`kb regencia`, que lê o `regencia.yaml` com o
 * rascunho), o cadastro de cada curso com as citações do PPC vigente (`cadastroParaRegencia`).
 */
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as SqlClient from "effect/sql/SqlClient";
import {
  adequacaoArt71Em,
  type CursoParaAdequacao,
  type FonteAdequacao,
  normasDaCadeia,
  type RelatorioAdequacao,
} from "./adequacao/art71.ts";
import { CAMINHOS } from "./caminhos.ts";
import { idCnct } from "./db/chaves.ts";
import {
  type CampusDaBase,
  type FiltrosCursos,
  listarCampi,
  listarCursos,
  listarProcessos,
  niveis,
  paginasOficiais,
  type ProcessoSeletivo,
  type ResultadoCurso,
} from "./db/consultas-cursos.ts";
import * as Sql from "./db/sql.ts";
import * as FontesNormativas from "./FontesNormativas.ts";
import {
  type CitacaoDoPpc,
  type CursoParaRegencia,
  normasQueRegemEm,
  type ResultadoRegencia,
} from "./normas/regencia-curso.ts";

export type { CampusDaBase, FiltrosCursos, ProcessoSeletivo, ResultadoCurso } from "./db/consultas-cursos.ts";

const LinhaCurso = Schema.Struct({
  id: Schema.String,
  nome: Schema.String,
  nivel: Schema.NullOr(Schema.String),
  forma_oferta: Schema.NullOr(Schema.String),
  modalidade: Schema.NullOr(Schema.String),
  eja: Schema.Int,
  ppc_id: Schema.NullOr(Schema.String),
  situacao: Schema.NullOr(Schema.String),
  ppc_markdown_path: Schema.NullOr(Schema.String),
  ppc_ano_documento: Schema.NullOr(Schema.Int),
});
const linhasCursos = Sql.todas(LinhaCurso);

const LinhaCitacao = Schema.Struct({
  path: Schema.String,
  id: Schema.NullOr(Schema.String),
  linha: Schema.Int,
  regra: Schema.String,
});
const linhasCitacoes = Sql.todas(LinhaCitacao);
const linhasPpcs = Sql.todas(Schema.Struct({ path: Schema.String }));

const linhasCadastro = Sql.todas(
  Schema.Struct({
    id: Schema.String,
    nome: Schema.String,
    nivel: Schema.NullOr(Schema.String),
    forma_oferta: Schema.NullOr(Schema.String),
    modalidade: Schema.NullOr(Schema.String),
    eja: Schema.Int,
    ppc: Schema.NullOr(Schema.String),
  }),
);
const linhasCitacoesRegencia = Sql.todas(
  Schema.Struct({ ppc: Schema.String, norma: Schema.String, linha: Schema.Int, papel: Schema.String }),
);

/** Um curso do cadastro com as citações do PPC vigente (`null` sem PPC). */
export interface CursoComCitacoes {
  readonly curso: CursoParaRegencia;
  readonly citacoes: ReadonlyArray<CitacaoDoPpc> | null;
}

const LinhaCnct = Schema.Struct({
  id: Schema.String,
  slug: Schema.String,
  denominacao: Schema.String,
  eixo_tecnologico: Schema.String,
  area_tecnologica: Schema.NullOr(Schema.String),
  carga_horaria_minima_h: Schema.NullOr(Schema.Int),
  /** Arquivo do curso no catálogo, relativo à raiz do repositório. */
  path: Schema.NullOr(Schema.String),
  dados: Schema.fromJsonString(Schema.Record(Schema.String, Schema.Unknown)),
});
export type CursoCnct = typeof LinhaCnct.Type;
const primeiroCnct = Sql.primeira(LinhaCnct);
const linhasCnct = Sql.todas(LinhaCnct);
const COLUNAS_CNCT = `id, slug, denominacao, eixo_tecnologico, area_tecnologica, carga_horaria_minima_h, path,
                dados_json AS dados`;

export class Cursos extends Context.Service<
  Cursos,
  {
    readonly listar: (filtros?: FiltrosCursos) => Effect.Effect<ResultadoCurso[], Sql.FalhaNaConsulta>;
    /**
     * Um curso do CNCT (`cnct:<slug>` ou `<slug>`) com as colunas da tabela `cnct` e o JSON do catálogo
     * como está (`dados`, com as chaves na ordem do arquivo); `null` se o catálogo não o tem.
     */
    readonly cnct: (id: string) => Effect.Effect<CursoCnct | null, Sql.FalhaNaConsulta>;
    /** Todos os cursos do CNCT, como `cnct` os devolve, em ordem de slug. */
    readonly catalogoCnct: Effect.Effect<ReadonlyArray<CursoCnct>, Sql.FalhaNaConsulta>;
    /** Todos os campi, por ID. */
    readonly campi: Effect.Effect<ReadonlyArray<CampusDaBase>, Sql.FalhaNaConsulta>;
    /** Todos os processos seletivos, por ID. */
    readonly processos: Effect.Effect<ReadonlyArray<ProcessoSeletivo>, Sql.FalhaNaConsulta>;
    /** Os níveis dos PPCs e dos cursos, sem repetição, em ordem. */
    readonly niveis: Effect.Effect<ReadonlyArray<string>, Sql.FalhaNaConsulta>;
    /** A página oficial de cada curso, pelo ID (`curso:campus/curso`). */
    readonly paginasOficiais: Effect.Effect<ReadonlyMap<string, string | null>, Sql.FalhaNaConsulta>;
    /**
     * Todos os cursos, em ordem de ID, com o cadastro (nível, forma de oferta, modalidade) e as citações
     * do PPC vigente às `normas` dadas, na ordem do resolvedor.
     */
    readonly cadastroParaRegencia: (
      normas: ReadonlyArray<string>,
    ) => Effect.Effect<ReadonlyArray<CursoComCitacoes>, Sql.FalhaNaConsulta>;
    /**
     * As normas que regem o curso (`curso:campus/curso`) na data `em` (padrão: o dia da vigência das
     * `FontesNormativas`), pelas regras conferidas do banco; `null` se o curso não está no cadastro.
     */
    readonly regencia: (
      curso: string,
      opcoes?: { readonly em?: string },
    ) => Effect.Effect<ResultadoRegencia | null, Sql.FalhaNaConsulta>;
    readonly adequacaoArt71: Effect.Effect<RelatorioAdequacao, Sql.FalhaNaConsulta>;
  }
>()("@simplifica-if/kb/Cursos") {}

/**
 * Cursos da tabela `cursos` e citações da tabela `citacoes` (PPC pelo `path`) às normas da cadeia da
 * 2/2026, já em memória, com a regência, as relações, as transições e o registro das `fontes`.
 */
const carregarFonteAdequacao = Effect.fn("Cursos.carregarFonteAdequacao")(function* (
  fontes: Pick<FonteAdequacao, "regencia" | "relacoes" | "transicoes" | "registro">,
) {
  const cursos = (yield* linhasCursos(
    `SELECT id, nome, nivel, forma_oferta, modalidade, eja, ppc_id, situacao, ppc_markdown_path, ppc_ano_documento
       FROM cursos ORDER BY id`,
  )).map((c): CursoParaAdequacao => ({
    id: c.id,
    nome: c.nome,
    nivel: c.nivel,
    forma_oferta: c.forma_oferta,
    modalidade: c.modalidade,
    eja: c.eja === 1,
    ppc: c.ppc_id,
    situacao: c.situacao,
    ppc_markdown_path: c.ppc_markdown_path,
    ppc_ano: c.ppc_ano_documento,
  }));
  // citações de cada PPC na ordem do resolvedor; PPC sem citação aparece com lista vazia. A regra só
  // olha as citações das normas da cadeia da 2/2026: as outras ficam no banco.
  const normas = normasDaCadeia(fontes.relacoes);
  const porPpc = new Map<string, { id: string | null; linha: number; regra: string }[]>();
  for (const p of yield* linhasPpcs("SELECT path FROM ppcs")) porPpc.set(p.path, []);
  for (const c of yield* linhasCitacoes(
    `SELECT p.path, c.norma_id AS id, c.linha, c.regra FROM citacoes c JOIN ppcs p ON p.id = c.ppc_id
     WHERE c.norma_id IN (${normas.map(() => "?").join(", ")}) ORDER BY c.ppc_id, c.ordem`,
    normas,
  )) {
    porPpc.get(c.path)?.push({ id: c.id, linha: c.linha, regra: c.regra });
  }
  // a fonte indexa pelo `markdown_path` do curso, relativo a `base-conhecimento/`
  const prefixo = `${CAMINHOS.base}/`;
  const citacoesPorPpc = new Map(
    [...porPpc]
      .filter(([path]) => path.startsWith(prefixo))
      .map(([path, lista]) => [path.slice(prefixo.length), lista]),
  );
  const fonte: FonteAdequacao = {
    cursos,
    citacoesPorPpc,
    regencia: fontes.regencia,
    relacoes: fontes.relacoes,
    transicoes: fontes.transicoes,
    registro: fontes.registro,
  };
  return fonte;
});

const make = Effect.gen(function* () {
  const prover = yield* Sql.ambienteDoServico(SqlClient.SqlClient);
  const fontes = yield* FontesNormativas.FontesNormativas;

  const listar = Effect.fn("Cursos.listar")(function* (filtros: FiltrosCursos = {}) {
    return yield* listarCursos(filtros);
  }, prover);

  const adequacaoArt71 = Effect.gen(function* () {
    return adequacaoArt71Em(yield* carregarFonteAdequacao(fontes));
  }).pipe(Effect.withSpan("Cursos.adequacaoArt71"), prover);

  /** O cadastro dos cursos (todos, ou só `curso`) com as citações do PPC vigente às `normas`. */
  const cadastroComCitacoes = Effect.fnUntraced(function* (normas: ReadonlyArray<string>, curso?: string) {
    const cursos = yield* linhasCadastro(
      `SELECT id, nome, nivel, forma_oferta, modalidade, eja, ppc_id AS ppc FROM cursos${curso === undefined ? "" : " WHERE id = ?"} ORDER BY id`,
      curso === undefined ? [] : [curso],
    );
    const ppcs = cursos.flatMap((c) => (c.ppc === null ? [] : [c.ppc]));
    const porPpc = new Map<string, CitacaoDoPpc[]>();
    if (normas.length > 0 && ppcs.length > 0) {
      const marcas = (lista: ReadonlyArray<string>) => lista.map(() => "?").join(", ");
      for (const c of yield* linhasCitacoesRegencia(
        `SELECT ppc_id AS ppc, norma_id AS norma, linha, papel FROM citacoes
          WHERE norma_id IN (${marcas(normas)})${curso === undefined ? "" : ` AND ppc_id IN (${marcas(ppcs)})`}
          ORDER BY ppc_id, ordem`,
        curso === undefined ? normas : [...normas, ...ppcs],
      )) {
        const lista = porPpc.get(c.ppc) ?? [];
        lista.push({ norma: c.norma, linha: c.linha, papel: c.papel });
        porPpc.set(c.ppc, lista);
      }
    }
    return cursos.map((c): CursoComCitacoes => ({
      curso: { ...c, eja: c.eja === 1 },
      citacoes: c.ppc === null ? null : (porPpc.get(c.ppc) ?? []),
    }));
  });

  const cadastroParaRegencia = Effect.fn("Cursos.cadastroParaRegencia")(function* (normas: ReadonlyArray<string>) {
    return yield* cadastroComCitacoes(normas);
  }, prover);

  const regencia = Effect.fn("Cursos.regencia")(function* (curso: string, opcoes: { readonly em?: string } = {}) {
    const data = opcoes.em ?? (yield* fontes.diaDaVigencia);
    const [encontrado] = yield* cadastroComCitacoes(
      fontes.regencia.map((n) => n.norma),
      curso,
    );
    return encontrado === undefined ? null : normasQueRegemEm(encontrado.curso, encontrado.citacoes, data, fontes);
  }, prover);

  const cnct = Effect.fn("Cursos.cnct")(function* (id: string) {
    const linha = yield* primeiroCnct(`SELECT ${COLUNAS_CNCT} FROM cnct WHERE id = ?`, [idCnct(id)]);
    return linha ?? null;
  }, prover);

  const catalogoCnct = linhasCnct(`SELECT ${COLUNAS_CNCT} FROM cnct ORDER BY slug`).pipe(
    Effect.withSpan("Cursos.catalogoCnct"),
    prover,
  );

  return Cursos.of({
    listar,
    cadastroParaRegencia,
    regencia,
    adequacaoArt71,
    cnct,
    catalogoCnct,
    campi: listarCampi().pipe(prover),
    processos: listarProcessos().pipe(prover),
    niveis: niveis().pipe(prover),
    paginasOficiais: paginasOficiais().pipe(prover),
  });
});

export const layer = Layer.effect(Cursos, make);
