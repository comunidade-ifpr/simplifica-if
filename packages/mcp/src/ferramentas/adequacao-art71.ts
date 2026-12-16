/**
 * Ferramenta 8, `adequacao_art71`: cursos em oferta alcançados pelo art. 71 da Res. CNE/CP nº 2/2026
 * (técnicos e superiores de tecnologia, pela regência), com a DCN mais recente da cadeia de cada curso
 * que o PPC cita (`Cursos.adequacaoArt71`). Sem filtros, só os totais; com filtro, a lista paginada.
 */
import * as Schema from "effect/Schema";
import { INDICADORES, type Indicador, ROTULOS_INDICADOR } from "@simplifica-if/kb/adequacao/art71";
import { EsquemaLink } from "../contratos.ts";
import { comPadrao, inteiro, opcional, texto } from "../esquema.ts";
import { linkNorma } from "../links.ts";
import { comLink } from "../texto.ts";
import { filtroTexto } from "./comum-ppcs.ts";
import { definirFerramenta } from "./ferramenta.ts";

export const TETO_ADEQUACAO = 8000;

export const Entrada = Schema.Struct({
  campus: opcional(filtroTexto('campus, pelo ID ("curitiba")')),
  curso: opcional(
    filtroTexto('um curso ("campus/curso") ou o slug do curso em todos os campi ("tecnico-em-agropecuaria")'),
  ),
  nivel: opcional(filtroTexto('nível do curso no cadastro ("médio" para os técnicos, "superior" para a tecnologia)')),
  indicador: opcional(
    Schema.Literals(INDICADORES),
    "se o PPC cita a Res. CNE/CP nº 2/2026, só DCN anterior a ela que rege o curso, nenhuma, ou não está na base",
  ),
  limite: comPadrao(inteiro({ minimo: 1, maximo: 100 }), 50, "cursos por página (1 a 100); padrão 50"),
  cursor: opcional(texto({ minimo: 1 }, "cursor da página seguinte, devolvido pela chamada anterior")),
});
export type Entrada = typeof Entrada.Type;

export const Curso = Schema.Struct({
  curso: Schema.String,
  nome: Schema.String,
  /** ID do campus (o valor do filtro `campus`). */
  campus: Schema.String,
  nivel: Schema.NullOr(Schema.String),
  forma_oferta: Schema.NullOr(Schema.String),
  ppc_ano: Schema.NullOr(Schema.Int),
  /**
   * Como a regra do art. 71 alcança o curso pela regência: `rege`, `rege-se` (com as condições, que
   * não são avaliadas) ou `indeterminado` (campos vazios no cadastro).
   */
  alcance: Schema.Struct({
    tipo: Schema.String,
    condicoes: Schema.Array(Schema.String),
    campos_faltando: Schema.Array(Schema.String),
  }),
  /** As DCN da EPT que regem o curso, da Res. CNE/CP nº 2/2026 para trás (regência e revogações). */
  cadeia: Schema.Array(Schema.String),
  indicador: Schema.String,
  /** A DCN mais recente da cadeia que o PPC cita. */
  dcn_mais_recente: Schema.NullOr(Schema.String),
  /** DCN da cadeia citadas no PPC, com as linhas e as regras do resolvedor. */
  dcn_citadas: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      titulo: Schema.String,
      linhas: Schema.Array(Schema.Int),
      regras: Schema.Array(Schema.String),
    }),
  ),
  link: EsquemaLink,
});
export type Curso = typeof Curso.Type;

export const Dados = Schema.Struct({
  criterio: Schema.String,
  /** Cursos por indicador, no recorte dos filtros (sem filtros, todos os alcançados). */
  totais: Schema.Record(Schema.String, inteiro({ minimo: 0 })),
  /** Cursos pela DCN mais recente que o PPC cita, no mesmo recorte, da mais nova para a mais antiga. */
  por_dcn: Schema.Array(Schema.Struct({ id: Schema.String, titulo: Schema.String, cursos: inteiro({ minimo: 0 }) })),
  /** Vazia sem filtros: use `campus`, `curso` ou `indicador` para ver a lista. */
  cursos: Schema.Array(Curso),
});

/** O alcance que não é `rege`, entre parênteses: a condição não avaliada ou o campo vazio no cadastro. */
function textoAlcance(alcance: Curso["alcance"]): string {
  if (alcance.tipo === "rege-se") return ` (rege se ${alcance.condicoes.join("; ")})`;
  if (alcance.tipo === "indeterminado") {
    return ` (alcance indeterminado: falta ${alcance.campos_faltando.join(", ")} no cadastro)`;
  }
  return "";
}

/** A linha de um curso no texto (também mede o item na paginação pelo teto). */
export function linhaCurso(c: Curso): string {
  const dcn = c.dcn_citadas.map((d) => `${comLink(d.titulo, linkNorma(d.id))} (linhas ${d.linhas.join(", ")})`);
  return `- ${comLink(c.nome, c.link)} \`${c.curso}\`, ${c.forma_oferta ?? "forma não informada"}, PPC ${c.ppc_ano ?? "sem ano"}${textoAlcance(c.alcance)}: **${ROTULOS_INDICADOR[c.indicador as Indicador] ?? c.indicador}**${dcn.length ? ` — ${dcn.join("; ")}` : ""}`;
}

export const adequacaoArt71 = definirFerramenta({
  nome: "adequacao_art71",
  titulo: "Adequação ao art. 71",
  descricao:
    "Cursos técnicos e superiores de tecnologia em oferta alcançados pelo art. 71 da Res. CNE/CP nº 2/2026, que dá prazo de adequação, com a DCN da EPT mais recente que cada PPC cita entre as que regem o curso. Use quando perguntarem quais PPCs ainda precisam ser atualizados para a nova DCN da EPT. Sem filtros, devolve os totais por indicador e por DCN; filtre por campus, curso, nível ou indicador para ver a lista.",
  entrada: Entrada,
  dados: Dados,
  texto({ dados: d }) {
    const total = Object.values(d.totais).reduce((a, b) => a + b, 0);
    const totais = Object.entries(d.totais)
      .filter(([, n]) => n > 0)
      .map(([i, n]) => `- ${ROTULOS_INDICADOR[i as Indicador] ?? i} (\`${i}\`): ${n}`);
    const partes = [
      `Adequação ao ${comLink("art. 71 da Res. CNE/CP nº 2/2026", linkNorma("br/cne-cp/res/2026/2", "art71"))}: ${total} cursos alcançados${d.cursos.length ? " no recorte" : ""}.`,
      `Critério: ${d.criterio}`,
      ["Por indicador:", ...totais].join("\n"),
    ];
    if (d.por_dcn.length) {
      partes.push(
        [
          "Pela DCN mais recente citada:",
          ...d.por_dcn.map((p) => `- ${comLink(p.titulo, linkNorma(p.id))}: ${p.cursos}`),
        ].join("\n"),
      );
    }
    if (d.cursos.length) partes.push(d.cursos.map(linhaCurso).join("\n"));
    else if (total > 0) partes.push("Para ver a lista, filtre por `campus`, `curso`, `nivel` ou `indicador`.");
    return partes.join("\n\n");
  },
});
