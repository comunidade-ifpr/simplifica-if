/**
 * O "Catálogo de tarefas": o perfil ordena os cartões e diz quais servem (M1.8, `publico` do manifesto × os
 * públicos do perfil), o link fica na ordem do catálogo, a tarefa que saiu do catálogo ainda nomeia a
 * conversa dela, e o exemplo das boas-vindas sai do catálogo.
 */
import { assert, describe, it } from "@effect/vitest";
import {
  type AberturaTarefa,
  linhaDoPerfil,
  type Perfil,
  type Publico,
  publicosDoPerfil,
  type ResumoTarefa,
} from "@simplifica-if/contratos-app";
import { dominioDoLink, ROTAS_MODULO } from "./abrir.ts";
import { atalhosDoInicio, servePerfil, tarefasDoPerfil, tituloDaTarefa } from "./catalogo.ts";
import { exemplosDoPerfil, SKILL_EXEMPLO } from "./exemplo.ts";

const CONVERSA: AberturaTarefa = { tipo: "conversa", pedido: "Faça.", entradas: [], etapas: [] };
const MODULO: AberturaTarefa = { tipo: "modulo", modulo: "revisao-ppc" };
const link = (url: string): AberturaTarefa => ({ tipo: "link", url, requerLogin: true });

const tarefa = (id: string, publico: ReadonlyArray<Publico>, abertura: AberturaTarefa = CONVERSA): ResumoTarefa => ({
  id,
  titulo: id,
  resumo: "Resumo.",
  area: "ensino",
  publico: [...publico],
  situacao: "estavel",
  mantenedor: {
    id: "pessoa-de-teste",
    nome: "Pessoa de Teste",
    tipo: "pessoa",
    descricao: "Servidor de Teste",
    github: "pessoa-de-teste",
  },
  autoria: [],
  abre: abertura,
});

/** Na ordem do servidor (a do `id`). */
const TAREFAS = [
  tarefa("calendario", ["docente"]),
  tarefa("conferir", ["proens", "dens", "coordenacao-curso", "pedagogia"], { ...CONVERSA, skill: SKILL_EXEMPLO }),
  tarefa("geral", []),
  tarefa("revisar-ppc", [], MODULO),
];

const perfil = (campos: Perfil = {}): Perfil => campos;
const docente = perfil({ categoria: "docente", cargo: "professor-ebtt" });
const pedagogo = perfil({ categoria: "tecnico-administrativo", cargo: "pedagogo" });
const outro = perfil({ categoria: "tecnico-administrativo", cargo: "contador" });
const proens = perfil({ campus: { id: "proens", nome: "Pró-Reitoria de Ensino (PROENS)" } });
const ids = (tarefas: ReadonlyArray<ResumoTarefa>) => tarefas.map((item) => item.id);

describe("atalhos do Início", () => {
  const comLink = [tarefa("site", [], link("https://site.example.org")), ...TAREFAS];

  it("sem perfil: as que rodam no app primeiro, até três", () => {
    assert.deepStrictEqual(ids(atalhosDoInicio(comLink, undefined)), ["calendario", "conferir", "geral"]);
    assert.deepStrictEqual(ids(atalhosDoInicio(comLink, undefined, 5)), [
      "calendario",
      "conferir",
      "geral",
      "revisar-ppc",
      "site",
    ]);
  });

  it("com perfil: só as que servem a ele, e o link no fim", () => {
    assert.deepStrictEqual(ids(atalhosDoInicio(comLink, pedagogo, 4)), ["conferir", "geral", "revisar-ppc", "site"]);
    assert.deepStrictEqual(ids(atalhosDoInicio(comLink, docente)), ["calendario", "geral", "revisar-ppc"]);
  });
});

describe("cartões pelo perfil", () => {
  /** As que servem ao perfil (as marcadas "Para a sua função" são, delas, as que têm público). */
  const servem = (perfilDaPessoa: Perfil | undefined) =>
    ids(TAREFAS.filter((item) => servePerfil(item, perfilDaPessoa) === true));

  it("sem perfil ou com um cargo sem público: tudo, na ordem do catálogo, sem nenhuma marcada", () => {
    const todas = ["calendario", "conferir", "geral", "revisar-ppc"];
    assert.deepStrictEqual(ids(tarefasDoPerfil(TAREFAS, undefined)), todas);
    assert.deepStrictEqual(ids(tarefasDoPerfil(TAREFAS, outro)), todas);
    assert.isUndefined(servePerfil(TAREFAS[0]!, undefined));
    assert.isUndefined(servePerfil(TAREFAS[0]!, outro));
  });

  it("docente: as que servem (e as sem público) primeiro, o resto depois", () => {
    assert.deepStrictEqual(servem(docente), ["calendario", "geral", "revisar-ppc"]);
    assert.deepStrictEqual(ids(tarefasDoPerfil(TAREFAS, docente)), ["calendario", "geral", "revisar-ppc", "conferir"]);
  });

  it("quem é da PROENS: os públicos proens e dens servem", () => {
    assert.deepStrictEqual(servem(proens), ["conferir", "geral", "revisar-ppc"]);
    assert.deepStrictEqual(ids(tarefasDoPerfil(TAREFAS, proens)), ["conferir", "geral", "revisar-ppc", "calendario"]);
  });

  it("a tarefa sem público serve a todo perfil, e quem não tem público vê tudo", () => {
    assert.deepStrictEqual(ids(tarefasDoPerfil(TAREFAS, pedagogo)), ["conferir", "geral", "revisar-ppc", "calendario"]);
    assert.isUndefined(servePerfil(tarefa("x", ["dens"]), outro));
    assert.isFalse(servePerfil(tarefa("x", ["dens"]), docente));
  });
});

describe("tarefas de link e de módulo", () => {
  const comLinks = [
    tarefa("a-sistema", [], link("https://suap.example.org/")),
    tarefa("b-sistema", ["docente"], link("https://sei.example.org/")),
    ...TAREFAS,
  ];

  it("no catálogo, a ordem é a do servidor: o link não desce", () => {
    assert.deepStrictEqual(ids(tarefasDoPerfil(comLinks, undefined)).slice(0, 2), ["a-sistema", "b-sistema"]);
  });

  it("o domínio de destino do link e a rota do módulo", () => {
    assert.strictEqual(dominioDoLink("https://suap.example.org/accounts/login/?next=/"), "suap.example.org");
    assert.strictEqual(dominioDoLink("https://www.example.org/calendario"), "example.org");
    assert.strictEqual(ROTAS_MODULO["revisao-ppc"], "/revisao-ppc");
  });
});

describe("título da tarefa de uma conversa", () => {
  it("a do catálogo; a que saiu dele, pelo que o servidor guarda; a desconhecida, nenhum", () => {
    const catalogo = { tarefas: TAREFAS, retiradas: [{ id: "antiga", titulo: "Tarefa antiga" }] };
    assert.strictEqual(tituloDaTarefa(catalogo, "geral"), "geral");
    assert.strictEqual(tituloDaTarefa(catalogo, "antiga"), "Tarefa antiga");
    assert.isUndefined(tituloDaTarefa(catalogo, "inventada"));
  });
});

describe("tarefa de exemplo das boas-vindas", () => {
  const catalogo: ReadonlyArray<ResumoTarefa> = [
    {
      ...tarefa("conferir", [], { ...CONVERSA, skill: SKILL_EXEMPLO }),
      titulo: "Conferir a fundamentação normativa",
    },
    { ...tarefa("revisar-ppc", [], MODULO), titulo: "Revisar um PPC" },
  ];

  it("quem cuida de PPC: revisar um PPC primeiro, com o título e o id do catálogo", () => {
    const exemplos = exemplosDoPerfil({ categoria: "docente", funcao: "coordenacao-curso" }, catalogo);
    assert.deepStrictEqual(
      exemplos.map((exemplo) => [exemplo.tipo, exemplo.tarefa, exemplo.titulo]),
      [
        ["modulo", "revisar-ppc", "Revisar um PPC"],
        ["conversa", "conferir", "Conferir a fundamentação normativa de um trecho"],
      ],
    );
    assert.match(exemplos[0]!.custo, /não gasta o limite da sua assinatura/);
  });

  it("os demais: a conversa curta primeiro; o exemplo cuja tarefa o catálogo não traz não aparece", () => {
    assert.strictEqual(exemplosDoPerfil(docente, catalogo)[0]?.tipo, "conversa");
    assert.deepStrictEqual(
      exemplosDoPerfil(undefined, catalogo.slice(1)).map((exemplo) => exemplo.tipo),
      ["modulo"],
    );
    // Uma conversa de outra skill não vira o exemplo do trecho.
    assert.deepStrictEqual(exemplosDoPerfil(undefined, [tarefa("outra", [])]), []);
    const conversa = exemplosDoPerfil(undefined, catalogo)[0];
    assert.strictEqual(
      conversa?.tipo === "conversa" ? conversa.pasta : undefined,
      "Exemplo - Conferir a fundamentação normativa",
    );
    assert.match(conversa?.tipo === "conversa" ? conversa.pedido : "", /Resolução 01\/2021 do Conselho Nacional/);
  });
});

describe("públicos e linha do perfil", () => {
  it("categoria, cargo, função e unidade dão os públicos", () => {
    assert.deepStrictEqual(publicosDoPerfil(docente), ["docente"]);
    assert.deepStrictEqual(publicosDoPerfil(pedagogo), ["pedagogia"]);
    assert.deepStrictEqual(publicosDoPerfil(outro), []);
    assert.deepStrictEqual(publicosDoPerfil(proens), ["proens", "dens"]);
    assert.deepStrictEqual(publicosDoPerfil(perfil({ funcao: "coordenacao-ensino" })), ["coordenacao-ensino"]);
    assert.deepStrictEqual(publicosDoPerfil(perfil({ categoria: "docente", funcao: "direcao-ensino" })), [
      "direcao-ensino",
      "docente",
    ]);
  });

  it("a linha mostra a função, ou o cargo, ou a categoria, e onde", () => {
    const curitiba = { id: "curitiba", nome: "Curitiba" };
    assert.strictEqual(
      linhaDoPerfil(
        perfil({ campus: curitiba, categoria: "docente", cargo: "professor-ebtt", funcao: "coordenacao-curso" }),
      ),
      "Coordenação de Curso · Campus Curitiba",
    );
    assert.strictEqual(linhaDoPerfil({ ...pedagogo, campus: curitiba }), "Pedagogo · Campus Curitiba");
    assert.strictEqual(linhaDoPerfil(perfil({ categoria: "docente", cargo: "outro" })), "Docente");
    assert.strictEqual(
      linhaDoPerfil({ ...proens, categoria: "tecnico-administrativo" }),
      "Técnico-administrativo · PROENS",
    );
    assert.isUndefined(linhaDoPerfil(perfil()));
  });
});
