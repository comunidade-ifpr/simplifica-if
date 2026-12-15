/**
 * A regência na fixture dos PPCs (`fixture-ppcs.ts`): as normas que regem cada tipo de curso, com as
 * antecessoras e as relações entre elas, as regras (como as da tabela `regencia`, só as conferidas) e
 * mais cursos: um técnico que cita só a Res. CONSUP/IFPR nº 54/2011 (o Técnico em Informática da
 * fixture), um de tecnologia que cita só a Res. CNE/CP nº 3/2002, um FIC e um mestrado sem PPC. Os
 * textos são inventados; os formatos e as regras imitam os de `base-conhecimento/regencia.yaml`.
 */
import * as NodeSqlite from "node:sqlite";
import { emTransacao } from "@simplifica-if/kb/db/transacao";
import { CURSO_INFORMATICA, criarBancoFixturePpcs, PPC_INFORMATICA } from "./fixture-ppcs.ts";

export const DCN_2021 = "br/cne-cp/res/2021/1";
export const DCN_2026 = "br/cne-cp/res/2026/2";
export const DCN_TECNOLOGIA_2002 = "br/cne-cp/res/2002/3";
export const ODP_2024 = "ifpr/consup/res/2024/190";
export const ODP_2011 = "ifpr/consup/res/2011/54";

export const CURSO_TECNOLOGIA = "curitiba/tecnologia-em-gestao-publica";
export const PPC_TECNOLOGIA = `${CURSO_TECNOLOGIA}/2015`;
export const CURSO_FIC = "curitiba/programacao-web";
export const PPC_FIC = `${CURSO_FIC}/2025`;
export const CURSO_MESTRADO = "curitiba/mestrado-em-educacao";
export { CURSO_INFORMATICA };

/** A nota da regra do FIC na 190/2024: decisão do mantenedor, não texto da norma. */
export const NOTA_FIC = "O texto da 190 só fala dos cursos técnicos; que ela vale para o FIC é decisão do mantenedor.";

const md = (ppc: string) => `base-conhecimento/institucional/ifpr/ppcs/${ppc}.md`;

/** O banco de `criarBancoFixturePpcs` com a regência. */
export function criarBancoFixtureRegencia(): string {
  const caminho = criarBancoFixturePpcs();
  const db = new NodeSqlite.DatabaseSync(caminho);
  emTransacao(db, () => povoar(db));
  db.close();
  return caminho;
}

function povoar(db: NodeSqlite.DatabaseSync): void {
  const inserir = (tabela: string, linha: Record<string, string | number | null>) => {
    const colunas = Object.keys(linha);
    db.prepare(`INSERT INTO ${tabela} (${colunas.join(", ")}) VALUES (${colunas.map(() => "?").join(", ")})`).run(
      ...Object.values(linha),
    );
  };

  /* ---------- normas e relações */
  for (const [id, titulo, data] of [
    [ODP_2011, "Resolução CONSUP/IFPR nº 54/2011", "2011-12-21"],
    [ODP_2024, "Resolução CONSUP/IFPR nº 190/2024", "2024-04-30"],
    [DCN_TECNOLOGIA_2002, "Resolução CNE/CP nº 3/2002", "2002-12-18"],
  ] as const) {
    inserir("normas", {
      id,
      situacao: "base",
      titulo,
      assinada_em: data,
      status_vigencia: id === ODP_2024 ? "vigente" : "revogada",
      ementa: `Ementa de ${titulo}.`,
      path: `base-conhecimento/normas/${id.replaceAll("/", "_")}.md`,
      aliases_json: JSON.stringify([titulo]),
      keywords_json: "[]",
      front_matter_json: JSON.stringify({ id, assinada_em: data, publicada_em: data, vigente_de: data }),
    });
  }
  for (const [ordem, origem, operador, alvo, trecho] of [
    [10, ODP_2024, "#art74", ODP_2011, "Ficam revogadas a Resolução IFPR nº 54, de 21 de dezembro de 2011"],
    [11, DCN_2021, "#art64", DCN_TECNOLOGIA_2002, "a Resolução CNE/CP nº 3, de 18 de dezembro de 2002"],
  ] as const) {
    inserir("relacoes", {
      ordem,
      tipo: "revoga",
      origem,
      operador,
      alvo,
      efeito_de: "vigencia-da-origem",
      evidencia_em: `${origem}${operador}`,
      evidencia_trecho: trecho,
      confirmado_em: "2026-11-13",
      proposta: "manual",
      path: "base-conhecimento/relacoes.yaml",
    });
  }
  // a transição da 1/2021 que é só da tecnologia: não alcança os cursos técnicos que citam a 1/2021
  inserir("transicoes", {
    id: "dcnept-2021-art63",
    norma_id: DCN_2021,
    dispositivo: "#art63",
    tipo: "faculdade-de-adequacao",
    aplica_a: "Processos de autorização de cursos de graduação tecnológica em tramitação.",
    regra: "Podem ser adequados à Res. CNE/CP nº 1/2021 por solicitação da instituição.",
    inicio: "vigencia",
    fim: "sem-prazo",
    evidencia: "poderão ser adequados",
    path: "base-conhecimento/transicoes.yaml",
  });

  /* ---------- regras (as conferidas; o rascunho não chega ao banco) */
  const medio = { nivel: ["médio"] };
  const tecnologia = { nivel: ["superior"], forma_oferta: ["graduação tecnológica"] };
  const mestrado = { nivel: ["pós-graduação"], forma_oferta: ["mestrado"] };
  const fic = { nivel: ["formação inicial e continuada"] };
  const regras: ReadonlyArray<
    readonly [
      norma: string,
      alcance: Record<string, ReadonlyArray<string>>,
      opcoes: { condicao?: string; transicoes?: ReadonlyArray<string>; nota?: string; em: string },
    ]
  > = [
    [DCN_2026, medio, { transicoes: ["dcnept-2026-art71"], em: `${DCN_2026}#art7-ii-al-a` }],
    [DCN_2026, tecnologia, { transicoes: ["dcnept-2026-art71"], em: `${DCN_2026}#art7-iii-al-a` }],
    [DCN_2026, mestrado, { condicao: "o programa for de mestrado profissional", em: `${DCN_2026}#art7-iii-al-d` }],
    [DCN_2021, medio, { em: `${DCN_2021}#art4-ii` }],
    [DCN_2021, tecnologia, { transicoes: ["dcnept-2021-art63"], em: `${DCN_2021}#art4-iii` }],
    [DCN_2021, mestrado, { condicao: "o programa for de mestrado profissional", em: `${DCN_2021}#art4-iii` }],
    [DCN_TECNOLOGIA_2002, tecnologia, { em: `${DCN_2021}#art62` }],
    [ODP_2024, medio, { em: `${ODP_2024}#art4` }],
    [ODP_2024, fic, { nota: NOTA_FIC, em: `${ODP_2024}#art74` }],
    [ODP_2011, { nivel: ["médio", "formação inicial e continuada"] }, { em: "ifpr/consup/res/2022/64" }],
  ];
  const indices = new Map<string, number>();
  const ordens = new Map<string, number>();
  regras.forEach(([norma, alcance, o], linha) => {
    const indice = indices.get(norma) ?? 0;
    indices.set(norma, indice + 1);
    if (!ordens.has(norma)) ordens.set(norma, ordens.size);
    inserir("regencia", {
      norma_id: norma,
      indice,
      ordem: ordens.get(norma)!,
      alcance_json: JSON.stringify(alcance),
      condicao: o.condicao ?? null,
      transicoes_json: o.transicoes ? JSON.stringify(o.transicoes) : null,
      evidencia_em: o.em,
      evidencia_trecho: "trecho da evidência",
      confirmado_em: "2026-12-15",
      nota: o.nota ?? null,
      path: "base-conhecimento/regencia.yaml",
      linha: 30 + linha * 4,
    });
  });

  /* ---------- cursos, PPCs e citações */
  for (const [curso, nome, nivel, forma, ppc] of [
    [CURSO_TECNOLOGIA, "Tecnologia em Gestão Pública", "superior", "graduação tecnológica", PPC_TECNOLOGIA],
    [CURSO_FIC, "Programação Web", "formação inicial e continuada", "FIC", PPC_FIC],
    [CURSO_MESTRADO, "Mestrado em Educação", "pós-graduação", "mestrado", null],
  ] as const) {
    inserir("cursos", {
      id: `curso:${curso}`,
      campus_id: "curitiba",
      curso_slug: curso.split("/")[1]!,
      nome,
      nivel,
      forma_oferta: forma,
      modalidade: nivel === "formação inicial e continuada" ? null : "presencial",
      eja: 0,
      situacao: "ativo",
      ppc_id: ppc ? `ppc:${ppc}` : null,
      ppc_markdown_path: ppc ? `institucional/ifpr/ppcs/${ppc}.md` : null,
      ppc_ano_documento: ppc ? Number(ppc.split("/")[2]) : null,
      path: `base-conhecimento/institucional/ifpr/cursos/${curso}.json`,
    });
    if (ppc === null) continue;
    inserir("ppcs", {
      id: `ppc:${ppc}`,
      chave: ppc,
      chave_curso: curso,
      versao: ppc.split("/")[2]!,
      vigente: 1,
      campus_id: "curitiba",
      campus_nome: "Curitiba",
      curso_slug: curso.split("/")[1]!,
      curso_nome: nome,
      curso_id: `curso:${curso}`,
      nivel,
      tipo_oferta: forma,
      path: md(ppc),
      linhas: 300,
      caracteres: 12000,
      proveniencia_json: "{}",
    });
  }
  let ordem = 1000;
  for (const [ppc, linha, trecho, norma] of [
    [PPC_INFORMATICA, 45, "Resolução IFPR nº 54/2011", ODP_2011],
    [PPC_TECNOLOGIA, 114, "Resolução CNE/CP nº 3/2002", DCN_TECNOLOGIA_2002],
    [PPC_FIC, 225, "Resolução CONSUP/IFPR nº 190/2024", ODP_2024],
  ] as const) {
    inserir("citacoes", {
      ppc_id: `ppc:${ppc}`,
      ordem: (ordem += 1),
      linha,
      trecho,
      norma_id: norma,
      dispositivos_json: "[]",
      regra: "estrutural",
      confianca: 0.98,
      situacao: "base",
      papel: "fundamentacao",
      path: md(ppc),
    });
  }
}
