import type { ResumoConversa } from "@simplifica-if/contratos-app";
import { assert, describe, it } from "@effect/vitest";
import { agruparPorData, ANTES_INICIAL } from "./grupos.ts";
import {
  buscarNaLista,
  chaveDoItem,
  filhasAparecem,
  type ItemTrabalhos,
  rotaAberta,
  separarTrabalhos,
  type TrabalhoDeModulo,
} from "./itens.ts";

// Segunda-feira, 30/11/2026, às 9h no fuso local.
const AGORA = new Date(2026, 10, 30, 9, 0);
const dia = (atras: number, hora = 8) => new Date(2026, 10, 30 - atras, hora).toISOString();

const conversa = (id: string, data: string, rota?: string | null): ResumoConversa => ({
  id,
  provider: "claude",
  pastaTrabalho: `/tmp/${id}`,
  titulo: id,
  estado: "liberada",
  turnos: 1,
  criadaEm: data,
  atualizadaEm: data,
  ...(rota === undefined ? {} : { origem: { rotulo: "da revisão", rota } }),
});

const trabalho = (id: string, data: string): TrabalhoDeModulo => ({
  id: `revisao-ppc:${id}`,
  modulo: "revisao-ppc",
  titulo: `PPC ${id}`,
  rota: `/revisao-ppc?id=${id}`,
  usadoEm: data,
});

/** Cada item como `chave` (com as filhas, no trabalho). */
const resumo = (itens: ReadonlyArray<ItemTrabalhos>) =>
  itens.map((item) =>
    item.tipo === "conversa" ? chaveDoItem(item) : [chaveDoItem(item), item.filhas.map((f) => f.id)],
  );

describe("separarTrabalhos", () => {
  it("a conversa cuja origem tem a rota do trabalho vira filha dele, da mais recente para a mais antiga", () => {
    const { ativos } = separarTrabalhos(
      [trabalho("a", dia(3)), trabalho("b", dia(4))],
      [
        conversa("livre", dia(0)),
        conversa("da-a-antiga", dia(5), "/revisao-ppc?id=a"),
        conversa("da-a-nova", dia(1), "/revisao-ppc?id=a"),
        conversa("da-b", dia(2), "/revisao-ppc?id=b"),
      ],
    );
    assert.deepStrictEqual(resumo(ativos), [
      ["trabalho:revisao-ppc:a", ["da-a-nova", "da-a-antiga"]],
      ["trabalho:revisao-ppc:b", ["da-b"]],
      "conversa:livre",
    ]);
  });

  it("a conversa sem origem, com a origem sem rota (revisão apagada) ou com uma rota que nenhum trabalho tem fica no primeiro nível", () => {
    const { ativos } = separarTrabalhos(
      [trabalho("a", dia(0))],
      [
        conversa("sem-origem", dia(0)),
        conversa("apagada", dia(0), null),
        conversa("de-outra", dia(0), "/revisao-ppc?id=outra"),
        // A comparação é de texto: um parâmetro a mais é outra rota.
        conversa("parecida", dia(0), "/revisao-ppc?id=a&x=1"),
      ],
    );
    assert.deepStrictEqual(resumo(ativos), [
      ["trabalho:revisao-ppc:a", []],
      "conversa:sem-origem",
      "conversa:apagada",
      "conversa:de-outra",
      "conversa:parecida",
    ]);
  });

  it("dois trabalhos com a mesma rota: as conversas ficam com o primeiro, sem se repetir", () => {
    const repetido = { ...trabalho("a", dia(2)), id: "outro:a" };
    const { ativos } = separarTrabalhos(
      [trabalho("a", dia(1)), repetido],
      [conversa("da-a", dia(0), "/revisao-ppc?id=a")],
    );
    assert.deepStrictEqual(resumo(ativos), [
      ["trabalho:revisao-ppc:a", ["da-a"]],
      ["trabalho:outro:a", []],
    ]);
  });

  it("sem trabalhos (a carga deles falhou), as conversas ficam todas no primeiro nível", () => {
    const { ativos } = separarTrabalhos([], [conversa("da-a", dia(0), "/revisao-ppc?id=a"), conversa("livre", dia(1))]);
    assert.deepStrictEqual(resumo(ativos), ["conversa:da-a", "conversa:livre"]);
  });

  it("o último uso do trabalho é o mais recente entre o dele e o das filhas", () => {
    const {
      ativos: [comFilhaNova, semFilhas, comFilhaVelha],
    } = separarTrabalhos(
      [trabalho("a", dia(10)), trabalho("b", dia(2)), trabalho("c", dia(1))],
      [conversa("da-a", dia(0, 7), "/revisao-ppc?id=a"), conversa("da-c", dia(6), "/revisao-ppc?id=c")],
    );
    assert.strictEqual(comFilhaNova!.usadoEm, dia(0, 7));
    assert.strictEqual(semFilhas!.usadoEm, dia(2));
    assert.strictEqual(comFilhaVelha!.usadoEm, dia(1));
  });

  it("os grupos por data contam os itens do primeiro nível, e o trabalho vai ao grupo da filha mais recente", () => {
    const filhas = Array.from({ length: 15 }, (_, i) => conversa(`da-a-${i}`, dia(20 + i), "/revisao-ppc?id=a"));
    const antigas = Array.from({ length: 12 }, (_, i) => conversa(`antiga-${i}`, dia(10 + i)));
    const { ativos } = separarTrabalhos(
      [trabalho("a", dia(30)), trabalho("b", dia(40))],
      [conversa("da-b", dia(0), "/revisao-ppc?id=b"), ...filhas, ...antigas],
    );
    const grupos = agruparPorData(ativos, (item) => item.usadoEm, AGORA);
    assert.deepStrictEqual(
      grupos.map((g) => [g.grupo, g.itens.length, g.ocultos]),
      [
        ["hoje", 1, 0],
        // As 12 antigas e a revisão "a" (13 itens, não 27): 10 à vista.
        ["antes", ANTES_INICIAL, 3],
      ],
    );
    assert.strictEqual(chaveDoItem(grupos[0]!.itens[0]!), "trabalho:revisao-ppc:b");
    // A revisão "a" vai pela filha mais recente (20 dias), depois das conversas de 10 a 19 dias.
    const fim = agruparPorData(ativos, (item) => item.usadoEm, AGORA, 50);
    assert.strictEqual(chaveDoItem(fim.at(-1)!.itens.at(-3)!), "trabalho:revisao-ppc:a");
  });

  it("trabalho arquivado leva todas as filhas para arquivados; filha arquivada de trabalho ativo sai para arquivados", () => {
    const revisaoAtiva = trabalho("ativa", dia(2));
    const revisaoArquivada: TrabalhoDeModulo = { ...trabalho("arquivada", dia(3)), arquivadaEm: dia(1) };
    const filhaAtiva = conversa("filha-ativa", dia(1), "/revisao-ppc?id=ativa");
    const filhaArquivada: ResumoConversa = {
      ...conversa("filha-arquivada", dia(1), "/revisao-ppc?id=ativa"),
      arquivadaEm: dia(0),
    };
    const filhaDeArquivada = conversa("filha-de-arquivada", dia(2), "/revisao-ppc?id=arquivada");
    const soltaAtiva = conversa("solta-ativa", dia(0));
    const soltaArquivada: ResumoConversa = { ...conversa("solta-arquivada", dia(0)), arquivadaEm: dia(0) };

    const { ativos, arquivados } = separarTrabalhos(
      [revisaoAtiva, revisaoArquivada],
      [filhaAtiva, filhaArquivada, filhaDeArquivada, soltaAtiva, soltaArquivada],
    );
    assert.deepStrictEqual(resumo(ativos), [["trabalho:revisao-ppc:ativa", ["filha-ativa"]], "conversa:solta-ativa"]);
    assert.deepStrictEqual(resumo(arquivados), [
      ["trabalho:revisao-ppc:arquivada", ["filha-de-arquivada"]],
      "conversa:filha-arquivada",
      "conversa:solta-arquivada",
    ]);
  });

  it("trabalho arquivado volta para ativos quando uma conversa filha tem mensagem depois do arquivamento", () => {
    const revisaoArquivada: TrabalhoDeModulo = { ...trabalho("arquivada", dia(3)), arquivadaEm: dia(1, 8) };
    const filhaMaisNova = conversa("filha-nova", dia(1, 9), "/revisao-ppc?id=arquivada");
    const { ativos, arquivados } = separarTrabalhos([revisaoArquivada], [filhaMaisNova]);
    assert.deepStrictEqual(resumo(ativos), [["trabalho:revisao-ppc:arquivada", ["filha-nova"]]]);
    assert.deepStrictEqual(resumo(arquivados), []);
  });
});

describe("rotaAberta", () => {
  it("o mesmo caminho com os parâmetros da rota; os a mais da tela não contam", () => {
    assert.isTrue(rotaAberta("/revisao-ppc?id=a", "/revisao-ppc?id=a"));
    assert.isTrue(rotaAberta("/revisao-ppc?id=a&compacto=1&conversa=c", "/revisao-ppc?id=a"));
    assert.isTrue(rotaAberta("/revisao-ppc?conversa=c&id=a#p-1", "/revisao-ppc?id=a"));
  });

  it("outro valor, parâmetro faltando ou outro caminho não é a rota", () => {
    assert.isFalse(rotaAberta("/revisao-ppc?id=b", "/revisao-ppc?id=a"));
    assert.isFalse(rotaAberta("/revisao-ppc", "/revisao-ppc?id=a"));
    assert.isFalse(rotaAberta("/conversa?id=a", "/revisao-ppc?id=a"));
    assert.isFalse(rotaAberta("/revisao-ppc?id=a", "https://exemplo.org/revisao-ppc?id=a"));
    // A rota do trabalho precisa começar com uma barra só.
    assert.isFalse(rotaAberta("/revisao-ppc?id=a", "revisao-ppc?id=a"));
    assert.isFalse(rotaAberta("//revisao-ppc?id=a", "//revisao-ppc?id=a"));
  });
});

describe("filhasAparecem", () => {
  const fora = { naTela: false, forcadas: false };
  const naTela = { naTela: true, forcadas: false };

  it("sem escolha: recolhidas, salvo com o trabalho na tela ou uma conversa forçando", () => {
    assert.isFalse(filhasAparecem(fora, undefined));
    assert.isTrue(filhasAparecem(naTela, undefined));
    assert.isTrue(filhasAparecem({ naTela: false, forcadas: true }, undefined));
  });

  it("a escolha à mão vale contra o trabalho na tela e contra o padrão", () => {
    assert.isFalse(filhasAparecem(naTela, false));
    assert.isTrue(filhasAparecem(fora, true));
    assert.isTrue(filhasAparecem(naTela, true));
  });

  it("fechadas com o trabalho na tela; ao sair, chega um pedido de atenção: aparecem", () => {
    assert.isFalse(filhasAparecem(naTela, false));
    assert.isFalse(filhasAparecem(fora, false));
    assert.isTrue(filhasAparecem({ naTela: false, forcadas: true }, false));
  });

  it("fechadas à mão; uma conversa dele aberta na tela cheia: aparecem", () => {
    assert.isFalse(filhasAparecem(fora, false));
    assert.isTrue(filhasAparecem({ naTela: false, forcadas: true }, false));
  });
});

describe("buscarNaLista", () => {
  const { ativos } = separarTrabalhos(
    [{ ...trabalho("a", dia(1)), titulo: "Técnico em Enfermagem", arquivo: "PPC Enfermagem.docx" }],
    [
      { ...conversa("livre", dia(0)), titulo: "Qual a carga horária do estágio?" },
      { ...conversa("da-a", dia(2), "/revisao-ppc?id=a"), titulo: "Sobre a bibliografia básica" },
    ],
  );
  const chaves = (consulta: string) =>
    buscarNaLista(ativos, consulta).map(({ item, pelasFilhas }) => [chaveDoItem(item), pelasFilhas]);

  it("a consulta vazia (ou só de espaços) não filtra", () => {
    assert.deepStrictEqual(chaves("  "), [
      ["trabalho:revisao-ppc:a", false],
      ["conversa:livre", false],
    ]);
  });

  it("todas as palavras, sem diferença de acento nem de maiúscula", () => {
    assert.deepStrictEqual(chaves("HORARIA estagio"), [["conversa:livre", false]]);
    assert.deepStrictEqual(chaves("tecnico enfermagem"), [["trabalho:revisao-ppc:a", false]]);
    assert.deepStrictEqual(chaves("carga enfermagem"), []);
  });

  it("o nome da tarefa conta, junto com o título", () => {
    const tarefaDe = (item: ItemTrabalhos) => (item.tipo === "trabalho" ? "Revisar um PPC" : undefined);
    const achados = (consulta: string) =>
      buscarNaLista(ativos, consulta, tarefaDe).map(({ item }) => chaveDoItem(item));
    assert.deepStrictEqual(achados("revisar"), ["trabalho:revisao-ppc:a"]);
    assert.deepStrictEqual(achados("revisar enfermagem"), ["trabalho:revisao-ppc:a"]);
    assert.deepStrictEqual(achados("revisar estagio"), []);
  });

  it("o trabalho aparece pelo arquivo e pelo título de uma conversa dele", () => {
    assert.deepStrictEqual(chaves(".docx"), [["trabalho:revisao-ppc:a", false]]);
    assert.deepStrictEqual(chaves("bibliografia"), [["trabalho:revisao-ppc:a", true]]);
  });
});
