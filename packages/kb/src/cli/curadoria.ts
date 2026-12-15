/**
 * Comandos de curadoria da CLI `kb`, que leem os arquivos do checkout ou medem a base:
 *
 *   pnpm kb propor-relacoes [--json]
 *   pnpm kb avaliar-resolvedor [--json]
 *   pnpm kb avaliar-busca [--json]
 *   pnpm kb fatos-a-revisar [--limite 30] [--json]
 *   pnpm kb regencia [<curso>] [--nivel médio] [--forma integrado] [--em AAAA-MM-DD] [--json]
 *
 * As consultas à base são as ferramentas do `simplifica-mcp` (`packages/mcp/src/kb.ts` monta a CLI
 * com os dois conjuntos). Saídas sem relógio e com ordem estável.
 */
import * as Console from "effect/Console";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Argument from "effect/cli/Argument";
import * as Command from "effect/cli/Command";
import * as Flag from "effect/cli/Flag";
import * as Cursos from "../Cursos.ts";
import * as FontesNormativas from "../FontesNormativas.ts";
import { avaliarBusca } from "../avaliacao/busca-secoes.ts";
import { avaliarResolvedor, lerAnotacoes } from "../avaliacao/resolvedor.ts";
import { carregarRegistro } from "../normas/registro.ts";
import { carregarRegencia } from "../normas/regencia.ts";
import {
  type AlcanceNoCurso,
  type NormaQueRege,
  normasQueRegemEm,
  type ResultadoRegencia,
  type TransicaoNoCurso,
} from "../normas/regencia-curso.ts";
import { proporRelacoes } from "../normas/relacoes.ts";
import * as Ppcs from "../Ppcs.ts";
import {
  camadaRepositorio,
  Checkout,
  EntradaDaCuradoriaInvalida,
  FalhaNaCuradoria,
  flagJson,
  imprimir,
  paraJson,
  paraJsonCompacto,
  flagTexto,
} from "./comum.ts";

export const proporRelacoesCmd = Command.make(
  "propor-relacoes",
  { json: flagJson },
  Effect.fn("kb.proporRelacoes")(function* ({ json }) {
    const { raiz } = yield* Checkout;
    const propostas = yield* Effect.try({
      try: () => proporRelacoes(raiz),
      catch: (cause) => new FalhaNaCuradoria({ comando: "propor-relacoes", cause }),
    });
    if (json) return yield* Console.log(paraJson(propostas));
    yield* imprimir([
      `${propostas.length} propostas não registradas nem descartadas em relacoes.yaml`,
      ...propostas.map((p) => `  ${p.tipo} ${p.origem}${p.operador} → ${p.alvos.join(", ") || "?"}: ${p.trecho}`),
    ]);
  }),
).pipe(
  Command.withDescription(
    "Propostas do regex sobre o texto das normas ainda não registradas nem descartadas em relacoes.yaml.",
  ),
);

export const avaliarResolvedorCmd = Command.make(
  "avaliar-resolvedor",
  { json: flagJson },
  Effect.fn("kb.avaliarResolvedor")(function* ({ json }) {
    const { raiz } = yield* Checkout;
    const resultado = yield* Effect.try({
      try: () => avaliarResolvedor(lerAnotacoes(raiz), carregarRegistro(raiz), raiz),
      catch: (cause) => new FalhaNaCuradoria({ comando: "avaliar-resolvedor", cause }),
    });
    if (json) return yield* Console.log(paraJson(resultado));
    yield* imprimir([
      `${resultado.ppcs} PPCs, ${resultado.linhas} linhas, ${resultado.anotados} citações anotadas, ${resultado.emitidos} emitidas`,
      `precisão ${resultado.precisao}  recall ${resultado.recall}  dispositivos ${resultado.dispositivos.taxa}`,
      ...resultado.problemas.map((problema) => `PROBLEMA: ${problema}`),
      ...resultado.erros.map(
        (erro) =>
          `${erro.tipo.padEnd(15)} ${erro.id.padEnd(38)} ${(erro.regra ?? "").padEnd(24)} ${erro.ppc} L${erro.linha}`,
      ),
    ]);
  }),
).pipe(Command.withDescription("Mede precisão e recall do resolvedor no conjunto anotado (avaliacao/resolvedor/)."));

export const avaliarBuscaCmd = Command.make(
  "avaliar-busca",
  { json: flagJson },
  Effect.fn("kb.avaliarBusca")(function* ({ json }) {
    const { raiz } = yield* Checkout;
    const resultado = yield* avaliarBusca({ raiz });
    if (json) return yield* Console.log(paraJson(resultado));
    const linhas = [`${resultado.consultas} consultas, recall@${resultado.k} (meta ${resultado.meta}):`];
    for (const [m, v] of Object.entries(resultado.recall)) linhas.push(`  ${m.padEnd(9)} ${v}`);
    for (const d of resultado.detalhes) {
      const perdas = Object.entries(d.faltando).filter(([, l]) => l.length);
      if (!perdas.length) continue;
      linhas.push(`${d.id} "${d.consulta}" ${paraJsonCompacto(d.recall)}`);
      for (const [m, l] of perdas) for (const x of l) linhas.push(`    ${m}: falta ${x}`);
    }
    yield* imprimir(linhas);
  }, Effect.provide(camadaRepositorio)),
).pipe(
  Command.withDescription(
    "Recall@10 da busca de seções no conjunto rotulado (avaliacao/busca-secoes/), com e sem stemmer e sinônimos.",
  ),
);

const DESCRICAO_MOTIVO: Record<Ppcs.MotivoRevisao, string> = {
  "valores-alternativos": "com valores alternativos no PPC",
  "unidade-desconhecida": "com horas sem unidade conhecida",
  "sem-revisao": "só sem revisão",
};

export const fatosARevisarCmd = Command.make(
  "fatos-a-revisar",
  {
    json: flagJson,
    limite: Flag.Int("limite").pipe(
      Flag.withDescription("quantos fatos mostrar no texto (todos, sem a flag)"),
      Flag.optional,
    ),
  },
  Effect.fn("kb.fatosARevisar")(function* ({ json, limite }) {
    const ppcs = yield* Ppcs.Ppcs;
    const fila = yield* ppcs.filaRevisaoFatos;
    if (json) return yield* Console.log(paraJson(fila));
    const totais = new Map<Ppcs.MotivoRevisao, number>();
    for (const fato of fila) totais.set(fato.motivos[0]!, (totais.get(fato.motivos[0]!) ?? 0) + 1);
    const mostrados = Option.match(limite, { onNone: () => fila, onSome: (n) => fila.slice(0, Math.max(0, n)) });
    yield* imprimir([
      `${fila.length} fatos de PPC sem revisão humana (status extraido): ${[...totais].map(([m, n]) => `${n} ${DESCRICAO_MOTIVO[m]}`).join(", ") || "nenhum"}`,
      "A revisão entra em base-conhecimento/fatos-ppc.yaml, com revisor e data.",
      ...mostrados.flatMap((f) => [
        "",
        `${f.ppc}${f.vigente ? "" : " (substituído)"} ${f.fato} = ${f.valor}${f.unidade ? ` (${f.unidade})` : ""} [${f.motivos.map((m) => DESCRICAO_MOTIVO[m]).join("; ")}]`,
        `  ${f.path}:${f.linha}: ${f.trecho_fonte}`,
        ...(Array.isArray(f.alternativas) && f.alternativas.length > 0
          ? [`  alternativas: ${paraJsonCompacto(f.alternativas)}`]
          : []),
      ]),
      ...(mostrados.length < fila.length
        ? ["", `… e mais ${fila.length - mostrados.length} (sem --limite, todos)`]
        : []),
    ]);
  }, Effect.provide(camadaRepositorio)),
).pipe(
  Command.withDescription(
    "A fila de revisão dos fatos de PPC: os extraídos por regra, primeiro os com valores alternativos e as horas sem unidade conhecida.",
  ),
);

// ---------------------------------------------------------------------------------------------
// Regência: a conferência de base-conhecimento/regencia.yaml, com o rascunho (o banco só tem as conferidas)

const SITUACAO: Record<NormaQueRege["situacao"], string> = {
  vigente: "vigente",
  futura: "futura",
  "revogada-sem-sucessora": "revogada sem sucessora para este curso",
};

const EIXO: Record<NormaQueRege["citacao"]["eixo"], string> = {
  cita: "cita",
  "cita-so-antecessora": "cita só a antecessora",
  "cita-as-duas": "cita as duas",
  "nao-cita": "não cita",
  "sem-ppc": "sem PPC",
};

/** `verbo`: "rege" na norma em vigor ou futura; "alcançava" na revogada. */
function textoAlcance(alcance: AlcanceNoCurso, verbo: "rege" | "alcançava" = "rege"): string {
  const rascunho = alcance.rascunho ? " [rascunho]" : "";
  if (alcance.tipo === "rege") return `${verbo}${rascunho}`;
  if (alcance.tipo === "rege-se") return `${verbo} se ${alcance.condicoes.join("; ou ")}${rascunho}`;
  return `alcance indeterminado (cadastro sem ${alcance.campos_faltando.join(", ")})${rascunho}`;
}

function textoCitacao(citacao: { linhas: ReadonlyArray<number>; so_bibliografia: boolean } | null): string {
  if (citacao === null) return "não cita";
  const linhas = citacao.linhas.slice(0, 6).map((l) => `L${l}`);
  if (citacao.linhas.length > 6) linhas.push("…");
  return `cita (${linhas.join(", ")})${citacao.so_bibliografia ? ", só na bibliografia" : ""}`;
}

function textoTransicao(t: TransicaoNoCurso): string {
  const prazo =
    t.fim_em !== null ? `até ${t.fim_em}` : t.fim === "sem-prazo" ? "sem prazo" : `prazo ${t.fim} quando começar`;
  return `${t.id} (${t.tipo}, ${t.situacao}, ${prazo})`;
}

/** A situação na data, com o status de vigência quando ele diz algo a mais. */
function textoSituacao(n: NormaQueRege): string {
  if (n.situacao === "futura") {
    return n.aguardando_publicacao ? "futura, aguardando publicação" : `futura, vigente a partir de ${n.vigente_de}`;
  }
  return n.situacao === "vigente" && n.status !== "vigente" ? `vigente (${n.status})` : SITUACAO[n.situacao];
}

function linhasDaNorma(n: NormaQueRege): string[] {
  const eixo = n.citacao.eixo;
  const ppc =
    eixo === "cita"
      ? textoCitacao(n.citacao.norma)
      : eixo === "cita-as-duas"
        ? `cita as duas; esta: ${textoCitacao(n.citacao.norma)}`
        : EIXO[eixo];
  const linhas = [
    `  ${n.titulo} (${n.norma}): ${textoSituacao(n)}; ${textoAlcance(n.alcance, n.situacao === "revogada-sem-sucessora" ? "alcançava" : "rege")}`,
    `    PPC: ${ppc}`,
  ];
  for (const regra of n.alcance.regras) {
    linhas.push(`    regra ${regra.indice}: ${regra.evidencia.em}${regra.nota ? ` — ${regra.nota}` : ""}`);
  }
  if (n.transicoes.length > 0) linhas.push(`    transições: ${n.transicoes.map(textoTransicao).join("; ")}`);
  if (n.substituira.length > 0) linhas.push(`    substituirá: ${n.substituira.join(", ")}`);
  if (n.situacao === "revogada-sem-sucessora") {
    linhas.push(`    revogada por: ${n.revogada_por.join(", ") || "sem relação registrada"} (não alcança o curso)`);
  }
  for (const a of n.antecessoras) {
    const via = a.via.length > 0 ? `, via ${a.via.join(" → ")}` : "";
    linhas.push(
      `    antecessora: ${a.titulo} (${a.norma}${via}): ${a.status}; ${textoAlcance(a.alcance, "alcançava")}`,
    );
    linhas.push(`      PPC: ${textoCitacao(a.citacao)}`);
    if (a.transicoes_abertas.length > 0) {
      linhas.push(`      transições abertas: ${a.transicoes_abertas.map(textoTransicao).join("; ")}`);
    }
  }
  return linhas;
}

const ESFERA: Record<NormaQueRege["esfera"], string> = { federal: "Federal", ifpr: "IFPR", outra: "Outras" };

function linhasDoCurso(r: ResultadoRegencia): string[] {
  const c = r.curso;
  const cadastro = [c.nivel, c.forma_oferta, c.modalidade].map((v) => v ?? "?").join(", ");
  const linhas = [`${c.id} — ${c.nome} (${cadastro}); ${c.ppc ?? "sem PPC"}`];
  if (r.normas.length === 0) linhas.push("  nenhuma norma de regencia.yaml alcança o curso");
  for (const esfera of ["federal", "ifpr", "outra"] as const) {
    const normas = r.normas.filter((n) => n.esfera === esfera);
    if (normas.length === 0) continue;
    linhas.push(` ${ESFERA[esfera]}`);
    for (const n of normas) linhas.push(...linhasDaNorma(n));
  }
  return linhas;
}

/** Uma linha por curso, para a conferência de muitos: norma, situação, alcance e citação. */
function linhaResumo(r: ResultadoRegencia): string {
  const c = r.curso;
  const normas = r.normas.map((n) => {
    const curto = n.norma.replace(/^(br|ifpr)\//, "");
    const alcance = n.alcance.tipo === "rege" ? "" : n.alcance.tipo === "rege-se" ? " se…" : " ?";
    const antecessoras =
      n.antecessoras.length > 0 ? ` ←${n.antecessoras.map((a) => a.norma.replace(/^(br|ifpr)\//, "")).join(",")}` : "";
    const situacao = n.situacao === "vigente" ? "" : n.situacao === "futura" ? " (futura)" : " (sem sucessora)";
    return `${curto}${situacao}${alcance}${antecessoras}: ${EIXO[n.citacao.eixo]}`;
  });
  return `${c.id} [${[c.nivel, c.forma_oferta, c.modalidade].map((v) => v ?? "?").join("/")}] ${normas.join(" | ") || "—"}`;
}

const RE_DATA = /^\d{4}-\d{2}-\d{2}$/;

/** O ID do curso no cadastro: `curso:campus/curso` ou `campus/curso`. */
const idDoCurso = (texto: string) => (texto.startsWith("curso:") ? texto : `curso:${texto}`);

export const regenciaCmd = Command.make(
  "regencia",
  {
    curso: Argument.String("curso").pipe(
      Argument.withDescription("o curso (campus/curso ou curso:campus/curso); sem ele, todos os cursos"),
      Argument.optional,
    ),
    nivel: flagTexto("nivel", "sem curso: só os cursos deste nível (médio, superior, pós-graduação…)"),
    forma: flagTexto("forma", "sem curso: só os cursos desta forma de oferta (integrado, licenciatura…)"),
    em: flagTexto("em", "data da vigência, AAAA-MM-DD (padrão: hoje)"),
    json: flagJson,
  },
  Effect.fn("kb.regencia")(
    function* ({ curso, nivel, forma, em, json }) {
      const { raiz } = yield* Checkout;
      const regencia = yield* Effect.try({
        try: () => carregarRegencia(raiz),
        catch: (cause) => new FalhaNaCuradoria({ comando: "regencia", cause }),
      });
      const fontes = yield* FontesNormativas.FontesNormativas;
      const data = Option.isSome(em) ? em.value : yield* fontes.diaDaVigencia;
      if (!RE_DATA.test(data)) return yield* new EntradaDaCuradoriaInvalida({ campo: "em", valor: data });
      const cadastro = yield* (yield* Cursos.Cursos).cadastroParaRegencia(regencia.map((n) => n.norma));
      const escolhidos = Option.match(curso, {
        onNone: () =>
          cadastro.filter(
            (c) =>
              Option.match(nivel, { onNone: () => true, onSome: (v) => c.curso.nivel === v }) &&
              Option.match(forma, { onNone: () => true, onSome: (v) => c.curso.forma_oferta === v }),
          ),
        onSome: (id) => cadastro.filter((c) => c.curso.id === idDoCurso(id)),
      });
      if (Option.isSome(curso) && escolhidos.length === 0) {
        return yield* new EntradaDaCuradoriaInvalida({ campo: "curso", valor: curso.value });
      }
      const fonte = { ...fontes, regencia };
      const resultados = escolhidos.map((c) => normasQueRegemEm(c.curso, c.citacoes, data, fonte));
      if (json) return yield* Console.log(paraJson(Option.isSome(curso) ? resultados[0] : resultados));
      const cabecalho = [
        `Regência em ${data} (base-conhecimento/regencia.yaml). [rascunho]: regra sem confirmado_em, fora do banco e da ficha do curso.`,
      ];
      if (Option.isSome(curso)) return yield* imprimir([...cabecalho, "", ...linhasDoCurso(resultados[0]!)]);
      yield* imprimir([...cabecalho, `${resultados.length} cursos.`, "", ...resultados.map(linhaResumo)]);
    },
    Effect.provide(camadaRepositorio.pipe(Layer.provide(FontesNormativas.layerVigenciaHoje))),
  ),
).pipe(
  Command.withDescription(
    "Curadoria da regência (lê o regencia.yaml, com as regras em rascunho): as normas que regem um curso numa data, a antecessora e a citação no PPC; sem curso, uma linha por curso. A ficha do curso mostra o mesmo, só com as regras conferidas.",
  ),
);
