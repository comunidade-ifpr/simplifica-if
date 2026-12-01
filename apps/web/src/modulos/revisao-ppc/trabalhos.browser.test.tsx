/**
 * As revisões de PPC na lista "Seus trabalhos" (`docs/plans/navegacao.md`, etapa 4) no Chromium, com o
 * `apps/server` de verdade e os drivers de demonstração: a revisão como item, com as conversas dela embaixo;
 * a revisão nova, que aparece sozinha; recolhida com "N conversas" fora da tela, e aberta com a revisão na
 * tela (salvo se a pessoa a fechou), com uma conversa dela na tela cheia ou pedindo atenção (sempre); o foco
 * que estava numa conversa recolhida vai ao "N conversas", com a lista por cima aberta; o clique na revisão e numa conversa dela; "Selecionar" só com as conversas; o andamento da leitura
 * com IA escrito na linha; a revisão apagada, com as conversas no primeiro nível; "Qual é o curso?", com as
 * conversas sob a revisão refeita; a primeira carga das revisões que falha, com as conversas no primeiro
 * nível, e a recarga que falha, com as revisões de antes; a lista só com revisões, sem conversas; e duas
 * revisões na ordem do último uso.
 *
 * As atividades da leitura com IA (e o pedido de atenção de uma conversa), a falha de `revisaoPpc.resumos` e
 * a lista de conversas vazia são simuladas (`falsas`); o resto do app fala com o servidor. As conversas que o
 * servidor abre (como outra janela faria) entram na lista pelo `recargaConversas.pedir()`, como entrariam
 * quando a janela volta ao foco.
 */
import type { Atividade, EventoAtividades } from "@simplifica-if/contratos-app";
import { afterEach, beforeAll, expect, it, vi } from "vite-plus/test";
import { type Locator, page, userEvent } from "vite-plus/test/browser";
import type { ServidorTeste } from "../../../vite.config.ts";
import { achadosDaTela, iniciarServidorTeste, montarApp } from "../../../test/navegador.tsx";
import { ponteTeste } from "../../../test/ponte.ts";
import type { Api } from "../../conexao/api.ts";

const falsas = vi.hoisted(() => ({
  /** Quem acompanha as atividades, que recebe as do teste no lugar das do servidor. */
  atividades: undefined as Set<(evento: EventoAtividades) => void> | undefined,
  /** `revisaoPpc.resumos` falha. */
  resumosFalham: false,
  /** `conversa.listar` devolve a lista vazia. */
  semConversas: false,
}));

vi.mock("../../conexao/api.ts", async (original) => {
  const modulo = await original<typeof import("../../conexao/api.ts")>();
  const Efeito = await import("effect/Effect");
  const trocar = <C extends object>(cliente: C): C =>
    new Proxy(cliente, {
      get: (alvo, nome, receptor) => {
        if (nome === "revisaoPpc.resumos" && falsas.resumosFalham)
          return () => Efeito.die("os resumos falharam no teste");
        if (nome === "conversa.listar" && falsas.semConversas) return () => Efeito.succeed([]);
        return Reflect.get(alvo, nome, receptor);
      },
    });
  return {
    ...modulo,
    criarApi: async (...argumentos: Parameters<typeof modulo.criarApi>) => {
      const api = await modulo.criarApi(...argumentos);
      const chamar = ((chamada) => api.chamar((cliente) => chamada(trocar(cliente)))) as Api["chamar"];
      // O fluxo das atividades, com as do teste: um cliente de mentira diz se o fluxo é o delas.
      const ehDasAtividades = Symbol("atividades.acompanhar");
      const acompanhar = ((fluxo, aoItem) => {
        const ouvintes = falsas.atividades;
        const sondado: unknown = fluxo(
          new Proxy({} as Parameters<typeof fluxo>[0], {
            get: (_, nome) => () => (nome === "atividades.acompanhar" ? ehDasAtividades : undefined),
          }),
        );
        if (sondado !== ehDasAtividades || ouvintes === undefined)
          return api.acompanhar((cliente) => fluxo(trocar(cliente)), aoItem);
        const ouvinte = aoItem as (evento: EventoAtividades) => void;
        ouvintes.add(ouvinte);
        return { fim: new Promise<never>(() => {}), cancelar: () => ouvintes.delete(ouvinte) };
      }) as Api["acompanhar"];
      return { ...api, chamar, acompanhar };
    },
  };
});

let servidor: ServidorTeste;

beforeAll(async () => {
  servidor = await iniciarServidorTeste({ atrasoLogin: 120 });
});

afterEach(() => {
  falsas.atividades = undefined;
  falsas.resumosFalham = false;
  falsas.semConversas = false;
  delete window.simplifica;
  window.localStorage.removeItem("simplifica-if:largura-trabalhos");
});

function comPonte() {
  window.simplifica = ponteTeste({
    conexao: async () => ({ urlServidor: servidor.urlServidor, token: servidor.token }),
    escolherDocx: async () => servidor.ppc,
  });
}

const trabalhos = () => page.getByRole("navigation", { name: "Seus trabalhos" });

/**
 * Apaga as revisões dos testes anteriores (o servidor é um só no arquivo): o PPC de teste dá a todas o mesmo
 * título, e o item de cada teste se acha por ele. As conversas delas ficam, no primeiro nível.
 */
async function semRevisoes(app: { readonly contexto: { readonly api: Api } }): Promise<void> {
  const { api } = app.contexto;
  // Pelas listas: `revisaoPpc.resumos` falha em alguns testes.
  for (const { id } of await api.chamar((c) => c["revisaoPpc.listas"]({})))
    await api.chamar((c) => c["revisaoPpc.apagarLista"]({ lista: id }));
}

/** O item da revisão de `titulo` na lista (o que tem o link dela; os das conversas não começam pelo título). */
const itemDaRevisao = (titulo: string): Locator =>
  trabalhos()
    .getByRole("listitem")
    .filter({ has: page.getByRole("link", { name: new RegExp(`^${titulo}`) }) });

/** O link da revisão no item (o primeiro dele; os das conversas vêm depois). */
const linkDaRevisao = (item: Locator) => item.getByRole("link").first();

/** O item é o da revisão `lista`. */
async function daRevisao(item: Locator, lista: string): Promise<void> {
  await expect.element(linkDaRevisao(item)).toHaveAttribute("href", `/revisao-ppc?id=${lista}`);
}

/**
 * Uma conversa ao lado da revisão `lista`, aberta pelo servidor (como outra janela faria), com a mensagem
 * respondida e vista (sem a "resposta pronta", que pede atenção).
 */
async function conversaPeloServidor(
  app: { readonly contexto: { readonly api: Api } },
  lista: string,
  texto: string,
): Promise<string> {
  const { api } = app.contexto;
  const { conversa } = await api.chamar((c) =>
    c["revisaoPpc.conversarSobre"]({ lista, provider: "claude", ppc: false, docx: false }),
  );
  await api.chamar((c) => c["conversa.enviar"]({ sessao: conversa, texto }));
  await vi.waitFor(async () => {
    const resumo = (await api.chamar((c) => c["conversa.listar"]({}))).find((c) => c.id === conversa);
    expect(resumo?.turnos).toBeGreaterThan(0);
    expect(resumo?.estado).not.toBe("respondendo");
  }, 15_000);
  await api.chamar((c) => c["conversa.marcarVista"]({ sessao: conversa }));
  return conversa;
}

it("a revisão na lista com as conversas embaixo: aparece sozinha, recolhida fora da tela, aberta nela; o clique na revisão e numa conversa dela", async () => {
  comPonte();
  await page.viewport(1920, 1000);
  await using app = await montarApp(servidor, "/");
  const { revisao, painel, atividades } = app.contexto;
  const { roteador } = app;
  await semRevisoes(app);
  const lista = (await revisao.revisar(servidor.ppc))!;
  revisao.sair();
  // A revisão nova aparece sozinha (o módulo pede a recarga), ainda sem conversas.
  const item = itemDaRevisao("PPC de teste");
  await daRevisao(item, lista);
  expect(item.getByRole("button", { name: /conversa/ }).query()).toBeNull();

  const matriz = await conversaPeloServidor(app, lista, "Sobre a matriz?");
  await conversaPeloServidor(app, lista, "Sobre o estágio?");
  await vi.waitFor(() => expect(atividades.obter().atividades.filter((a) => a.situacao !== "andamento")).toEqual([]));
  app.contexto.recargaConversas.pedir();

  // Fora da tela, recolhida: "2 conversas", e as conversas não estão no primeiro nível.
  // Pela lista, não pelo item: na seleção, o item fica sem o link por que ele se acha.
  const conversas = trabalhos().getByRole("button", { name: "2 conversas" });
  await expect.element(conversas).toHaveAttribute("aria-expanded", "false");
  await expect.element(conversas).toHaveAccessibleDescription("PPC de teste");
  expect(item.getByRole("list").query()).toBeNull();
  expect(
    trabalhos()
      .getByRole("link", { name: /Sobre a matriz\?/ })
      .query(),
  ).toBeNull();
  const link = linkDaRevisao(item);
  // O objeto no título e, embaixo, a tarefa do catálogo que abre o módulo, com o ícone de Tarefas; a data
  // curta à direita do título fica fora do nome, que leva a data inteira (para o leitor de tela).
  await expect
    .element(link)
    .toHaveAccessibleName(/^PPC de teste\s*Revisar um PPC\s*, usado em \d{2}\/\d{2}\/\d{4},? \d{2}:\d{2}$/);
  expect(link.element().getAttribute("aria-current")).toBeNull();

  // A pessoa abre e fecha (fechadas à mão).
  await conversas.click();
  await expect.element(conversas).toHaveAttribute("aria-expanded", "true");
  const filhas = trabalhos().getByRole("list", { name: "Conversas de PPC de teste" });
  await expect.element(filhas.getByRole("listitem")).toHaveLength(2);
  expect(conversas.element().getAttribute("aria-controls")).toBe(filhas.element().id);
  await conversas.click();
  await expect.element(filhas).not.toBeInTheDocument();

  // O clique na revisão leva a ela, marcada; as conversas que a pessoa fechou continuam fechadas, até ela abrir.
  await link.click();
  await expect.poll(() => roteador.state.location.search).toEqual({ id: lista });
  await expect.element(link).toHaveAttribute("aria-current", "page");
  await expect.element(conversas).toHaveAttribute("aria-expanded", "false");
  await conversas.click();
  await expect.element(filhas.getByRole("listitem")).toHaveLength(2);

  // O clique numa conversa dela abre a revisão com a conversa no painel; a revisão continua marcada.
  const daMatriz = filhas.getByRole("link", { name: /Sobre a matriz\?/ });
  await daMatriz.click();
  await expect.poll(() => painel.obter().conversa.id).toBe(matriz);
  expect(painel.obter()).toMatchObject({ aberto: true, aba: "conversar" });
  await expect.poll(() => roteador.state.location.search).toEqual({ id: lista });
  await expect.element(link).toHaveAttribute("aria-current", "page");
  expect(daMatriz.element().getAttribute("aria-current")).toBeNull();
  expect(trabalhos().getByRole("button", { name: "Selecionar" }).query()).toBeNull();

  // Fechadas à mão na revisão, e recolhidas em outra tela.
  await conversas.click();
  await expect.element(filhas).not.toBeInTheDocument();
  painel.fechar();
  await roteador.navigate({ to: "/explorar" });
  await expect.element(conversas).toHaveAttribute("aria-expanded", "false");
  await expect.element(linkDaRevisao(item)).not.toHaveAttribute("aria-current");

  // Uma conversa dela na tela cheia: as conversas aparecem, mesmo fechadas à mão, com ela marcada.
  await roteador.navigate({ to: "/conversa", search: { id: matriz } });
  await expect.element(daMatriz).toHaveAttribute("aria-current", "page");
  await expect.element(conversas).toHaveAttribute("aria-expanded", "true");
  expect(linkDaRevisao(item).element().getAttribute("aria-current")).toBeNull();
});

it("o andamento da leitura com IA escrito na linha; a conversa que pede atenção mostra as conversas da revisão, e o foco que estava nela vai ao “1 conversa” quando ela recolhe", async () => {
  comPonte();
  await page.viewport(1920, 1000);
  const ouvintes = new Set<(evento: EventoAtividades) => void>();
  falsas.atividades = ouvintes;
  const avisar = (evento: EventoAtividades) => {
    for (const ouvinte of ouvintes) ouvinte(evento);
  };
  await using app = await montarApp(servidor, "/explorar");
  const { revisao } = app.contexto;
  await vi.waitFor(() => expect(ouvintes.size).toBe(1));
  avisar({ _tag: "Retrato", atividades: [] });
  await semRevisoes(app);
  const lista = (await revisao.revisar(servidor.ppc))!;
  revisao.sair();
  const conversa = await conversaPeloServidor(app, lista, "Sobre a leitura?");
  app.contexto.recargaConversas.pedir();
  const item = itemDaRevisao("PPC de teste");
  await daRevisao(item, lista);
  await expect.element(item.getByRole("button", { name: "1 conversa" })).toHaveAttribute("aria-expanded", "false");

  const leitura: Atividade = {
    id: "revisao-ppc:leitura-de-teste",
    titulo: "Revisão de “PPC de teste”",
    rota: `/revisao-ppc?id=${lista}`,
    situacao: "andamento",
    detalhe: "IA: 7 de 12 partes",
    desde: "2026-11-30T12:00:00.000Z",
    provider: "claude",
  };
  avisar({ _tag: "Mudou", atividade: leitura });
  await expect.element(linkDaRevisao(item).getByText("IA: 7 de 12 partes")).toBeVisible();
  const { detalhe: _andamento, ...semDetalhe } = leitura;
  avisar({ _tag: "Mudou", atividade: { ...semDetalhe, situacao: "limite" } });
  await expect.element(linkDaRevisao(item).getByText("No limite da assinatura")).toBeVisible();
  avisar({ _tag: "Saiu", id: leitura.id });
  await expect.element(linkDaRevisao(item).getByText("No limite da assinatura")).not.toBeInTheDocument();

  // A conversa da revisão pede permissão: as conversas aparecem, com o estado, e recolhem quando ela para.
  const pedido: Atividade = {
    id: `conversa:${conversa}`,
    titulo: "Conversa “Sobre a leitura?”",
    rota: `/conversa?id=${conversa}`,
    situacao: "permissao",
    desde: "2026-11-30T12:00:00.000Z",
  };
  avisar({ _tag: "Mudou", atividade: pedido });
  const filhas = item.getByRole("list", { name: "Conversas de PPC de teste" });
  const botao = item.getByRole("button", { name: "1 conversa" });
  await expect.element(filhas.getByText("Pede permissão")).toBeVisible();
  await expect.element(botao).toHaveAttribute("aria-expanded", "true");
  // Fechadas à mão, o pedido de atenção ainda as mostra.
  await botao.click();
  await expect.element(botao).toHaveAttribute("aria-expanded", "true");
  avisar({ _tag: "Saiu", id: pedido.id });
  await expect.element(filhas).not.toBeInTheDocument();
  expect(achadosDaTela()).toEqual([]);

  // Na lista por cima (a janela estreita), o foco numa conversa que recolhe vai ao "1 conversa", e a lista fica.
  await page.viewport(1000, 800);
  await expect.poll(() => document.querySelector("[data-lista-trabalhos]")).toBeNull();
  await page.getByRole("banner").getByRole("button", { name: "Seus trabalhos" }).click();
  await expect
    .poll(() => document.querySelector("[data-lista-trabalhos]")?.getAttribute("data-lista-trabalhos"))
    .toBe("por-cima");
  avisar({ _tag: "Mudou", atividade: pedido });
  const daLeitura = filhas.getByRole("link", { name: /Sobre a leitura\?/ });
  await expect.element(daLeitura).toBeVisible();
  (daLeitura.element() as HTMLElement).focus();
  avisar({ _tag: "Saiu", id: pedido.id });
  await expect.element(filhas).not.toBeInTheDocument();
  await expect.element(botao).toHaveFocus();
  expect(document.querySelector("[data-lista-trabalhos]")?.getAttribute("data-lista-trabalhos")).toBe("por-cima");
});

it("a revisão apagada sai da lista, e as conversas dela sobem ao primeiro nível com “revisão apagada”", async () => {
  comPonte();
  await page.viewport(1920, 1000);
  await using app = await montarApp(servidor, "/");
  const { api, revisao } = app.contexto;
  await semRevisoes(app);
  const lista = (await revisao.revisar(servidor.ppc))!;
  revisao.sair();
  await conversaPeloServidor(app, lista, "Sobre a revisão que sai?");
  app.contexto.recargaConversas.pedir();
  const item = itemDaRevisao("PPC de teste");
  await daRevisao(item, lista);
  expect(
    trabalhos()
      .getByRole("link", { name: /Sobre a revisão que sai\?/ })
      .query(),
  ).toBeNull();

  await api.chamar((c) => c["revisaoPpc.apagarLista"]({ lista }));
  app.contexto.recargaConversas.pedir();
  await expect.element(item).not.toBeInTheDocument();
  const solta = trabalhos().getByRole("link", { name: /Sobre a revisão que sai\?/ });
  await expect.element(solta).toBeVisible();
  await expect.element(solta.getByText("revisão apagada")).toBeVisible();
  // No primeiro nível: a lista do grupo, não a de uma revisão.
  expect(solta.element().closest("section > ul > li")).toBe(solta.element().closest("li"));
});

it("“Qual é o curso?” refaz a revisão com outro id, e as conversas continuam sob ela", async () => {
  comPonte();
  await page.viewport(1920, 1000);
  await using app = await montarApp(servidor, "/revisao-ppc");
  const { revisao } = app.contexto;
  const { roteador } = app;
  await semRevisoes(app);
  await page.getByRole("button", { name: "Escolher o PPC" }).click();
  await vi.waitFor(() => expect(revisao.obter().fase).toBe("resultado"));
  await expect.poll(() => roteador.state.location.search.id).toBeTypeOf("string");
  const antiga = String(roteador.state.location.search.id);
  await conversaPeloServidor(app, antiga, "Sobre o curso?");
  app.contexto.recargaConversas.pedir();
  const itemAntigo = itemDaRevisao("PPC de teste");
  await daRevisao(itemAntigo, antiga);
  await expect.element(itemAntigo.getByRole("link", { name: /Sobre o curso\?/ })).toBeVisible();

  await page.getByRole("combobox", { name: "Qual é o curso?" }).fill("enferm");
  await page.getByRole("option", { name: /Técnico em Enfermagem/ }).click();
  await page.getByRole("button", { name: "Conferir com este curso" }).click();
  await expect.poll(() => roteador.state.location.search.id).not.toBe(antiga);
  const nova = String(roteador.state.location.search.id);

  const item = itemDaRevisao("PPC Técnico em Enfermagem");
  await daRevisao(item, nova);
  await expect.element(itemAntigo).not.toBeInTheDocument();
  await expect.element(linkDaRevisao(item)).toHaveAttribute("aria-current", "page");
  // Quando o título é o curso, o arquivo vai na dica, com a data inteira, e a tarefa continua de subtítulo; a
  // data curta (a hora, de hoje) fica à direita do título, fora do nome do link.
  expect(linkDaRevisao(item).element().getAttribute("title")).toMatch(
    /^PPC de teste\.docx · \d{2}\/\d{2}\/\d{4},? \d{2}:\d{2}$/,
  );
  expect(linkDaRevisao(item).element().querySelector("[data-quando]")?.textContent).toMatch(/^\d{2}:\d{2}$/);
  await expect.element(linkDaRevisao(item)).toHaveAccessibleName(/^PPC Técnico em Enfermagem\s*Revisar um PPC/);
  await expect.element(linkDaRevisao(item).getByText("Revisar um PPC", { exact: true })).toBeVisible();
  await expect
    .element(
      item
        .getByRole("list", { name: "Conversas de PPC Técnico em Enfermagem" })
        .getByRole("link", { name: /Sobre o curso\?/ }),
    )
    .toBeVisible();
  expect(
    trabalhos()
      .getByRole("link", { name: /Sobre o curso\?/ })
      .elements(),
  ).toHaveLength(1);
  expect(achadosDaTela()).toEqual([]);
});

it("se a primeira carga das revisões falha, a lista mostra as conversas no primeiro nível, sem quebrar", async () => {
  comPonte();
  await page.viewport(1920, 1000);
  falsas.resumosFalham = true;
  await using app = await montarApp(servidor, "/");
  const { revisao } = app.contexto;
  await semRevisoes(app);
  const lista = (await revisao.revisar(servidor.ppc))!;
  revisao.sair();
  await conversaPeloServidor(app, lista, "Sobre a carga que falhou?");
  app.contexto.recargaConversas.pedir();
  const solta = trabalhos().getByRole("link", { name: /Sobre a carga que falhou\?/ });
  await expect.element(solta).toBeVisible();
  expect(solta.element().closest("section > ul > li")).toBe(solta.element().closest("li"));
  expect(trabalhos().element().querySelector("[data-trabalho]")).toBeNull();
});

it("a recarga que falha deixa as revisões da carga anterior, com as conversas novas sob elas", async () => {
  comPonte();
  await page.viewport(1920, 1000);
  await using app = await montarApp(servidor, "/");
  const { revisao } = app.contexto;
  await semRevisoes(app);
  const lista = (await revisao.revisar(servidor.ppc))!;
  revisao.sair();
  await conversaPeloServidor(app, lista, "Antes da falha?");
  app.contexto.recargaConversas.pedir();
  const item = itemDaRevisao("PPC de teste");
  await daRevisao(item, lista);
  await expect.element(item.getByRole("button", { name: "1 conversa" })).toBeVisible();

  // A recarga seguinte falha nas revisões: as conversas chegam, e a revisão de antes continua com elas.
  falsas.resumosFalham = true;
  await conversaPeloServidor(app, lista, "Durante a falha?");
  app.contexto.recargaConversas.pedir();
  await expect.element(item.getByRole("button", { name: "2 conversas" })).toBeVisible();
  expect(
    trabalhos()
      .getByRole("link", { name: /Durante a falha\?/ })
      .query(),
  ).toBeNull();
});

it("a lista só com revisões, sem conversas", async () => {
  comPonte();
  await page.viewport(1920, 1000);
  falsas.semConversas = true;
  await using app = await montarApp(servidor, "/");
  const { revisao } = app.contexto;
  await semRevisoes(app);
  const lista = (await revisao.revisar(servidor.ppc))!;
  revisao.sair();
  const item = itemDaRevisao("PPC de teste");
  await daRevisao(item, lista);
  await expect.element(trabalhos().getByText("Nada por aqui ainda.")).not.toBeInTheDocument();
  expect(item.getByRole("button", { name: /conversa/ }).query()).toBeNull();
  expect(trabalhos().getByRole("button", { name: "Selecionar" }).query()).toBeNull();
  expect(achadosDaTela()).toEqual([]);
});

it("duas revisões na lista, na ordem do último uso: a mais nova primeiro, e a conversa de uma a traz para cima", async () => {
  comPonte();
  await page.viewport(1920, 1000);
  await using app = await montarApp(servidor, "/");
  const { revisao } = app.contexto;
  await semRevisoes(app);
  const primeira = (await revisao.revisar(servidor.ppc))!;
  const segunda = (await revisao.revisar(servidor.ppc))!;
  revisao.sair();
  // As revisões na ordem da lista, pelo link de cada uma (o primeiro do item).
  const ordem = () =>
    [...trabalhos().element().querySelectorAll("[data-trabalho]")].map((item) =>
      item.querySelector("a")?.getAttribute("href"),
    );
  await expect.poll(ordem).toEqual([`/revisao-ppc?id=${segunda}`, `/revisao-ppc?id=${primeira}`]);

  // Uma conversa da primeira é o uso mais recente dela: a primeira sobe.
  await conversaPeloServidor(app, primeira, "Sobre a primeira revisão?");
  app.contexto.recargaConversas.pedir();
  await expect.poll(ordem).toEqual([`/revisao-ppc?id=${primeira}`, `/revisao-ppc?id=${segunda}`]);
  expect(achadosDaTela()).toEqual([]);
});

it("botão direito na revisão: arquiva junto com as conversas filhas, desarquiva e apaga pela barra lateral", async () => {
  comPonte();
  await page.viewport(1920, 1000);
  await using app = await montarApp(servidor, "/");
  const { revisao } = app.contexto;
  await semRevisoes(app);
  const lista = (await revisao.revisar(servidor.ppc))!;
  revisao.sair();
  await conversaPeloServidor(app, lista, "Filha que acompanha o arquivamento?");
  app.contexto.recargaConversas.pedir();
  const item = itemDaRevisao("PPC de teste");
  await daRevisao(item, lista);

  // Arquivar pelo botão direito leva a revisão e a filha para Arquivados (sem vazar a filha na lista ativa).
  await userEvent.click(linkDaRevisao(item), { button: "right" });
  await page.getByRole("menuitem", { name: "Arquivar" }).click();
  await expect.element(item).not.toBeInTheDocument();
  expect(
    trabalhos()
      .getByRole("link", { name: /Filha que acompanha o arquivamento\?/ })
      .query(),
  ).toBeNull();
  const rodape = trabalhos().getByRole("button", { name: /Arquivados/ });
  await expect.element(rodape).toBeVisible();
  expect(achadosDaTela()).toEqual([]);

  // Em Arquivados, a revisão aparece com a filha sob ela; desarquivar traz as duas de volta.
  await rodape.click();
  await expect.element(trabalhos().getByRole("heading", { name: "Arquivados" })).toBeVisible();
  const itemArquivado = itemDaRevisao("PPC de teste");
  await expect.element(itemArquivado).toBeVisible();
  await expect.element(itemArquivado.getByRole("button", { name: "1 conversa" })).toBeVisible();
  await userEvent.click(linkDaRevisao(itemArquivado), { button: "right" });
  await page.getByRole("menuitem", { name: "Desarquivar" }).click();
  await expect.element(trabalhos().getByRole("heading", { name: "Arquivados" })).not.toBeInTheDocument();
  await expect.element(item).toBeVisible();

  // Apagar uma revisão que NÃO está na tela não muda a rota atual.
  await app.roteador.navigate({ to: "/explorar" });
  const segundaLista = (await revisao.revisar(servidor.ppc))!;
  revisao.sair();
  await app.roteador.navigate({ to: "/explorar" });
  const segunda = trabalhos()
    .getByRole("listitem")
    .filter({ has: page.getByRole("link", { name: /^PPC de teste/ }) })
    .first();
  await daRevisao(segunda, segundaLista);
  await userEvent.click(linkDaRevisao(segunda), { button: "right" });
  await page.getByRole("menuitem", { name: "Apagar…" }).click();
  const dialogoFora = page.getByRole("alertdialog", { name: /^Apagar a revisão/ });
  await expect.element(dialogoFora).toBeVisible();
  await dialogoFora.getByRole("button", { name: "Apagar a revisão" }).click();
  await expect.element(dialogoFora).not.toBeInTheDocument();
  expect(app.roteador.state.location.pathname).toBe("/explorar");

  // Apagar a revisão aberta pelo botão direito na barra lateral: confirma, apaga e volta ao Início.
  await linkDaRevisao(item).click();
  await expect.poll(() => app.roteador.state.location.pathname).toBe("/revisao-ppc");
  await userEvent.click(linkDaRevisao(item), { button: "right" });
  await page.getByRole("menuitem", { name: "Apagar…" }).click();
  const dialogo = page.getByRole("alertdialog", { name: /^Apagar a revisão/ });
  await expect.element(dialogo).toBeVisible();
  await dialogo.getByRole("button", { name: "Apagar a revisão" }).click();
  await expect.element(dialogo).not.toBeInTheDocument();
  await expect.element(item).not.toBeInTheDocument();
  await expect.poll(() => app.roteador.state.location.pathname).toBe("/");
  expect(achadosDaTela()).toEqual([]);
});
