/**
 * Ferramenta 12, `ficha_curso`: tudo sobre um curso, composto das consultas do kb que as outras
 * ferramentas usam. Dados do curso, CNCT e ofertas vêm de `Cursos.listar` (`listar_cursos`); os fatos,
 * de `Ppcs.fatos` (`fatos_ppc`); as normas que regem o curso, de `Cursos.regencia` (as regras
 * conferidas de `regencia.yaml`); as normas citadas, de `Ppcs.normasCitadas`, cujas contagens
 * são as de `citacoes_da_norma` para o PPC; a adequação, da própria `adequacao_art71`; as transições,
 * das normas citadas, menos as que a regência diz não alcançarem o curso. É também o conteúdo do link
 * `ifpr://curso/…` no app.
 */
import * as Schema from "effect/Schema";
import type { Indicador } from "@simplifica-if/kb/adequacao/art71";
import { EsquemaLink, FatosPpc, TransicaoResumo } from "../contratos.ts";
import { inteiro, textoAparado } from "../esquema.ts";
import { linkNorma } from "../links.ts";
import { linhasNoOrcamento } from "../orcamento.ts";
import { comLink } from "../texto.ts";
import { linhaTransicao, textoFatosPpc } from "./comum-ppcs.ts";
import { definirFerramenta } from "./ferramenta.ts";

export const MatrizSuapFicha = Schema.Struct({
  matriz_id: Schema.Int,
  descricao: Schema.String,
  ano: Schema.NullOr(Schema.Int),
  ch_exibida_h: Schema.Finite,
  estagio_exigido: Schema.Boolean,
  ch_estagio_h: Schema.NullOr(Schema.Finite),
  url: Schema.NullOr(Schema.String),
});

export const SuapFichaCurso = Schema.NullOr(
  Schema.Struct({
    id: Schema.Int,
    codigo: Schema.NullOr(Schema.String),
    vagas: Schema.NullOr(Schema.Int),
    situacao: Schema.NullOr(Schema.String),
    carga_horaria_comum_h: Schema.NullOr(Schema.Finite),
    coletado_em: Schema.NullOr(Schema.String),
    matrizes: Schema.Array(MatrizSuapFicha),
  }),
);

export const TETO_FICHA_CURSO = 13400;

/** O que o PPC cita de uma norma que rege o curso (`cita-so-antecessora`: só a norma que ela revogou). */
export const CitacaoDaRegente = Schema.Literals(["cita", "cita-so-antecessora", "cita-as-duas", "nao-cita", "sem-ppc"]);
export type CitacaoDaRegente = typeof CitacaoDaRegente.Type;

/** Uma norma que rege o curso (`regencia.yaml`, só as regras conferidas), na data da consulta. */
export const NormaQueRege = Schema.Struct({
  id: Schema.String,
  titulo: Schema.String,
  /** `federal` (ID `br/…`) ou `ifpr`; `outra` fora delas. A lista vem da federal ao IFPR. */
  esfera: Schema.Literals(["federal", "ifpr", "outra"]),
  /**
   * Na data: `vigente`; `futura` (ainda não em vigor, como a que aguarda publicação); ou
   * `revogada-sem-sucessora` (revogada, e nenhuma norma que a revogou se aplica a este curso).
   */
  situacao: Schema.Literals(["vigente", "futura", "revogada-sem-sucessora"]),
  /** O status de vigência na data (`vigente`, `alterada`, `ainda-nao-vigente`, `revogada`…). */
  status_vigencia: Schema.String,
  aguardando_publicacao: Schema.Boolean,
  /**
   * Do que depende a norma valer para o curso, quando o cadastro não o diz ("o PPC incluir atividades de
   * extensão…"): mostrado, nunca avaliado. Vazio quando vale sem condição.
   */
  condicoes: Schema.Array(Schema.String),
  /** Os campos do cadastro (nível, forma de oferta, modalidade) que a regra exige e o curso não tem. */
  alcance_indeterminado: Schema.Array(Schema.String),
  /** O que o PPC vigente cita: esta norma, só a que ela revogou, as duas, nenhuma, ou o curso não tem PPC. */
  ppc: CitacaoDaRegente,
  /** As normas revogadas por esta, que valiam para o curso e que o PPC cita. */
  antecessoras_citadas: Schema.Array(
    Schema.Struct({ id: Schema.String, titulo: Schema.String, status_vigencia: Schema.String, link: EsquemaLink }),
  ),
  /** As regras de transição que a regência dá para este tipo de curso, com a situação na data. */
  transicoes: Schema.Array(TransicaoResumo),
  /**
   * Por que a norma vale para o curso: o dispositivo e o trecho da evidência e a nota da curadoria (que
   * pode registrar uma decisão do mantenedor, e não o texto da norma).
   */
  regras: Schema.Array(
    Schema.Struct({
      condicao: Schema.NullOr(Schema.String),
      evidencia: Schema.Struct({ em: Schema.String, trecho: Schema.String, link: EsquemaLink }),
      nota: Schema.NullOr(Schema.String),
    }),
  ),
  link: EsquemaLink,
});
export type NormaQueRege = typeof NormaQueRege.Type;

const ROTULOS_SITUACAO: Readonly<Record<NormaQueRege["situacao"], string>> = {
  vigente: "vigente",
  futura: "ainda não está em vigor",
  "revogada-sem-sucessora": "revogada, sem norma que a substitua para este curso",
};

/**
 * Uma norma que rege o curso numa linha de Markdown, para a IA. As transições de `jaListadas` (as que a
 * ficha traz adiante, com a regra) não se repetem aqui.
 */
export function linhaNormaQueRege(n: NormaQueRege, jaListadas: ReadonlySet<string> = new Set()): string {
  const situacao =
    n.situacao === "futura" && n.aguardando_publicacao
      ? "ainda não está em vigor (aguardando publicação)"
      : ROTULOS_SITUACAO[n.situacao];
  const partes = [`- ${comLink(n.titulo, n.link)} (${n.esfera}): ${situacao}`];
  if (n.condicoes.length > 0) partes.push(`vale se ${n.condicoes.join("; ou ")}`);
  if (n.alcance_indeterminado.length > 0) {
    partes.push(`pode valer: o cadastro do curso não tem ${n.alcance_indeterminado.join(", ")}`);
  }
  const anteriores = n.antecessoras_citadas.map((a) => comLink(a.titulo, a.link)).join(", ");
  partes.push(
    {
      cita: "o PPC cita",
      "cita-so-antecessora": `o PPC cita só a anterior, ${anteriores}`,
      "cita-as-duas": `o PPC cita esta e a anterior, ${anteriores}`,
      "nao-cita": "o PPC não cita",
      "sem-ppc": "sem PPC na base",
    }[n.ppc],
  );
  const transicoes = n.transicoes.filter((t) => !jaListadas.has(t.id));
  if (transicoes.length > 0)
    partes.push(`transições: ${transicoes.map((t) => `${t.id} (${t.situacao_na_data})`).join(", ")}`);
  const evidencias = n.regras.map((r) => `\`${r.evidencia.em}\`${r.nota ? ` (nota: ${r.nota})` : ""}`);
  partes.push(`evidência: ${evidencias.join("; ")}`);
  return `${partes.join("; ")}.`;
}

/**
 * Os rótulos dos indicadores de adequação ao art. 71, os mesmos do `ROTULOS_INDICADOR` do kb (o teste
 * confere). Ficam copiados aqui porque este módulo é também contrato do `GrupoLeitura`, que a
 * interface do app importa: o `adequacao/art71.ts` do kb importa o `texto.ts`, que traz o `node:fs`.
 * O tipo vem do kb só em tempo de compilação.
 */
export const ROTULOS_INDICADOR: Readonly<Record<Indicador, string>> = {
  "cita-cne-cp-2-2026": "cita a Res. CNE/CP nº 2/2026",
  "cita-so-antecessora": "cita só DCN anterior à Res. CNE/CP nº 2/2026",
  "nao-cita-dcn": "não cita DCN da EPT",
  "sem-ppc-convertido": "sem PPC convertido na base",
};

export const Entrada = Schema.Struct({
  curso: textoAparado(
    { minimo: 3, maximo: 300 },
    'o curso: "campus/curso" ou "curso:campus/curso" ("curitiba/tecnico-em-enfermagem"), vindo de listar_cursos',
  ),
});

export const Dados = Schema.Struct({
  curso: Schema.Struct({
    id: Schema.String,
    nome: Schema.String,
    nivel: Schema.NullOr(Schema.String),
    forma_oferta: Schema.NullOr(Schema.String),
    modalidade: Schema.NullOr(Schema.String),
    situacao: Schema.NullOr(Schema.String),
    link: EsquemaLink,
  }),
  campus: Schema.Struct({ id: Schema.String, nome: Schema.String, link: EsquemaLink }),
  cnct: Schema.NullOr(
    Schema.Struct({
      id: Schema.String,
      nome: Schema.String,
      eixo: Schema.NullOr(Schema.String),
      carga_horaria_minima: Schema.NullOr(Schema.Finite),
      link: EsquemaLink,
    }),
  ),
  ppc: Schema.NullOr(
    Schema.Struct({
      id: Schema.String,
      ano: Schema.NullOr(Schema.Int),
      link: EsquemaLink,
      /** Seções do PPC na ordem do documento; o ID vai para `ler_secao`. */
      secoes: Schema.Array(
        Schema.Struct({
          id: Schema.String,
          tipo: Schema.String,
          titulo: Schema.String,
          linha_inicio: Schema.Int,
          linha_fim: Schema.Int,
        }),
      ),
    }),
  ),
  /** Versões anteriores do PPC do curso, substituídas, que ficam na base (da mais nova à mais antiga). */
  ppcs_substituidos: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      versao: Schema.String,
      ano: Schema.NullOr(Schema.Int),
      substituido_por: Schema.String,
      link: EsquemaLink,
    }),
  ),
  suap: SuapFichaCurso,
  ofertas: Schema.Array(
    Schema.Struct({
      processo: Schema.String,
      turno: Schema.NullOr(Schema.String),
      vagas: Schema.NullOr(Schema.Finite),
    }),
  ),
  fatos: Schema.NullOr(FatosPpc),
  /**
   * As normas que regem o curso (diretrizes nacionais, organização didático-pedagógica do IFPR e os
   * regulamentos de componente), pelas regras conferidas de `regencia.yaml`, na data `em` (o dia da
   * consulta). Reger não quer dizer que o PPC tenha de citar: `ppc: nao-cita` não é desconformidade.
   */
  normas_que_regem: Schema.Struct({ em: Schema.String, normas: Schema.Array(NormaQueRege) }),
  /** Todas as normas que o PPC vigente cita, com as que regem o curso. */
  normas_citadas: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      titulo: Schema.String,
      status_vigencia: Schema.NullOr(Schema.String),
      ocorrencias: inteiro({ minimo: 1 }),
      link: EsquemaLink,
    }),
  ),
  /**
   * `null` quando o art. 71 não alcança o curso pela regência (não é técnico nem de tecnologia em
   * oferta). `dcn_mais_recente`: a DCN mais recente que o PPC cita entre as que regem o curso.
   */
  adequacao_art71: Schema.NullOr(
    Schema.Struct({
      indicador: Schema.String,
      dcn_mais_recente: Schema.NullOr(Schema.Struct({ id: Schema.String, titulo: Schema.String })),
    }),
  ),
  /**
   * Regras de transição das normas que o PPC cita (ou que preservam efeitos delas). Da norma que tem
   * regra em `regencia.yaml`, só as que a regência dá para este tipo de curso.
   */
  transicoes_aplicaveis: Schema.Array(TransicaoResumo),
});

export const fichaCurso = definirFerramenta({
  nome: "ficha_curso",
  titulo: "Ficha do curso",
  descricao:
    "Tudo sobre um curso do IFPR: dados institucionais, PPC vigente, CNCT, ofertas, fatos do PPC cruzados com o SUAP (divergências), as normas que regem o curso (diretrizes nacionais e normas do IFPR para aquele tipo de curso, com o que o PPC cita delas), as outras normas que o PPC cita e prazos de adequação. Reger não quer dizer que o PPC tenha de citar a norma. Use quando a pergunta for sobre um curso específico.",
  entrada: Entrada,
  dados: Dados,
  texto({ dados: d }) {
    const c = d.curso;
    const partes = [
      `## ${comLink(c.nome, c.link)} — ${comLink(d.campus.nome, d.campus.link)}`,
      [c.nivel, c.forma_oferta, c.modalidade, c.situacao].filter(Boolean).join(", "),
    ];
    partes.push(
      d.cnct
        ? `CNCT: ${comLink(d.cnct.nome, d.cnct.link)}${d.cnct.eixo ? `, eixo ${d.cnct.eixo}` : ""}${d.cnct.carga_horaria_minima ? `, carga horária mínima ${d.cnct.carga_horaria_minima} h` : ""}.`
        : "CNCT: sem habilitação do CNCT registrada.",
    );
    if (d.suap) partes.push(`SUAP: ${d.suap.id}${d.suap.codigo ? `, código ${d.suap.codigo}` : ""}.`);
    partes.push(
      d.ofertas.length
        ? [
            "Ofertas:",
            ...d.ofertas.map((o) => `- ${o.processo}: ${o.turno ?? "turno não informado"}, ${o.vagas ?? "?"} vagas`),
          ].join("\n")
        : "Ofertas: nenhuma registrada.",
    );
    partes.push(textoNormasQueRegem(d.normas_que_regem, new Set(d.transicoes_aplicaveis.map((t) => t.id))));
    if (d.adequacao_art71) {
      const dcn = d.adequacao_art71.dcn_mais_recente;
      partes.push(
        `Adequação ao ${comLink("art. 71 da Res. CNE/CP nº 2/2026", linkNorma("br/cne-cp/res/2026/2", "art71"))} (prazo de adequação): **${ROTULOS_INDICADOR[d.adequacao_art71.indicador as Indicador] ?? d.adequacao_art71.indicador}**${dcn && d.adequacao_art71.indicador !== "cita-cne-cp-2-2026" ? ` (a mais recente citada: ${comLink(dcn.titulo, linkNorma(dcn.id))})` : ""}.`,
      );
    }
    if (d.transicoes_aplicaveis.length) {
      partes.push(
        [
          "Regras de transição das normas citadas:",
          ...linhasNoOrcamento(d.transicoes_aplicaveis.map(linhaTransicao), 1500, "regras"),
        ].join("\n"),
      );
    }
    if (d.ppc) {
      partes.push(`PPC vigente: ${comLink(d.ppc.id, d.ppc.link)} (${d.ppc.ano ?? "ano não informado"}).`);
      if (d.ppcs_substituidos.length) {
        partes.push(
          `PPCs anteriores (substituídos, ficam na base): ${d.ppcs_substituidos.map((p) => comLink(p.id, p.link)).join("; ")}.`,
        );
      }
      if (d.fatos) partes.push(textoFatosPpc(d.fatos, { cabecalho: false }));
      const jaDitas = idsDasRegentes(d.normas_que_regem.normas);
      const outras = d.normas_citadas.filter((n) => !jaDitas.has(n.id));
      const rotulo = jaDitas.size > 0 ? "Outras normas que o PPC cita" : "Normas que o PPC cita";
      partes.push(
        outras.length
          ? [
              `${rotulo} (ocorrências; detalhes em \`citacoes_da_norma\` com \`ppc\`; a lista inteira, com as que regem o curso, em \`normas_citadas\` no JSON):`,
              ...linhasNoOrcamento(
                outras.map(
                  (n) =>
                    `- ${comLink(n.titulo, n.link)}${n.titulo === n.id ? "" : ` \`${n.id}\``} (${n.status_vigencia ?? "sem status"}): ${n.ocorrencias}`,
                ),
                2000,
                "normas (lista completa no JSON)",
              ),
            ].join("\n")
          : d.normas_citadas.length
            ? `${rotulo}: nenhuma além das que regem o curso.`
            : "Normas que o PPC cita: nenhuma citação identificada.",
      );
      partes.push(
        [
          `Seções do PPC (para \`ler_secao\`, o ID é \`${d.ppc.id.replace(/^ppc:/, "")}#<seção>\`):`,
          ...linhasNoOrcamento(
            d.ppc.secoes.map((s) => `- \`#${s.id.split("#")[1]}\` ${s.titulo} [${s.tipo}]`),
            3200,
            "seções (lista completa no JSON; ou use `buscar_secoes` com `ppc`)",
          ),
        ].join("\n"),
      );
    } else {
      partes.push("PPC: sem PPC convertido na base.");
    }
    return partes.join("\n\n");
  },
});

/** As normas da seção "que regem" (as regentes e as anteriores que o PPC cita), para a lista das outras citadas. */
export function idsDasRegentes(normas: ReadonlyArray<NormaQueRege>): ReadonlySet<string> {
  return new Set(normas.flatMap((n) => [n.id, ...n.antecessoras_citadas.map((a) => a.id)]));
}

function textoNormasQueRegem(
  r: (typeof Dados.Type)["normas_que_regem"],
  transicoesListadas: ReadonlySet<string>,
): string {
  if (r.normas.length === 0) return "Normas que regem o curso: nenhuma registrada na base para este tipo de curso.";
  return [
    `Normas que regem o curso em ${r.em}, por tipo de curso (reger não obriga o PPC a citar, e "não cita" não é desconformidade; o que o PPC precisa citar está nos critérios da revisão de PPC):`,
    ...linhasNoOrcamento(
      r.normas.map((n) => linhaNormaQueRege(n, transicoesListadas)),
      3200,
      "normas (lista completa no JSON)",
    ),
  ].join("\n");
}
