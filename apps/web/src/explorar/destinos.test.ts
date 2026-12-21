import type { ResumoConversa, ResumoTarefa } from "@simplifica-if/contratos-app";
import { assert, describe, it } from "@effect/vitest";
import type { Catalogo } from "../tarefas/catalogo.ts";
import type { TrabalhoDeModulo } from "../trabalhos/itens.ts";
import { casaPorPrefixo, type FontesLocais, gruposLocais, LUGARES, pareceCitacao } from "./destinos.ts";

const dia = (n: number) => new Date(2026, 10, n, 9).toISOString();

const conversa = (id: string, titulo: string, data: string, extra: Partial<ResumoConversa> = {}): ResumoConversa => ({
  id,
  provider: "claude",
  pastaTrabalho: `/tmp/${id}`,
  titulo,
  estado: "liberada",
  turnos: 1,
  criadaEm: data,
  atualizadaEm: data,
  ...extra,
});

const trabalho = (id: string, titulo: string, data: string): TrabalhoDeModulo => ({
  id: `revisao-ppc:${id}`,
  modulo: "revisao-ppc",
  titulo,
  rota: `/revisao-ppc?id=${id}`,
  usadoEm: data,
});

const tarefa = (id: string, titulo: string, abre: ResumoTarefa["abre"]): ResumoTarefa => ({
  id,
  titulo,
  resumo: `Resumo de ${titulo}.`,
  area: "ensino",
  publico: [],
  situacao: "estavel",
  mantenedor: {
    id: "pessoa-de-teste",
    nome: "Pessoa de Teste",
    tipo: "pessoa",
    descricao: "Servidor de Teste",
    github: "pessoa-de-teste",
  },
  autoria: [],
  abre,
});

const catalogo: Catalogo = {
  fase: "pronto",
  tarefas: [
    tarefa("revisar-ppc", "Revisar um PPC", { tipo: "modulo", modulo: "revisao-ppc" }),
    tarefa("conferir", "Conferir a fundamentação normativa", {
      tipo: "conversa",
      pedido: "Confira o documento {arquivo}.",
      entradas: [],
      etapas: [],
    }),
    tarefa("suap", "Abrir o SUAP", { tipo: "link", url: "https://www.suap.ifpr.edu.br/", requerLogin: true }),
  ],
  retiradas: [],
};

const fontes: FontesLocais = {
  trabalhos: [trabalho("a", "Técnico em Enfermagem", dia(20))],
  conversas: [
    conversa("velha", "Estágio obrigatório no técnico", dia(10)),
    conversa("nova", "Carga horária da Educação Física", dia(28)),
    conversa("da-tarefa", "Confira o documento parecer.md.", dia(25), { tarefa: "conferir" }),
    conversa("arquivada", "Uma conversa guardada", dia(27), { arquivadaEm: dia(27) }),
  ],
  catalogo,
  desktop: false,
};

/** Cada grupo como o título e os títulos das opções. */
const resumo = (consulta: string, f: FontesLocais = fontes, limite?: number) =>
  gruposLocais(consulta, f, limite).map((g) => [g.titulo, g.opcoes.map((o) => o.titulo)] as const);

describe("casaPorPrefixo", () => {
  it("cada palavra começa uma palavra do texto, sem acento nem maiúscula", () => {
    assert.isTrue(casaPorPrefixo("conf", "Configurações"));
    assert.isTrue(casaPorPrefixo("CONFIG atualiz", "Configurações › Atualizações"));
    assert.isTrue(casaPorPrefixo("", "qualquer coisa"));
    assert.isFalse(casaPorPrefixo("figura", "Configurações"));
    assert.isFalse(casaPorPrefixo("conf ajuda", "Configurações"));
  });
});

describe("pareceCitacao", () => {
  it("número com barra ou palavra de citação", () => {
    for (const citacao of [
      "Res. 2/2026, art. 28",
      "LDB art 36",
      "Lei 9.394",
      "Decreto 5154",
      "Parecer nº 5",
      "art. 5º",
    ])
      assert.isTrue(pareceCitacao(citacao), citacao);
    for (const outra of ["ppc", "LDB", "estágio no técnico 2024", "Técnico em Enfermagem", "resolução"])
      assert.isFalse(pareceCitacao(outra), outra);
  });
});

describe("gruposLocais", () => {
  it("com a consulta vazia: os trabalhos mais recentes, as tarefas, os lugares principais e as ações", () => {
    assert.deepStrictEqual(resumo(""), [
      [
        "Seus trabalhos",
        ["Carga horária da Educação Física", "parecer.md", "Técnico em Enfermagem", "Estágio obrigatório no técnico"],
      ],
      ["Tarefas", ["Revisar um PPC", "Conferir a fundamentação normativa", "Abrir o SUAP"]],
      ["Ir para", ["Início", "Catálogo de tarefas", "Explorar", "Ajuda", "Configurações"]],
      ["Ações", ["Novo", "Perguntar à IA sobre esta tela", "Mostrar ou esconder o painel"]],
    ]);
  });

  it("filtra na hora, só os grupos com alguma opção, e respeita o limite (3 com consulta)", () => {
    assert.deepStrictEqual(resumo("config"), [
      ["Ir para", ["Configurações", "Configurações › Sua IA", "Configurações › Seu perfil"]],
    ]);
    assert.deepStrictEqual(resumo("config", fontes, 2), [["Ir para", ["Configurações", "Configurações › Sua IA"]]]);
    // os avisos do sistema só no desktop
    assert.deepStrictEqual(resumo("notificacoes"), []);
    assert.deepStrictEqual(resumo("notificacoes", { ...fontes, desktop: true }), [
      ["Ir para", ["Configurações › Avisos"]],
    ]);
    assert.deepStrictEqual(resumo("atalhos"), [["Ir para", ["Ajuda › Atalhos de teclado"]]]);
  });

  it("os trabalhos casam como na busca da lista: título e tarefa, sem os arquivados", () => {
    assert.deepStrictEqual(resumo("enfermagem"), [["Seus trabalhos", ["Técnico em Enfermagem"]]]);
    // pelo nome da tarefa (o subtítulo da linha), também no trabalho do módulo
    assert.deepStrictEqual(resumo("revisar"), [
      ["Seus trabalhos", ["Técnico em Enfermagem"]],
      ["Tarefas", ["Revisar um PPC"]],
    ]);
    assert.deepStrictEqual(resumo("fundamentacao"), [
      ["Seus trabalhos", ["parecer.md"]],
      ["Tarefas", ["Conferir a fundamentação normativa"]],
    ]);
    assert.deepStrictEqual(resumo("guardada"), []);
  });

  it("cada opção diz o que abre e o que é texto da pessoa", () => {
    const [trabalhos] = gruposLocais("", fontes);
    const daTarefa = trabalhos!.opcoes.find((o) => o.titulo === "parecer.md")!;
    assert.strictEqual(daTarefa.destino.tipo, "conversa");
    assert.isTrue(daTarefa.conteudo);
    assert.match(daTarefa.detalhe ?? "", /^Conferir a fundamentação normativa · /);
    const revisao = trabalhos!.opcoes.find((o) => o.titulo === "Técnico em Enfermagem")!;
    assert.deepStrictEqual(revisao.destino, { tipo: "trabalho", trabalho: fontes.trabalhos[0]! });
    assert.match(revisao.detalhe ?? "", /^Revisar um PPC · /);

    const [tarefas] = gruposLocais("suap", fontes);
    assert.deepStrictEqual(
      tarefas!.opcoes.map((o) => [o.titulo, o.detalhe, o.conteudo]),
      [["Abrir o SUAP", "Abre no navegador: suap.ifpr.edu.br (pede o seu login de lá)", false]],
    );

    const [acoes] = gruposLocais("novo", fontes);
    assert.deepStrictEqual(
      acoes!.opcoes.map((o) => [o.titulo, o.detalhe]),
      [["Novo", "Começar no Início: uma pergunta ou uma tarefa"]],
    );
  });

  it("a conversa de uma revisão aparece pelo título dela, no lugar da revisão, e abre como conversa", () => {
    const daRevisao = conversa("filha", "Prazo do estágio na revisão", dia(26), {
      origem: { rotulo: "da revisão do PPC de Enfermagem", rota: "/revisao-ppc?id=a" },
    });
    const outra = conversa("irma", "Outra pergunta", dia(24), {
      origem: { rotulo: "da revisão do PPC de Enfermagem", rota: "/revisao-ppc?id=a" },
    });
    const comFilhas: FontesLocais = { ...fontes, conversas: [...fontes.conversas, daRevisao, outra] };
    const [trabalhos] = gruposLocais("prazo estagio", comFilhas);
    assert.deepStrictEqual(
      trabalhos!.opcoes.map((o) => [o.titulo, o.destino.tipo]),
      [["Prazo do estágio na revisão", "conversa"]],
    );
    assert.match(trabalhos!.opcoes[0]!.detalhe ?? "", /^Revisar um PPC · Técnico em Enfermagem · /);
    // pelo título da revisão, a revisão, sem as conversas
    assert.deepStrictEqual(resumo("enfermagem", comFilhas), [["Seus trabalhos", ["Técnico em Enfermagem"]]]);
  });

  it("sem o catálogo nem as conversas, ficam os lugares e as ações", () => {
    const vazias: FontesLocais = { trabalhos: [], conversas: [], catalogo: { fase: "carregando" }, desktop: false };
    assert.deepStrictEqual(
      resumo("", vazias).map(([titulo]) => titulo),
      ["Ir para", "Ações"],
    );
  });

  it("as chaves são únicas", () => {
    const chaves = gruposLocais("", fontes, 100).flatMap((g) => g.opcoes.map((o) => o.chave));
    const lugares = LUGARES.map((l) => `lugar:${l.para}#${l.hash ?? ""}`);
    assert.strictEqual(new Set(chaves).size, chaves.length);
    assert.strictEqual(new Set(lugares).size, lugares.length);
  });
});
