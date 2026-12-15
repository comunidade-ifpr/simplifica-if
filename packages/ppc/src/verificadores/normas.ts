/**
 * Verificadores D da fundamentação normativa, sobre as citações resolvidas pelo registro do kb
 * (`extrairCitacoes`) e as relações de revogação (`relacoes.yaml`):
 *
 * - referencias-vigencia-atualizada: normas revogadas citadas em qualquer ponto (a ficha responsável pela vigência);
 * - base-legal-identidade: normas revogadas nas seções de identidade, e as diretrizes que regem o curso citadas;
 * - referencias-vigencia-observavel: os marcos centrais vigentes na seção de referências, e as normas citadas no texto que
 *   faltam nela;
 * - referencias-institucionais: CNCT e marcos institucionais (PDI, PPI, Regimento) referenciados;
 * - legislacao-profissional-cnct: a legislação profissional que o CNCT indica;
 * - assistencia-estudantil-res-239: a Política de Assistência Estudantil (Res. CONSUP/IFPR nº 239/2025) e as revogadas por ela.
 *
 * As diretrizes cobradas (`diretrizesDoCurso`) são os marcos da ficha da vigência em
 * `marcos-normativos.json` cuja norma vigente rege o curso pela regência (`regencia.yaml`): hoje a DCN
 * da EPT em todo técnico e a DCNEM no integrado. Reger não é exigir citação: as outras normas que
 * regem o curso não são cobradas aqui.
 */
import { extrairCitacoes } from "@simplifica-if/kb/normas/resolver";
import {
  type Apontamento,
  apontamentoRevogada,
  type BaseVerificacao,
  chave,
  citacaoSegura,
  citacoesPorAto,
  linkCnct,
  linkNorma,
  linhasDasSecoes,
  normasRevogadasCitadas,
  type PpcPreparado,
  resultado,
  tituloDaNorma,
  type Trecho,
  trecho,
  type Verificador,
} from "./comum.ts";
import { cursoDaRevisao, type Marco, marcoDa } from "./vigencia.ts";

const LDB = "br/lei/1996/9394";
const LEI_14945 = "br/lei/2024/14945";
const PAE = "ifpr/consup/res/2025/239";
const PAE_REVOGADAS = ["ifpr/consup/res/2009/11", "ifpr/consup/res/2011/53"];

const titulo = (base: BaseVerificacao, id: string) => tituloDaNorma(base.registro, id);

/** Primeira citação segura (ou a primeira) de cada ato citado. */
function primeiraCitacao(ppc: PpcPreparado, id: string, linhas?: ReadonlySet<number>) {
  const lista = (citacoesPorAto(ppc.citacoes).get(id) ?? []).filter((c) => !linhas || linhas.has(c.linha));
  return lista.find(citacaoSegura) ?? lista[0];
}

/** A ficha da vigência: os marcos dela são as diretrizes que o PPC cita. */
const FICHA_DA_VIGENCIA = "referencias-vigencia-atualizada";

/**
 * Marcos que regem o curso de EJA (Proeja) pela regência e que a revisão não cobra nele: o art. 28,
 * § 5º da Res. CNE/CEB nº 2/2024 remete a EJA a diretrizes nacionais específicas (decisão de 15/12/2026).
 */
const MARCOS_NAO_COBRADOS_NA_EJA = new Set(["dcnem"]);

/** Uma diretriz que o PPC deve citar: a norma vigente do marco e as que a substituirão. */
type DiretrizDoCurso = { marco: Marco; id: string; aceitas: string[] };

/**
 * As diretrizes cobradas do curso: os marcos da ficha da vigência cuja norma vigente na data rege o
 * curso pela regência, sem condição nem campo indeterminado (forma vazia não cobra a DCNEM). A que
 * aguarda publicação (a Res. CNE/CP nº 2/2026) ainda não é a vigente, mas citá-la junto com a vigente,
 * ou no lugar dela, não falta.
 */
function diretrizesDoCurso(base: BaseVerificacao): DiretrizDoCurso[] {
  const curso = cursoDaRevisao(base.forma);
  const { normas } = base.regencia(curso);
  return base.marcos.flatMap((marco) => {
    if (marco.responsavel !== FICHA_DA_VIGENCIA || (curso.eja && MARCOS_NAO_COBRADOS_NA_EJA.has(marco.id))) return [];
    const vigente = normas.find(
      (n) =>
        n.situacao === "vigente" &&
        n.alcance.tipo === "rege" &&
        [n.norma, ...n.antecessoras.map((a) => a.norma)].some((id) => marco.linha.includes(id)),
    );
    if (!vigente) return [];
    const futuras = normas.filter((n) => n.situacao === "futura" && n.substituira.includes(vigente.norma));
    return [{ marco, id: vigente.norma, aceitas: [vigente.norma, ...futuras.map((n) => n.norma)] }];
  });
}

/** Primeira citação da norma em vigor do marco, ou de uma mais recente da linha. */
function citacaoDoMarco(ppc: PpcPreparado, aceitas: readonly string[], linhas?: ReadonlySet<number>) {
  for (const id of aceitas) {
    const citacao = primeiraCitacao(ppc, id, linhas);
    if (citacao) return citacao;
  }
  return undefined;
}

const evidenciaDe = (ppc: PpcPreparado, citacao: { linha: number; trecho: string } | undefined): Trecho[] =>
  citacao ? [trecho(ppc, citacao.linha, citacao.trecho)] : [];

/**
 * A norma vigente de um marco (DCN da EPT, DCNEM) não é citada. Só a ficha responsável pelo marco
 * eleva a `nao_atende`.
 */
function ausenciaDoMarco(base: BaseVerificacao, id: string, ficha: string, mensagem: string): Apontamento {
  const marco = marcoDa(id, base.relacoes, base.marcos);
  const responsavel = marco?.responsavel ?? "referencias-vigencia-atualizada";
  return responsavel === ficha
    ? { estado: "nao_atende", mensagem, trechos: [], fontes: [linkNorma(id)] }
    : {
        estado: "a_conferir",
        mensagem: `${mensagem} Registrado aqui; a pendência é da ${responsavel}.`,
        trechos: [],
        fontes: [linkNorma(id)],
      };
}

/** Os marcos em palavras de quem edita o PPC. */
const NOME_DO_MARCO: Record<string, string> = {
  dcn_ept: "as Diretrizes Curriculares Nacionais da educação profissional técnica mais recentes",
  dcnem: "as Diretrizes Curriculares Nacionais do ensino médio mais recentes",
};

/* ------------------------------------------------------------------ referencias-vigencia-atualizada */

export const normasRevogadas: Verificador = {
  id: "d-normas-revogadas",
  ficha: "referencias-vigencia-atualizada",
  descricao:
    "Normas citadas em qualquer ponto do PPC com `status_vigencia: revogada` no registro. Pendência só sem transição em curso, sem nenhuma sucessora da cadeia citada, fora de seção de histórico e quando a norma não é de marco de outra ficha (a 11/2009 é da assistencia-estudantil-res-239); senão, a conferir. E a norma vigente das diretrizes que regem o curso pela regência (DCN da EPT; no integrado, DCNEM) não citada, quando nenhuma norma da linha do marco é citada: a vigente é a que está em vigor na data (a que aguarda publicação, como a Res. CNE/CP nº 2/2026, ainda não conta).",
  verificar(ppc, base) {
    const revogadas = normasRevogadasCitadas(ppc.citacoes, ppc.citacoes, base);
    const apontamentos = revogadas.map((norma) => apontamentoRevogada(ppc, base, norma, this.ficha));
    // Diretrizes do curso: a vigente não citada, quando nenhuma norma da linha do marco é citada
    // (citada a anterior, o apontamento da revogada já trata o caso).
    const citadas = citacoesPorAto(ppc.citacoes);
    for (const { marco, id } of diretrizesDoCurso(base)) {
      if (marco.linha.some((n) => citadas.has(n))) continue;
      apontamentos.push(
        ausenciaDoMarco(
          base,
          id,
          this.ficha,
          `O PPC não cita ${titulo(base, id)}, ${NOME_DO_MARCO[marco.id] ?? "a norma mais recente desta matéria"}.`,
        ),
      );
    }
    return resultado(this, apontamentos, {
      estado: "atende",
      mensagem: `Nenhuma norma revogada entre as ${citacoesPorAto(ppc.citacoes).size} normas citadas reconhecidas, e os marcos vigentes são citados.`,
    });
  },
};

/* ------------------------------------------------------------------ base-legal-identidade */

/** Seções de identidade do curso (taxonomia `tecnico` do kb). */
const SECOES_IDENTIDADE = new Set([
  "identificacao",
  "justificativa",
  "objetivos",
  "concepcao_pedagogica",
  "perfil_egresso",
  "legislacao",
  "mundo_trabalho",
  "formato_oferta",
]);

export const baseLegalIdentidade: Verificador = {
  id: "d-base-legal-identidade",
  ficha: "base-legal-identidade",
  descricao:
    "Nas seções de identidade (identificação, justificativa, objetivos, concepção, perfil, legislação), as normas revogadas citadas; e, em todo o PPC, as diretrizes que regem o curso pela regência citadas: a DCN da EPT vigente (a Res. CNE/CP nº 1/2021, enquanto a nº 2/2026 aguarda publicação; citar a mais recente também vale) e, no integrado, a DCNEM (Res. CNE/CEB nº 2/2024). É ficha de base legal dos marcos: registra os fatos como a conferir, e a pendência fica com a ficha responsável (referencias-vigencia-atualizada).",
  verificar(ppc, base) {
    const linhas = new Set(linhasDasSecoes(ppc, SECOES_IDENTIDADE));
    const naIdentidade = ppc.citacoes.filter((c) => linhas.has(c.linha));
    const apontamentos: Apontamento[] = normasRevogadasCitadas(naIdentidade, ppc.citacoes, base).map((norma) =>
      apontamentoRevogada(ppc, base, norma, this.ficha),
    );
    const diretrizes = diretrizesDoCurso(base);
    const evidencias: Trecho[] = [];
    for (const { marco, id, aceitas } of diretrizes) {
      const citacao = citacaoDoMarco(ppc, aceitas);
      if (citacao) evidencias.push(...evidenciaDe(ppc, citacao));
      else
        apontamentos.push(
          ausenciaDoMarco(
            base,
            id,
            this.ficha,
            `O PPC não cita ${titulo(base, id)}, ${NOME_DO_MARCO[marco.id] ?? "a norma mais recente desta matéria"}.`,
          ),
        );
    }
    if (!linhas.size)
      apontamentos.push({
        estado: "a_conferir",
        mensagem: "Não reconhecemos as seções de identidade do curso; confira a fundamentação legal nelas.",
        trechos: [],
        fontes: [],
      });
    return resultado(this, apontamentos, {
      estado: "atende",
      mensagem: "A fundamentação cita as diretrizes vigentes, e as seções de identidade não citam norma revogada.",
      evidencias,
      fontes: diretrizes.map((d) => linkNorma(d.id)),
    });
  },
};

/* ------------------------------------------------------------------ referencias-vigencia-observavel */

export const marcosNasReferencias: Verificador = {
  id: "d-marcos-nas-referencias",
  ficha: "referencias-vigencia-observavel",
  descricao:
    "Na seção de referências, as diretrizes que regem o curso pela regência (a DCN da EPT vigente, a Res. CNE/CP nº 1/2021 enquanto a nº 2/2026 aguarda publicação, e a mais recente também vale; no integrado, a DCNEM, Res. CNE/CEB nº 2/2024) e, no integrado, a LDB e a Lei nº 14.945/2024. Ausente em todo o PPC é pendência para a LDB; as DCN são marcos de referencias-vigencia-atualizada (aqui, a conferir) e a Lei nº 14.945/2024, “quando pertinente”, também fica a conferir; citada só fora das referências, a conferir. As demais normas citadas com segurança no texto e ausentes das referências vão num apontamento só, a conferir. As normas revogadas ficam com referencias-vigencia-atualizada.",
  verificar(ppc, base) {
    const linhas = new Set(linhasDasSecoes(ppc, new Set(["referencias"])));
    const diretrizes = diretrizesDoCurso(base);
    // A LDB e a Lei nº 14.945/2024 são leis gerais, fora da regência: no integrado, fixas.
    const exigidas = [...diretrizes.map((d) => d.id), ...(base.forma === "integrado" ? [LDB, LEI_14945] : [])];
    const fontes = exigidas.map(linkNorma);
    if (!linhas.size)
      return resultado(
        this,
        [
          {
            estado: "a_conferir",
            mensagem: "Não encontramos a seção de referências; confira se ela existe e cita os marcos vigentes.",
            trechos: [],
            fontes,
          },
        ],
        { estado: "a_conferir", mensagem: "" },
      );
    const apontamentos: Apontamento[] = [];
    const evidencias: Trecho[] = [];
    for (const id of exigidas) {
      const diretriz = diretrizes.find((d) => d.id === id);
      const aceitas = diretriz?.aceitas ?? [id];
      const nasReferencias = citacaoDoMarco(ppc, aceitas, linhas);
      if (nasReferencias) {
        evidencias.push(...evidenciaDe(ppc, nasReferencias));
        continue;
      }
      const noTexto = citacaoDoMarco(ppc, aceitas);
      apontamentos.push(
        noTexto
          ? {
              estado: "a_conferir",
              mensagem: `${titulo(base, id)} é citada no texto, mas não aparece na seção de referências.`,
              trechos: evidenciaDe(ppc, noTexto),
              fontes: [linkNorma(id)],
            }
          : diretriz
            ? ausenciaDoMarco(base, id, this.ficha, `A seção de referências não traz ${titulo(base, id)}.`)
            : {
                estado: id === LEI_14945 ? "a_conferir" : "nao_atende",
                mensagem: `A seção de referências não traz ${titulo(base, id)}${id === LEI_14945 ? ", que alterou a LDB no ensino médio; confira se é pertinente" : ""}.`,
                trechos: [],
                fontes: [linkNorma(id)],
              },
      );
    }
    const faltantes = normasForaDasReferencias(
      ppc,
      base,
      linhas,
      new Set([...exigidas, ...diretrizes.flatMap((d) => d.aceitas)]),
    );
    if (faltantes) apontamentos.push(faltantes);
    return resultado(this, apontamentos, {
      estado: "atende",
      mensagem: "A seção de referências traz os marcos vigentes da forma de oferta.",
      evidencias,
      fontes,
    });
  },
};

/** Quantas normas a mensagem nomeia; as demais entram na contagem. */
const NORMAS_NA_MENSAGEM = 6;

/**
 * As normas da base citadas com segurança fora da seção de referências e ausentes dela (nem com
 * citação incerta), sem as externas (ABNT), as fora do registro, as revogadas e as superadas num
 * marco (referencias-vigencia-atualizada) e as que o verificador já cobre: um apontamento `a_conferir`, porque a citação
 * pode ser só de passagem.
 */
function normasForaDasReferencias(
  ppc: PpcPreparado,
  base: BaseVerificacao,
  linhas: ReadonlySet<number>,
  jaCobertas: ReadonlySet<string>,
): Apontamento | null {
  /** Normas superadas num marco (todas da linha, menos a última): citá-las é com referencias-vigencia-atualizada, não aqui. */
  const superadasEmMarco = new Set(base.marcos.flatMap((m) => m.linha.slice(0, -1)));
  const faltantes: { id: string; linha: number; trecho: string }[] = [];
  for (const [id, lista] of citacoesPorAto(ppc.citacoes)) {
    if (jaCobertas.has(id) || lista.some((c) => linhas.has(c.linha))) continue;
    const situacao = base.registro.obter(id)?.situacao;
    if (situacao === undefined || situacao === "externo" || superadasEmMarco.has(id)) continue;
    if (base.vigencia(id).status === "revogada") continue;
    const segura = lista.find(citacaoSegura);
    if (segura) faltantes.push({ id, linha: segura.linha, trecho: segura.trecho });
  }
  if (!faltantes.length) return null;
  const nomes = faltantes.slice(0, NORMAS_NA_MENSAGEM).map((f) => titulo(base, f.id));
  const resto = faltantes.length - nomes.length;
  return {
    estado: "a_conferir",
    mensagem:
      `${faltantes.length === 1 ? "Norma citada" : "Normas citadas"} no texto sem entrada na seção de referências: ` +
      `${nomes.join("; ")}${resto > 0 ? ` e mais ${resto}` : ""}. Inclua nas referências as normas que fundamentam o curso.`,
    trechos: faltantes.slice(0, 3).map((f) => trecho(ppc, f.linha, f.trecho)),
    fontes: faltantes.slice(0, NORMAS_NA_MENSAGEM).map((f) => linkNorma(f.id)),
  };
}

/* ------------------------------------------------------------------ referencias-institucionais */

/** Sobre o texto sem acento e sem negrito (`chave`): "Catálogo Nacional dos Cursos Técnicos" também vale. */
const RE_CNCT = /catalogo\s*nacional\s*d[eo]s?\s*cursos\s*tecnicos|\bcnct\b/;
const RE_INSTITUCIONAL =
  /plano de desenvolvimento institucional|\bpdi\b|projeto (politico[- ])?pedagogico institucional|\bppi\b|regimento geral|estatuto do (ifpr|instituto federal)/;

function primeiraLinha(ppc: PpcPreparado, padrao: RegExp): Trecho | null {
  for (const [indice, linha] of ppc.linhas.entries())
    if (padrao.test(chave(linha.replace(/\*/g, "")))) return trecho(ppc, indice + 1);
  return null;
}

export const marcosInstitucionais: Verificador = {
  id: "d-cnct-e-marcos-institucionais",
  ficha: "referencias-institucionais",
  descricao:
    "O CNCT e ao menos um marco institucional do IFPR (PDI, PPI, Regimento Geral ou Estatuto) mencionados no PPC. As DCN ficam com referencias-vigencia-observavel e a legislação profissional com legislacao-profissional-cnct.",
  verificar(ppc, base) {
    const fontes = base.cnct ? [linkCnct(base.cnct.slug)] : [];
    const apontamentos: Apontamento[] = [];
    const evidencias: Trecho[] = [];
    const cnct = primeiraLinha(ppc, RE_CNCT);
    if (cnct) evidencias.push(cnct);
    else
      apontamentos.push({
        estado: "nao_atende",
        mensagem: "O PPC não menciona o Catálogo Nacional de Cursos Técnicos (CNCT).",
        trechos: [],
        fontes,
      });
    const institucional = primeiraLinha(ppc, RE_INSTITUCIONAL);
    // A rubrica aceita "norma institucional equivalente": citar resoluções do CONSUP deixa a conferir.
    const consup = ppc.citacoes.find((c) => c.id?.startsWith("ifpr/consup/") && citacaoSegura(c));
    if (institucional) evidencias.push(institucional);
    else
      apontamentos.push(
        consup
          ? {
              estado: "a_conferir",
              mensagem:
                "O PPC cita normas do IFPR, mas não menciona o PDI, o PPI, o Regimento Geral nem o Estatuto. Confira se os marcos institucionais estão referenciados.",
              trechos: [trecho(ppc, consup.linha, consup.trecho)],
              fontes: [],
            }
          : {
              estado: "nao_atende",
              mensagem: "O PPC não menciona os marcos institucionais do IFPR (PDI, PPI, Regimento Geral ou Estatuto).",
              trechos: [],
              fontes: [],
            },
      );
    return resultado(this, apontamentos, {
      estado: "atende",
      mensagem: "O PPC menciona o CNCT e os marcos institucionais do IFPR.",
      evidencias,
      fontes,
    });
  },
};

/* ------------------------------------------------------------------ legislacao-profissional-cnct */

/** Conselho de fiscalização profissional (sobre o texto sem acento, em minúsculas). */
const RE_CONSELHO =
  /conselho (regional|federal)|sistema confea|\b(cft|crt|cra|crea|confea|coren|cofen|crq|cfq|crf|cff|crmv|cfmv|crbio|cro|cfo|crn|cfn|crtr|conter|cref|confef)\b/;

export const legislacaoProfissional: Verificador = {
  id: "d-legislacao-profissional",
  ficha: "legislacao-profissional-cnct",
  descricao:
    "Os atos da legislação profissional do CNCT (campo `legislacao_profissional`, resolvidos pelo registro) contra as citações do PPC: nenhum citado é pendência; citar parte basta (a ficha pede tratamento reconhecível). Sem legislação no CNCT, não se aplica; com legislação que o registro não resolve, a conferir.",
  verificar(ppc, base) {
    const { cnct } = base;
    if (!cnct)
      return resultado(
        this,
        [{ estado: "a_conferir", mensagem: "O curso não foi identificado no CNCT.", trechos: [], fontes: [] }],
        { estado: "a_conferir", mensagem: "" },
      );
    const fontes = [linkCnct(cnct.slug)];
    const legislacao = (cnct.legislacao_profissional ?? "").split("\n").filter((item) => item.trim());
    if (!legislacao.length)
      return resultado(this, [], {
        estado: "nao_se_aplica",
        mensagem: "O CNCT não indica legislação profissional para o curso.",
        fontes,
      });
    const ids = new Set(
      legislacao.flatMap((item) =>
        extrairCitacoes(item, base.registro)
          .map((c) => c.id)
          .filter((id): id is string => id !== null),
      ),
    );
    if (!ids.size)
      return resultado(
        this,
        [
          {
            estado: "a_conferir",
            mensagem: `Não conseguimos identificar na base a legislação profissional que o CNCT indica (${legislacao.join("; ")}); confira se o PPC a trata.`,
            trechos: [],
            fontes,
          },
        ],
        { estado: "a_conferir", mensagem: "" },
      );
    const citadas = ppc.citacoes.filter((c) => c.id !== null && ids.has(c.id));
    if (!citadas.length) {
      // Sem a lei, mas com o conselho profissional e as atribuições: pode ser "incorporar" a legislação
      // (a rubrica aceita), e na base 5 de 6 casos eram assim. Fica a conferir.
      const conselho = primeiraLinha(ppc, RE_CONSELHO);
      return resultado(
        this,
        [
          conselho
            ? {
                estado: "a_conferir",
                mensagem: `O PPC menciona o conselho profissional, mas não cita a legislação profissional que o CNCT indica: ${legislacao.join("; ")}. Confira se ela é tratada de modo reconhecível.`,
                trechos: [conselho],
                fontes,
              }
            : {
                estado: "nao_atende",
                mensagem: `O PPC não cita a legislação profissional que o CNCT indica para o curso: ${legislacao.join("; ")}.`,
                trechos: [],
                fontes,
              },
        ],
        { estado: "a_conferir", mensagem: "" },
      );
    }
    return resultado(this, [], {
      estado: "atende",
      mensagem: `O PPC cita ${new Set(citadas.map((c) => c.id)).size} dos ${ids.size} atos de legislação profissional do CNCT.`,
      evidencias: citadas.slice(0, 3).map((c) => trecho(ppc, c.linha, c.trecho)),
      fontes,
    });
  },
};

/* ------------------------------------------------------------------ assistencia-estudantil-res-239 */

export const politicaAssistenciaEstudantil: Verificador = {
  id: "d-politica-assistencia-estudantil",
  ficha: "assistencia-estudantil-res-239",
  descricao:
    "A Res. CONSUP/IFPR nº 239/2025 (Política de Assistência Estudantil) citada, e as Res. nº 11/2009 e nº 53/2011, revogadas por ela: só as antigas é pendência; as duas juntas ou nenhuma, a conferir; só a 239/2025, atende.",
  verificar(ppc, base) {
    const fontes = [linkNorma(PAE)];
    const atual = primeiraCitacao(ppc, PAE);
    const antigas = PAE_REVOGADAS.map((id) => ({ id, citacao: primeiraCitacao(ppc, id) })).filter((a) => a.citacao);
    const trechosAntigas = antigas.flatMap((a) => evidenciaDe(ppc, a.citacao));
    const nomesAntigas = antigas.map((a) => titulo(base, a.id)).join(" e ");
    const revogadas = antigas.length === 1 ? "revogada" : "revogadas";
    if (atual && !antigas.length)
      return resultado(this, [], {
        estado: "atende",
        mensagem: `O PPC cita ${titulo(base, PAE)}, a Política de Assistência Estudantil vigente.`,
        evidencias: evidenciaDe(ppc, atual),
        fontes,
      });
    const apontamento: Apontamento = atual
      ? {
          estado: "a_conferir",
          mensagem: `O PPC cita ${titulo(base, PAE)} e também ${nomesAntigas}, ${revogadas} por ela. Confira se a citação antiga é só histórica.`,
          trechos: [...evidenciaDe(ppc, atual), ...trechosAntigas],
          fontes,
        }
      : antigas.length && antigas.every((a) => citacaoSegura(a.citacao!))
        ? {
            estado: "nao_atende",
            mensagem: `O PPC cita ${nomesAntigas}, ${revogadas} pela ${titulo(base, PAE)}, sem citar a política vigente.`,
            trechos: trechosAntigas,
            fontes: [...antigas.map((a) => linkNorma(a.id)), ...fontes],
          }
        : {
            estado: "a_conferir",
            mensagem: antigas.length
              ? `O PPC parece citar ${nomesAntigas}, ${revogadas} pela ${titulo(base, PAE)}; confira a citação.`
              : `O PPC não cita ${titulo(base, PAE)}, a Política de Assistência Estudantil vigente; confira a seção de atendimento ao estudante.`,
            trechos: trechosAntigas,
            fontes,
          };
    return resultado(this, [apontamento], { estado: "a_conferir", mensagem: "" });
  },
};
