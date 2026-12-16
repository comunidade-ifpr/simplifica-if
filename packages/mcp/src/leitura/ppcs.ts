/**
 * Leituras das ferramentas de PPCs e cursos (T3): `citacoes_da_norma`, `impacto_da_norma`,
 * `adequacao_art71`, `buscar_secoes`, `ler_secao`, `listar_cursos`, `ficha_curso` e `fatos_ppc`,
 * sobre os serviços `Ppcs`, `Cursos`, `Impacto` e `FontesNormativas` do kb.
 *
 * Os tipos de seção válidos e a lista dos PPCs são lidos uma vez, na construção: o banco é só de
 * leitura.
 */
import { totaisPorDcn, totaisPorIndicador } from "@simplifica-if/kb/adequacao/art71";
import * as Cursos from "@simplifica-if/kb/Cursos";
import type { ResultadoCurso } from "@simplifica-if/kb/Cursos";
import * as FontesNormativas from "@simplifica-if/kb/FontesNormativas";
import * as Impacto from "@simplifica-if/kb/Impacto";
import * as Normas from "@simplifica-if/kb/Normas";
import type { PpcCitante } from "@simplifica-if/kb/ppcs/citacoes";
import * as Ppcs from "@simplifica-if/kb/Ppcs";
import * as Effect from "effect/Effect";
import { type Aviso, type Base, EntradaInvalida, type Fonte, type Pagina, type TransicaoResumo } from "../contratos.ts";
import { paginarNoTeto, responder } from "../envelope.ts";
import * as AdequacaoArt71 from "../ferramentas/adequacao-art71.ts";
import * as BuscarSecoes from "../ferramentas/buscar-secoes.ts";
import * as CitacoesDaNorma from "../ferramentas/citacoes-da-norma.ts";
import * as FatosPpcFerramenta from "../ferramentas/fatos-ppc.ts";
import type * as FichaCurso from "../ferramentas/ficha-curso.ts";
import type * as RegenciaCurso from "@simplifica-if/kb/normas/regencia-curso";
import * as ImpactoDaNorma from "../ferramentas/impacto-da-norma.ts";
import * as LerSecao from "../ferramentas/ler-secao.ts";
import * as ListarCursos from "../ferramentas/listar-cursos.ts";
import { textoFatosPpc } from "../ferramentas/comum-ppcs.ts";
import { lerLink, linkCampus, linkCnct, linkCurso, linkNorma, linkPpc } from "../links.ts";
import { RESERVA_TEXTO } from "../orcamento.ts";
import {
  AVISO_FATO_EXTRAIDO,
  avisoBaixaConfianca,
  avisoVigencia,
  chaveCurso,
  chavePpc,
  normaPedida,
  opcionalmente,
  paraFatosPpc,
  relacaoSaida,
  transicaoResumo,
} from "./comum.ts";

function ocorrenciasDoPpc(ato: string, p: PpcCitante): CitacoesDaNorma.Ocorrencia[] {
  return p.ocorrencias.map((o) => ({
    linha: o.linha,
    trecho: o.trecho,
    regra: o.regra,
    confianca: o.confianca,
    dispositivo: o.dispositivoId ? `${ato}${o.dispositivoId}` : null,
    link: o.dispositivoId ? linkNorma(ato, o.dispositivoId.slice(1)) : linkNorma(ato),
    fonte: { path: `base-conhecimento/${p.path}`, linha_inicio: o.linha, linha_fim: o.linha },
  }));
}

const idDaSecao = Effect.fn("Leitura.idDaSecao")(function* (valor: string) {
  if (valor.startsWith("ifpr://")) {
    const link = lerLink(valor);
    if (!link || link.tipo !== "ppc" || link.fragmento === null) {
      return yield* new EntradaInvalida({
        mensagem: `id: esperava um link ifpr://ppc/campus/curso/versao#secao, veio "${valor}"`,
      });
    }
    return `${link.caminho}#${link.fragmento}`;
  }
  const id = valor.replace(/^ppc:/, "");
  if (!/^[A-Za-z0-9._~-]+\/[A-Za-z0-9._~-]+(?:\/[A-Za-z0-9._~-]+)?#[A-Za-z0-9._~-]+$/.test(id)) {
    return yield* new EntradaInvalida({
      mensagem: `id: esperava "campus/curso/versao#secao" (como "curitiba/tecnico-em-enfermagem/2023#estagio_praticas-1"), veio "${valor}"`,
    });
  }
  return id;
});

/** Uma norma que rege o curso (`Cursos.regencia`) no formato de `ficha_curso`. */
function paraNormaQueRege(n: RegenciaCurso.NormaQueRege): FichaCurso.NormaQueRege {
  return {
    id: n.norma,
    titulo: n.titulo,
    esfera: n.esfera,
    situacao: n.situacao,
    status_vigencia: n.status,
    aguardando_publicacao: n.aguardando_publicacao,
    condicoes: n.alcance.tipo === "rege-se" ? n.alcance.condicoes : [],
    alcance_indeterminado: n.alcance.tipo === "indeterminado" ? n.alcance.campos_faltando : [],
    ppc: n.citacao.eixo,
    antecessoras_citadas: n.antecessoras
      .filter((a) => a.citacao !== null)
      .map((a) => ({ id: a.norma, titulo: a.titulo, status_vigencia: a.status, link: linkNorma(a.norma) })),
    transicoes: n.transicoes.map((t) => ({
      id: t.id,
      regra: t.regra,
      situacao_na_data: t.situacao,
      link: linkNorma(t.norma, t.dispositivo.slice(1)),
    })),
    regras: n.alcance.regras.map((r) => {
      const [ato = n.norma, dispositivo] = r.evidencia.em.split("#");
      return {
        condicao: r.condicao,
        evidencia: { em: r.evidencia.em, trecho: r.evidencia.trecho, link: linkNorma(ato, dispositivo) },
        nota: r.nota,
      };
    }),
    link: linkNorma(n.norma),
  };
}

/** Um curso do kb no formato de `listar_cursos` (também a lista de cursos dos recursos `ifpr://`). */
export function paraCurso(c: ResultadoCurso): ListarCursos.Curso {
  return {
    id: c.id,
    nome: c.nome,
    campus: c.campus,
    nivel: c.nivel,
    forma_oferta: c.forma_oferta,
    modalidade: c.modalidade,
    situacao: c.situacao,
    cnct: c.cnct ? { id: c.cnct.id, nome: c.cnct.denominacao ?? c.cnct.id, eixo: c.cnct.eixo_tecnologico } : null,
    ppc: c.ppc ? { id: c.ppc.id, ano: c.ppc.ano_documento } : null,
    suap: c.suap ? { id: c.suap.id, codigo: c.suap.codigo } : null,
    turnos: [...new Set(c.ofertas.map((o) => o.turno).filter((t): t is string => t !== null))],
    link: linkCurso(c.id),
  };
}

export const makePpcs = Effect.fn("Leitura.makePpcs")(function* (base: Base) {
  const normas = yield* Normas.Normas;
  const ppcs = yield* Ppcs.Ppcs;
  const cursos = yield* Cursos.Cursos;
  const impacto = yield* Impacto.Impacto;
  const fontes = yield* FontesNormativas.FontesNormativas;
  const tiposDeSecao = yield* ppcs.tiposDeSecao;
  const listados = yield* ppcs.listar;
  const ppcPorChave = new Map(listados.map((p) => [p.chave, p]));
  const vigentePorCurso = new Map(listados.filter((p) => p.vigente).map((p) => [p.chave_curso, p.chave]));
  /** `campus/curso#secao` (sem versão) → a seção no PPC vigente do curso; o resto fica como veio. */
  const comVersaoVigente = (id: string): string => {
    const [ppc = "", secao] = id.split("#");
    const vigente = ppc.split("/").length === 2 ? vigentePorCurso.get(ppc) : undefined;
    return vigente ? `${vigente}#${secao}` : id;
  };
  /** A chave da versão seguinte, se o PPC (`campus/curso/versao`) foi substituído. */
  const comSubstituicao = (chave: string): { substituido_por?: string } => {
    const seguinte = ppcPorChave.get(chave.replace(/^ppc:/, ""))?.substituido_por;
    return seguinte ? { substituido_por: seguinte } : {};
  };

  const citacoesDaNorma = Effect.fn("Leitura.citacoesDaNorma")(function* (e: typeof CitacoesDaNorma.Entrada.Type) {
    const norma = yield* normaPedida(normas, e.id);
    const ato = norma.id;
    const ppc = yield* opcionalmente(e.ppc, (valor) => chavePpc(valor));
    // PPC pela versão: entra mesmo substituído; pelo curso (`campus/curso`): o vigente.
    const opcoesCitacoes = {
      confiancaMinima: e.confianca_min,
      incluirSubstituidos: e.incluir_substituidos || ppc?.split("/").length === 3,
    };
    const citantes = (yield* ppcs.citacoesDaNorma(e.id, opcoesCitacoes)).filter(
      (p) =>
        (ppc === undefined || p.ppc === ppc || p.ppc === vigentePorCurso.get(ppc)) &&
        (e.nivel === undefined || p.nivel === e.nivel) &&
        (e.campus === undefined || p.ppc.split("/")[0] === e.campus),
    );
    const itens: (CitacoesDaNorma.ItemPpc & { regras: string[] })[] = citantes.map((p) => ({
      ppc: p.ppc,
      curso: p.curso,
      campus: p.campus,
      nivel: p.nivel,
      forma: p.tipo_oferta,
      ...comSubstituicao(p.ppc),
      link: linkPpc(p.ppc),
      ocorrencias: ppc === undefined ? p.ocorrencias.length : ocorrenciasDoPpc(ato, p),
      regras: p.ocorrencias.map((o) => o.regra),
    }));
    const consulta = {
      ferramenta: "citacoes_da_norma",
      base: base.versao,
      id: e.id,
      confianca_min: e.confianca_min,
      ppc,
      nivel: e.nivel,
      campus: e.campus,
    };
    const { itens: pagina, pagina: paginacao } = yield* paginarNoTeto(itens, {
      limite: e.limite,
      cursor: e.cursor,
      consulta,
      orcamento: CitacoesDaNorma.TETO_CITACOES - RESERVA_TEXTO,
      medir: (item) => CitacoesDaNorma.blocoPpc(item).length + 2,
    });
    const avisos: Aviso[] = [...avisoBaixaConfianca(pagina.flatMap((p) => p.regras))];
    if (itens.length === 0) {
      avisos.push({
        tipo: "nao-encontrado",
        mensagem: `nenhum PPC da base cita ${e.id}${ppc || e.nivel || e.campus ? " com esses filtros" : ""}${e.confianca_min > 0 ? ` com confiança ≥ ${e.confianca_min}` : ""}`,
        ref: e.id,
      });
    }
    return responder(
      base,
      {
        id: e.id,
        norma,
        total_ppcs: itens.length,
        total_ocorrencias: citantes.reduce((total, p) => total + p.ocorrencias.length, 0),
        ppcs: pagina.map(({ regras: _r, ...item }) => item),
      },
      { avisos, pagina: paginacao },
    );
  });

  const impactoDaNorma = Effect.fn("Leitura.impactoDaNorma")(function* (e: typeof ImpactoDaNorma.Entrada.Type) {
    const norma = yield* normaPedida(normas, e.id);
    const resultado = yield* impacto.daNorma(e.id, { incluirPpcs: false });
    const citantes = yield* ppcs.citacoesDaNorma(e.id, { incluirSubstituidos: e.incluir_substituidos });
    const transicoes = new Map((yield* normas.vigencia(norma.id)).transicoes.map((t) => [t.id, t]));
    const relacoes = fontes.relacoes.filter((r) => r.origem === norma.id || r.alvo === norma.id);
    const avisos: Aviso[] = [...avisoVigencia(norma)];
    // laço pelas normas que citam esta (dezenas): o título de cada uma
    const normasQueCitam = yield* Effect.forEach(
      resultado.normas_que_citam,
      Effect.fnUntraced(function* (n) {
        const ficha = yield* normas.ficha(n.id);
        return { id: n.id, titulo: ficha?.titulo ?? n.id, dispositivos: n.dispositivos, link: linkNorma(n.id) };
      }),
    );
    return responder(
      base,
      {
        norma,
        status: resultado.status,
        vigencia_em: resultado.vigencia_em,
        sucessoras: resultado.sucessoras,
        transicoes: resultado.transicoes.map((id) => transicaoResumo(transicoes.get(id)!)),
        relacoes: relacoes.map(relacaoSaida),
        normas_que_citam: normasQueCitam,
        ppcs: {
          total: citantes.length,
          amostra: citantes
            .slice(0, ImpactoDaNorma.AMOSTRA_PPCS)
            .map((p) => ({ ppc: p.ppc, nome: p.curso, campus: p.campus, link: linkPpc(p.ppc) })),
        },
      },
      { avisos },
    );
  });

  const adequacaoArt71 = Effect.fn("Leitura.adequacaoArt71")(function* (e: AdequacaoArt71.Entrada) {
    const relatorio = yield* cursos.adequacaoArt71;
    const curso = yield* opcionalmente(e.curso, (valor) =>
      valor.includes("/") || valor.includes(":") ? chaveCurso(valor) : Effect.succeed(valor),
    );
    const filtrado =
      e.campus !== undefined || curso !== undefined || e.nivel !== undefined || e.indicador !== undefined;
    const lista: AdequacaoArt71.Curso[] = relatorio.cursos
      .map((c) => {
        const [campus, slug] = c.curso.replace(/^curso:/, "").split("/") as [string, string];
        return { c, campus, slug };
      })
      .filter(
        ({ c, campus, slug }) =>
          (e.campus === undefined || campus === e.campus) &&
          (curso === undefined || (curso.includes("/") ? `${campus}/${slug}` === curso : slug === curso)) &&
          (e.nivel === undefined || c.nivel === e.nivel) &&
          (e.indicador === undefined || c.indicador === e.indicador),
      )
      .map(({ c, campus }) => ({
        curso: c.curso,
        nome: c.nome,
        campus,
        nivel: c.nivel,
        forma_oferta: c.forma_oferta,
        ppc_ano: c.ppc_ano,
        alcance: c.alcance,
        cadeia: c.cadeia,
        indicador: c.indicador,
        dcn_mais_recente: c.dcn_mais_recente,
        dcn_citadas: c.dcn_citadas.map((d) => ({ id: d.id, titulo: d.titulo, linhas: d.linhas, regras: d.regras })),
        link: linkCurso(c.curso),
      }));
    const totais = totaisPorIndicador(lista);
    const porDcn = totaisPorDcn(lista);
    const avisos: Aviso[] = [];
    if (!filtrado) {
      return responder(base, { criterio: relatorio.criterio, totais, por_dcn: porDcn, cursos: [] }, { avisos });
    }
    const consulta = {
      ferramenta: "adequacao_art71",
      base: base.versao,
      campus: e.campus,
      curso,
      nivel: e.nivel,
      indicador: e.indicador,
    };
    const { itens, pagina } = yield* paginarNoTeto(lista, {
      limite: e.limite,
      cursor: e.cursor,
      consulta,
      orcamento: AdequacaoArt71.TETO_ADEQUACAO - RESERVA_TEXTO - 1200,
      medir: (c) => AdequacaoArt71.linhaCurso(c).length + 1,
    });
    avisos.push(...avisoBaixaConfianca(itens.flatMap((c) => c.dcn_citadas.flatMap((d) => d.regras))));
    if (lista.length === 0) {
      avisos.push({ tipo: "nao-encontrado", mensagem: "nenhum curso alcançado pelo art. 71 com esses filtros" });
    }
    return responder(
      base,
      { criterio: relatorio.criterio, totais, por_dcn: porDcn, cursos: itens },
      { avisos, pagina },
    );
  });

  const buscarSecoes = Effect.fn("Leitura.buscarSecoes")(function* (e: typeof BuscarSecoes.Entrada.Type) {
    if (e.tipo) {
      const conhecidos = new Set(tiposDeSecao);
      const desconhecidos = e.tipo.filter((t) => !conhecidos.has(t));
      if (desconhecidos.length) {
        return yield* new EntradaInvalida({
          mensagem: `tipo de seção desconhecido: ${desconhecidos.join(", ")}. Tipos válidos: ${[...conhecidos].join(", ")}`,
        });
      }
    }
    const avisos: Aviso[] = [];
    let limite = e.limite;
    if (e.integral && limite > BuscarSecoes.MAX_INTEGRAL) {
      limite = BuscarSecoes.MAX_INTEGRAL;
      avisos.push({
        tipo: "resultado-resumido",
        mensagem: `com integral, a busca devolve no máximo ${BuscarSecoes.MAX_INTEGRAL} seções; peça sem integral para ver mais resultados`,
      });
    }
    const filtros = {
      tipo: e.tipo ? [...e.tipo] : undefined,
      nivel: e.nivel,
      campus: e.campus,
      cnct: e.cnct?.replace(/^cnct:/, ""),
      forma: e.forma,
      ppc: yield* opcionalmente(e.ppc, (valor) => chavePpc(valor)),
      incluirSubstituidos: e.incluir_substituidos,
    };
    const achados = yield* ppcs.buscarSecoes(e.consulta, filtros, { limite, integral: e.integral });
    if (achados.length === 0) {
      avisos.push({
        tipo: "nao-encontrado",
        mensagem: `nenhuma seção de PPC encontrada para "${e.consulta}"${Object.values(filtros).some((v) => v !== undefined) ? " com esses filtros" : ""}`,
      });
    }
    return responder(
      base,
      {
        resultados: achados.map((r) => ({
          id: r.id,
          ppc: r.ppc,
          ...comSubstituicao(r.ppc),
          curso: r.curso,
          campus: r.campus,
          nivel: r.nivel,
          forma: r.forma,
          cnct_id: r.cnct_id,
          tipo: r.tipo,
          titulo: r.titulo,
          trecho: r.trecho,
          ...(r.texto !== undefined ? { texto: r.texto } : {}),
          fonte: { path: r.path, linha_inicio: r.linha_inicio, linha_fim: r.linha_fim },
          link: linkPpc(r.id),
          pontuacao: r.pontuacao,
        })),
      },
      { avisos },
    );
  });

  const lerSecao = Effect.fn("Leitura.lerSecao")(function* (e: typeof LerSecao.Entrada.Type) {
    const id = comVersaoVigente(yield* idDaSecao(e.id));
    const secao = yield* ppcs.lerSecao(id);
    if (!secao) {
      return yield* new EntradaInvalida({
        mensagem: `seção não encontrada: "${id}". Use um ID devolvido por buscar_secoes ou pela ficha_curso (ppc.secoes)`,
      });
    }
    const linhas = secao.texto.split("\n");
    const orcamento = LerSecao.TETO_LER_SECAO - RESERVA_TEXTO;
    const longa = secao.texto.length > orcamento;
    let texto = secao.texto;
    let fonte: Fonte = { path: secao.path, linha_inicio: secao.linha_inicio, linha_fim: secao.linha_fim };
    let pagina: Pagina | undefined;
    if (longa || e.cursor !== undefined) {
      const recorte = yield* paginarNoTeto(linhas, {
        limite: linhas.length,
        cursor: e.cursor,
        consulta: { ferramenta: "ler_secao", base: base.versao, id },
        orcamento,
        medir: (linha) => linha.length + 1,
      });
      pagina = recorte.pagina;
      texto = recorte.itens.join("\n");
      const primeira = secao.linha_texto + recorte.inicio;
      fonte = { path: secao.path, linha_inicio: primeira, linha_fim: primeira + recorte.itens.length - 1 };
    }
    return responder(
      base,
      {
        secao: {
          id: secao.id,
          ppc: secao.ppc,
          curso: secao.curso,
          tipo: secao.tipo,
          titulo: secao.titulo,
          texto,
          fonte,
          link: linkPpc(secao.id),
        },
        anterior: secao.anterior,
        proxima: secao.proxima,
      },
      pagina ? { pagina } : {},
    );
  });

  const listarCursos = Effect.fn("Leitura.listarCursos")(function* (e: typeof ListarCursos.Entrada.Type) {
    const filtros = {
      eixo: e.eixo,
      turno: e.turno,
      campus: e.campus,
      nivel: e.nivel,
      forma: e.forma,
      situacao: e.situacao,
      cnct: e.cnct?.replace(/^cnct:/, ""),
      processo: e.processo,
    };
    const lista = (yield* cursos.listar(filtros)).map(paraCurso);
    const { itens, pagina } = yield* paginarNoTeto(lista, {
      limite: e.limite,
      cursor: e.cursor,
      consulta: { ferramenta: "listar_cursos", base: base.versao, ...filtros },
      orcamento: ListarCursos.TETO_LISTAR_CURSOS - RESERVA_TEXTO,
      medir: (c) => ListarCursos.linhaCurso(c).length + 1,
    });
    const avisos: Aviso[] = [];
    if (lista.length === 0) avisos.push({ tipo: "nao-encontrado", mensagem: "nenhum curso com esses filtros" });
    return responder(base, { cursos: itens }, { avisos, pagina });
  });

  const fichaCurso = Effect.fn("Leitura.fichaCurso")(function* (e: typeof FichaCurso.Entrada.Type) {
    const chave = yield* chaveCurso(e.curso);
    const id = `curso:${chave}`;
    const curso = (yield* cursos.listar({ campus: chave.split("/")[0] })).find((c) => c.id === id);
    if (!curso) {
      return yield* new EntradaInvalida({
        mensagem: `curso não encontrado na base: "${e.curso}". Use o ID de listar_cursos ("campus/curso")`,
      });
    }
    const ppcId = curso.ppc?.id ?? null;
    const citadas = ppcId ? ((yield* ppcs.normasCitadas(ppcId)) ?? []) : [];
    const fatos = ppcId ? ((yield* ppcs.fatos({ ppc: ppcId }))[0] ?? null) : null;
    const adequacao = (yield* adequacaoArt71({ curso: chave, limite: 50 })).dados.cursos[0];
    const citada = adequacao?.dcn_citadas.find((d) => d.id === adequacao.dcn_mais_recente);
    const dcnMaisRecente = citada ? { id: citada.id, titulo: citada.titulo } : null;
    const regencia = yield* cursos.regencia(id);
    const regentes = regencia?.normas ?? [];
    // Da norma citada que tem regra na regência, só as transições que a regência dá para este curso
    // (as das regras que o alcançam, da norma vigente e das revogadas); da que não tem, todas.
    const comRegra = new Set(fontes.regencia.map((n) => n.norma));
    const doCurso = new Set(
      regentes
        .flatMap((n) => [n.alcance, ...n.antecessoras.map((a) => a.alcance)])
        .flatMap((a) => a.regras.flatMap((r) => r.transicoes)),
    );
    const transicoes = new Map<string, TransicaoResumo>();
    for (const n of citadas) {
      for (const t of (yield* normas.vigencia(n.id)).transicoes) {
        if (comRegra.has(n.id) && !doCurso.has(t.id)) continue;
        if (!transicoes.has(t.id)) transicoes.set(t.id, transicaoResumo(t));
      }
    }
    const avisos: Aviso[] = [];
    if (fatos) avisos.push(AVISO_FATO_EXTRAIDO);
    avisos.push(...avisoBaixaConfianca(citadas.flatMap((n) => n.regras)));
    const secoes = ppcId ? yield* ppcs.indiceSecoesDoPpc(ppcId) : [];
    // laço pelas normas que o PPC cita (dezenas): o título e o status de cada uma
    const normasCitadas = yield* Effect.forEach(
      citadas,
      Effect.fnUntraced(function* (n) {
        const norma = yield* normas.ficha(n.id);
        return {
          id: n.id,
          titulo: norma?.titulo ?? n.id,
          status_vigencia: norma?.status_vigencia ?? null,
          ocorrencias: n.ocorrencias,
          link: linkNorma(n.id),
        };
      }),
    );
    return responder(
      base,
      {
        curso: {
          id: curso.id,
          nome: curso.nome,
          nivel: curso.nivel,
          forma_oferta: curso.forma_oferta,
          modalidade: curso.modalidade,
          situacao: curso.situacao,
          link: linkCurso(curso.id),
        },
        campus: { id: curso.campus.id, nome: curso.campus.nome ?? curso.campus.id, link: linkCampus(curso.campus.id) },
        cnct: curso.cnct
          ? {
              id: curso.cnct.id,
              nome: curso.cnct.denominacao ?? curso.cnct.id,
              eixo: curso.cnct.eixo_tecnologico,
              carga_horaria_minima: curso.cnct.carga_horaria_minima_h,
              link: linkCnct(curso.cnct.id),
            }
          : null,
        ppc:
          curso.ppc && ppcId
            ? {
                id: ppcId,
                ano: curso.ppc.ano_documento,
                link: linkPpc(ppcId),
                secoes: secoes.map((s) => ({
                  id: s.id,
                  tipo: s.tipo,
                  titulo: s.titulo,
                  linha_inicio: s.linha_inicio,
                  linha_fim: s.linha_fim,
                })),
              }
            : null,
        ppcs_substituidos: listados
          .filter((p) => p.chave_curso === chave && !p.vigente && p.substituido_por)
          .sort((a, b) => (a.chave < b.chave ? 1 : -1))
          .map((p) => ({
            id: `ppc:${p.chave}`,
            versao: p.versao,
            ano: p.ano_documento,
            substituido_por: p.substituido_por!,
            link: linkPpc(p.chave),
          })),
        suap: curso.suap,
        ofertas: curso.ofertas.flatMap((o) =>
          (o.processos.length ? o.processos : ["sem processo informado"]).map((processo) => ({
            processo,
            turno: o.turno,
            vagas: o.vagas,
          })),
        ),
        fatos: fatos ? paraFatosPpc(fatos) : null,
        normas_que_regem: {
          em: regencia?.data ?? (yield* fontes.diaDaVigencia),
          normas: regentes.map(paraNormaQueRege),
        },
        normas_citadas: normasCitadas,
        adequacao_art71: adequacao ? { indicador: adequacao.indicador, dcn_mais_recente: dcnMaisRecente } : null,
        transicoes_aplicaveis: [...transicoes.values()],
      },
      { avisos },
    );
  });

  const fatosPpc = Effect.fn("Leitura.fatosPpc")(function* (e: typeof FatosPpcFerramenta.Entrada.Type) {
    const filtros = {
      ppc: yield* opcionalmente(e.ppc, (valor) => chavePpc(valor)),
      nivel: e.nivel,
      campus: e.campus,
      incluirSubstituidos: e.incluir_substituidos,
    };
    const resultado = e.divergencias ? yield* ppcs.divergencias(filtros) : { ppcs: yield* ppcs.fatos(filtros) };
    const lista = resultado.ppcs.map((f) => ({ ...paraFatosPpc(f), ...comSubstituicao(f.ppc) }));
    const { itens, pagina } = yield* paginarNoTeto(lista, {
      limite: e.limite,
      cursor: e.cursor,
      consulta: { ferramenta: "fatos_ppc", base: base.versao, divergencias: e.divergencias, ...filtros },
      orcamento: FatosPpcFerramenta.TETO_FATOS - RESERVA_TEXTO - 600,
      medir: (p) => textoFatosPpc(p).length + 2,
    });
    const avisos: Aviso[] = [AVISO_FATO_EXTRAIDO];
    if (lista.length === 0) {
      avisos.push({
        tipo: "nao-encontrado",
        mensagem: filtros.ppc
          ? `PPC não encontrado na base${e.divergencias ? ", ou sem divergência PPC × SUAP" : ""}: ${filtros.ppc}`
          : `nenhum PPC${e.divergencias ? " com divergência PPC × SUAP" : ""} com esses filtros`,
      });
    }
    return responder(
      base,
      { ppcs: itens, ...("totais" in resultado ? { totais: resultado.totais } : {}) },
      { avisos, pagina },
    );
  });

  return {
    citacoesDaNorma,
    impactoDaNorma,
    adequacaoArt71,
    buscarSecoes,
    lerSecao,
    listarCursos,
    fichaCurso,
    fatosPpc,
  };
});
