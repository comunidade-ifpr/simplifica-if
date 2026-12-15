// @effect-diagnostics nodeBuiltinImport:off -- fixture de teste: lê a ficha real da revisão de PPC do checkout
/**
 * O que o Explorar do app precisa além das normas da fixture (`fixture.ts` + `fixture-normas.ts`): o
 * CNCT do Técnico em Enfermagem ligado ao curso, ofertas, os horários e o calendário de um campus,
 * uma reunião do Consepe com um item ligado ao curso, uma ficha da revisão de PPC, fatos do PPC com uma
 * divergência PPC × SUAP e o índice FTS das seções. É o banco do servidor de teste da interface
 * (`apps/web/test/servidor-teste.ts`) e o dos testes do RPC do Explorar.
 */
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeSqlite from "node:sqlite";
import { radicais } from "@simplifica-if/kb/busca/tokens";
import { emTransacao } from "@simplifica-if/kb/db/transacao";

export const CURSO_ENFERMAGEM = "curitiba/tecnico-em-enfermagem";
/** O PPC vigente de Enfermagem (o da `fixture.ts`). */
export const PPC_ENFERMAGEM = `${CURSO_ENFERMAGEM}/2023`;
export const REUNIAO_CONSEPE = "consepe:reuniao:2026-03-20";

const MD_ENFERMAGEM = "base-conhecimento/institucional/ifpr/ppcs/curitiba/tecnico-em-enfermagem/2023.md";

/** Acrescenta os dados do Explorar ao banco em `caminho` (criado por `criarBancoFixture` + `inserirNormas`). */
export function inserirExplorar(caminho: string): void {
  const db = new NodeSqlite.DatabaseSync(caminho);
  const inserir = (tabela: string, linha: Record<string, string | number | null>) => {
    const colunas = Object.keys(linha);
    db.prepare(`INSERT INTO ${tabela} (${colunas.join(", ")}) VALUES (${colunas.map(() => "?").join(", ")})`).run(
      ...Object.values(linha),
    );
  };
  emTransacao(db, () => {
    db.exec(
      `UPDATE campi SET site = 'https://curitiba.ifpr.edu.br/',
         calendario_academico = 'https://ifpr.edu.br/curitiba/calendario/',
         horarios_url = 'https://ifpr.edu.br/curitiba/horarios/', horarios_coletado_em = '2026-05-14T11:48:00.000-03:00'
       WHERE campus_id = 'curitiba'`,
    );

    // o JSON de cada curso no formato do catálogo: a revisão prévia do servidor de teste o lê inteiro
    const cursoCnct = (slug: string, denominacao: string, eixo: string, campos: Record<string, string>) =>
      inserir("cnct", {
        id: `cnct:${slug}`,
        slug,
        denominacao,
        eixo_tecnologico: eixo,
        carga_horaria_minima_h: 1200,
        path: `base-conhecimento/catalogos/cnct/cursos/${slug}.json`,
        dados_json: JSON.stringify({
          id: slug,
          denominacao,
          denominacao_normalizada: denominacao.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, ""),
          eixo_tecnologico: eixo,
          carga_horaria_minima_horas: "1200",
          ...campos,
        }),
      });
    cursoCnct("tecnico-em-enfermagem", "Técnico em Enfermagem", "Ambiente e Saúde", {
      perfil_profissional: "Atua na promoção, prevenção, recuperação e reabilitação da saúde.",
      campo_atuacao: "Hospitais, clínicas e unidades básicas de saúde.",
    });
    cursoCnct("tecnico-em-informatica", "Técnico em Informática", "Informação e Comunicação", {});
    db.exec(
      `UPDATE cursos SET forma_oferta = 'subsequente', modalidade = 'presencial', situacao = 'ativo',
         cnct_id = 'cnct:tecnico-em-enfermagem', ppc_id = 'ppc:${PPC_ENFERMAGEM}', ppc_ano_documento = 2023,
         ppc_markdown_path = 'institucional/ifpr/ppcs/${PPC_ENFERMAGEM}.md',
         pagina_oficial = 'https://ifpr.edu.br/curitiba/cursos/enfermagem/',
         suap_id = 151, suap_codigo = 'CTB008', suap_vagas = 30,
         suap_matrizes_situacao = 'Única ativa', suap_coletado_em = '2026-11-05'
       WHERE id = 'curso:${CURSO_ENFERMAGEM}'`,
    );
    inserir("suap_matrizes", {
      curso_id: `curso:${CURSO_ENFERMAGEM}`,
      ordem: 0,
      matriz_id: 538,
      descricao: "TÉCNICO EM ENFERMAGEM SUBSEQUENTE - 2019 CURITIBA",
      ano: 2019,
      ch_exibida_h: 1400,
      estagio_exigido: 0,
      ch_estagio_h: null,
      url: "https://suap.ifpr.edu.br/edu/matriz/538/",
      trecho: "538 — TÉCNICO EM ENFERMAGEM SUBSEQUENTE - 2019 CURITIBA — CH exibida: 1400 h",
      path: "base-conhecimento/institucional/ifpr/cursos/curitiba/tecnico-em-enfermagem.json",
      linha: 18,
    });
    db.exec(
      `UPDATE cursos SET forma_oferta = 'licenciatura', situacao = 'ativo'
       WHERE id = 'curso:foz-do-iguacu/licenciatura-em-fisica'`,
    );
    db.exec(`UPDATE ppcs SET curso_id = 'curso:${CURSO_ENFERMAGEM}', ano_documento = 2023`);

    for (const [id, curso, turno, vagas, processo] of [
      ["o1", CURSO_ENFERMAGEM, "matutino", 30, "processo-seletivo-2026"],
      ["o2", CURSO_ENFERMAGEM, "noturno", 30, "processo-seletivo-2025"],
    ] as const) {
      inserir("ofertas", {
        id: `${processo}/${id}`,
        oferta_id: id,
        curso_nome: "Técnico em Enfermagem",
        tipo_oferta: "subsequente",
        vagas,
        turno,
        campus_id: "curitiba",
        url_fonte: "https://exemplo.ifpr.edu.br/edital.pdf",
        editais_json: "[]",
        path: `base-conhecimento/institucional/ifpr/ofertas/${processo}/${id}.json`,
        linha_turno: 7,
      });
      inserir("ofertas_cursos", { oferta_id: `${processo}/${id}`, curso_id: `curso:${curso}` });
      inserir("ofertas_processos", { oferta_id: `${processo}/${id}`, processo_id: processo });
    }
    for (const [id, nome, ano] of [
      ["processo-seletivo-2025", "Processo Seletivo 2025", 2025],
      ["processo-seletivo-2026", "Processo Seletivo 2026", 2026],
    ] as const) {
      inserir("processos", {
        id,
        nome,
        ano_ingresso: ano,
        path: `base-conhecimento/institucional/ifpr/processos-seletivos/${id}.json`,
      });
    }

    // a ficha real do repositório, como a compilação a grava: a revisão prévia do servidor de teste lê a
    // tabela `fichas` inteira, e uma ficha incompleta a quebraria
    const arquivoFicha = "base-conhecimento/revisao-ppc/fichas/progressao-formativa.json";
    const ficha = JSON.parse(
      NodeFS.readFileSync(NodePath.resolve(import.meta.dirname, "../../..", arquivoFicha), "utf8"),
    ) as Record<string, unknown>;
    const tipoEscopo =
      typeof ficha.escopo === "object" && ficha.escopo !== null && "tipo" in ficha.escopo
        ? String((ficha.escopo as { tipo: unknown }).tipo)
        : null;
    inserir("revisao_ppc_fichas", {
      id: String(ficha.id),
      titulo: String(ficha.titulo),
      dominio: typeof ficha.dominio === "string" ? ficha.dominio : null,
      criticidade: typeof ficha.criticidade === "string" ? ficha.criticidade : null,
      tipo_escopo: tipoEscopo,
      pergunta: typeof ficha.pergunta === "string" ? ficha.pergunta : null,
      rubrica: typeof ficha.rubrica === "string" ? ficha.rubrica : null,
      path: arquivoFicha,
      dados_json: JSON.stringify(ficha),
      arquivo_json: JSON.stringify(ficha),
    });

    /* ---------- fatos do PPC e o cruzamento com o SUAP */
    inserir("ppc_fatos", {
      ppc_id: `ppc:${PPC_ENFERMAGEM}`,
      fato: "carga_horaria_total_h",
      valor: "1600",
      valor_num: 1600,
      unidade: "hora-relogio",
      status_curadoria: "extraido",
      regra: "rotulo-corpo",
      trecho_fonte: "Carga horária total em hora relógio: 1.600 horas",
      path: MD_ENFERMAGEM,
      linha: 122,
      alternativas_json: "[]",
    });
    // o ano do documento vem do front matter, com a evidência conferida por regra
    inserir("ppc_fatos", {
      ppc_id: `ppc:${PPC_ENFERMAGEM}`,
      fato: "ano_documento",
      valor: "2023",
      valor_num: 2023,
      unidade: null,
      status_curadoria: "evidencia-conferida",
      regra: "evidencia-no-texto",
      trecho_fonte: "Curitiba, 2023",
      path: MD_ENFERMAGEM,
      linha: 30,
      alternativas_json: "[]",
    });
    inserir("ppc_suap", {
      ppc_id: `ppc:${PPC_ENFERMAGEM}`,
      aspecto: "ano",
      resultado: "ppc-mais-recente-que-matrizes",
      valor_ppc: "2023",
      valor_suap: "2019",
      explicacao: "o PPC é de 2023; a matriz mais recente do SUAP é de 2019",
    });
    inserir("ppc_suap", {
      ppc_id: `ppc:${PPC_ENFERMAGEM}`,
      aspecto: "carga_horaria",
      resultado: "diverge",
      valor_ppc: "1600",
      valor_suap: "1400",
      explicacao: "o PPC declara 1600 h; a matriz 538 do SUAP mostra 1400 h",
    });

    /* ---------- Consepe */
    inserir("conselhos", {
      id: "consepe",
      sigla: "Consepe",
      nome: "Conselho de Ensino, Pesquisa e Extensão",
      situacao: "ativo",
      pagina_oficial: "https://ifpr.edu.br/consepe/",
      path: "base-conhecimento/institucional/ifpr/conselhos/consepe/conselho.json",
    });
    const reuniaoPath = "base-conhecimento/institucional/ifpr/conselhos/consepe/reunioes/2026-03-20.json";
    inserir("conselhos_reunioes", {
      id: REUNIAO_CONSEPE,
      conselho_id: "consepe",
      data: "2026-03-20",
      titulo: "Reunião Ordinária CONSEPE - 20/03/2026",
      tipo: "ordinária",
      situacao: "realizada",
      fonte: "https://ifpr.edu.br/consepe/pautas-2026/",
      path: reuniaoPath,
    });
    inserir("conselhos_documentos", {
      reuniao_id: REUNIAO_CONSEPE,
      ordem: 0,
      documento_id: "consepe:parecer:2026:07",
      tipo: "parecer",
      titulo: "Parecer Consepe 07/2026",
      numero: "07/2026",
      ano: 2026,
      data: "2026-03-20",
      resumo: "Favorável ao ajuste curricular do Curso Técnico em Enfermagem, do Campus Curitiba.",
      url: "https://ifpr.edu.br/consepe/parecer-07-2026.pdf",
      path: reuniaoPath,
      linha: 12,
    });
    inserir("conselhos_itens", {
      reuniao_id: REUNIAO_CONSEPE,
      ordem: 7, // a ordem oficial da pauta, não a posição no arquivo
      item_id: "consepe:item:2026:parecer:07",
      titulo:
        "Parecer Consepe 07/2026 - Favorável ao ajuste curricular do Curso Técnico em Enfermagem, do Campus Curitiba.",
      resumo: "Favorável ao ajuste curricular do Curso Técnico em Enfermagem, do Campus Curitiba.",
      tipo_demanda: "Ajuste curricular",
      resultado: "Favorável",
      documento_id: "consepe:parecer:2026:07",
      processo_sei: "23411.000001/2026-01",
      campus_texto: "Curitiba",
      campus_id: "curitiba",
      curso_texto: "Técnico em Enfermagem",
      curso_id: CURSO_ENFERMAGEM,
      palavras_chave_json: JSON.stringify(["Ajuste curricular", "Curitiba"]),
      path: reuniaoPath,
      linha: 30,
    });

    // O índice FTS das seções, como na compilação, com um texto que a busca acha.
    db.exec(
      `UPDATE secoes SET texto = 'O acompanhamento de egressos do curso é feito pela coordenação.' WHERE id LIKE '%#avaliacao-1'`,
    );
    const secoes = db.prepare("SELECT rowid, titulo, texto FROM secoes ORDER BY rowid").all() as {
      rowid: number;
      titulo: string;
      texto: string;
    }[];
    for (const s of secoes) {
      db.prepare(
        "INSERT INTO secoes_fts (rowid, titulo, texto, titulo_radicais, radicais, expansao) VALUES (?, ?, ?, ?, ?, ?)",
      ).run(s.rowid, s.titulo, s.texto, radicais(s.titulo).join(" "), radicais(s.texto).join(" "), "");
    }
  });
  db.close();
}

export const ODP_2024 = "ifpr/consup/res/2024/190";
export const ODP_2011 = "ifpr/consup/res/2011/54";
export const EXTENSAO = "ifpr/reitoria/in/2021/1";
export const ESTAGIO = "br/lei/2008/11788";

/**
 * A regência no banco do Explorar (`servidor-teste.ts --regencia`): as normas que regem o Técnico em
 * Enfermagem (as diretrizes da fixture, a 190/2024 do IFPR, que revogou a 54/2011, e a instrução de
 * extensão, com condição), as regras conferidas e as citações do PPC: a 1/2021 e a 54/2011, anteriores
 * das que regem, e a lei de estágio, que não está na regência. Os textos são inventados.
 */
export function inserirRegencia(caminho: string): void {
  const db = new NodeSqlite.DatabaseSync(caminho);
  const inserir = (tabela: string, linha: Record<string, string | number | null>) => {
    const colunas = Object.keys(linha);
    db.prepare(`INSERT INTO ${tabela} (${colunas.join(", ")}) VALUES (${colunas.map(() => "?").join(", ")})`).run(
      ...Object.values(linha),
    );
  };
  emTransacao(db, () => {
    for (const [id, titulo, data, status] of [
      [ODP_2011, "Resolução CONSUP/IFPR nº 54/2011", "2011-12-21", "revogada"],
      [ODP_2024, "Resolução CONSUP/IFPR nº 190/2024", "2024-04-30", "vigente"],
      [EXTENSAO, "Instrução Normativa Reitoria/IFPR nº 1/2021", "2021-05-10", "vigente"],
      [ESTAGIO, "Lei nº 11.788/2008", "2008-09-25", "vigente"],
    ] as const) {
      inserir("normas", {
        id,
        situacao: "base",
        titulo,
        assinada_em: data,
        publicada_em: data,
        status_vigencia: status,
        ementa: `Ementa de ${titulo}.`,
        path: `base-conhecimento/normas/${id.replaceAll("/", "_")}.md`,
        aliases_json: JSON.stringify([titulo]),
        keywords_json: "[]",
        front_matter_json: JSON.stringify({ id, assinada_em: data, publicada_em: data, vigente_de: data }),
      });
    }
    inserir("relacoes", {
      ordem: 10,
      tipo: "revoga",
      origem: ODP_2024,
      operador: "#art74",
      alvo: ODP_2011,
      efeito_de: "vigencia-da-origem",
      efeito_em: "2024-04-30",
      evidencia_em: `${ODP_2024}#art74`,
      evidencia_trecho: "Ficam revogadas a Resolução IFPR nº 54, de 21 de dezembro de 2011",
      confirmado_em: "2026-11-13",
      proposta: "manual",
      path: "base-conhecimento/relacoes.yaml",
    });
    const medio = JSON.stringify({ nivel: ["médio"] });
    for (const [ordem, norma, condicao, transicoes, em, trecho, nota] of [
      [0, "br/cne-cp/res/2026/2", null, '["dcnept-2026-art71"]', "#art7-ii-al-a", "cursos técnicos", null],
      [1, "br/cne-cp/res/2021/1", null, null, "#art4-ii", "Educação Profissional Técnica de Nível Médio", null],
      [2, "br/cne-ceb/res/2012/6", null, null, "", "cursos técnicos de nível médio", null],
      [
        3,
        ODP_2024,
        null,
        null,
        "#art4",
        "Os cursos técnicos de nível médio serão desenvolvidos nas formas de oferta integrada, concomitante ou subsequente",
        "Alcança também os técnicos a distância, por decisão do mantenedor.",
      ],
      [
        4,
        ODP_2011,
        null,
        null,
        "",
        "organização didático-pedagógica da educação profissional técnica de nível médio",
        null,
      ],
      [
        5,
        EXTENSAO,
        "o PPC incluir atividades de extensão no currículo obrigatório",
        null,
        "#art7-parunico",
        "Fica facultativo a inclusão de atividades de Extensão no currículo obrigatório dos Cursos Técnicos",
        null,
      ],
    ] as const) {
      inserir("regencia", {
        norma_id: norma,
        indice: 0,
        ordem,
        alcance_json: medio,
        condicao,
        transicoes_json: transicoes,
        // a norma revogada sem texto na base tem a evidência em outra norma
        evidencia_em:
          em === "" ? (norma === ODP_2011 ? "ifpr/consup/res/2022/64" : "br/cne-cp/res/2021/1#art62") : `${norma}${em}`,
        evidencia_trecho: trecho,
        confirmado_em: "2026-12-15",
        nota,
        path: "base-conhecimento/regencia.yaml",
        linha: 30 + ordem * 5,
      });
    }
    let ordem = 0;
    for (const [linha, trecho, norma] of [
      [40, "Resolução CNE/CP nº 1/2021", "br/cne-cp/res/2021/1"],
      [52, "Resolução IFPR nº 54/2011", ODP_2011],
      [80, "Lei nº 11.788/2008", ESTAGIO],
      [95, "Lei nº 11.788, de 25 de setembro de 2008", ESTAGIO],
    ] as const) {
      inserir("citacoes", {
        ppc_id: `ppc:${PPC_ENFERMAGEM}`,
        ordem: (ordem += 1),
        linha,
        trecho,
        norma_id: norma,
        dispositivos_json: "[]",
        regra: "estrutural",
        confianca: 0.98,
        situacao: "base",
        papel: "fundamentacao",
        path: MD_ENFERMAGEM,
      });
    }
  });
  db.close();
}
