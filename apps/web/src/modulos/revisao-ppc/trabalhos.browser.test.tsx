/**
 * As revisões de PPC na lista "Seus trabalhos" (`docs/plans/navegacao.md`, etapa 4) no Chromium, com o
 * `apps/server` de verdade e os drivers de demonstração: a revisão como item, com as conversas dela embaixo;
 * a revisão nova, que aparece sozinha; recolhida com "N conversas" fora da tela, e aberta com a revisão na
 * tela (salvo se a pessoa a fechou), com uma conversa dela na tela cheia; o clique na revisão e numa conversa
 * dela; "Selecionar" só com as conversas; a revisão apagada, com as conversas no primeiro nível; "Qual é o
 * curso?", com as conversas sob a revisão refeita; e duas revisões na ordem do último uso. O andamento, o
 * pedido de atenção, as cargas que falham e o arquivamento estão em `trabalhos-estados.browser.test.tsx`.
 *
 * As conversas que o servidor abre (como outra janela faria) entram na lista pelo `recargaConversas.pedir()`,
 * como entrariam quando a janela volta ao foco.
 */
import { expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { iniciarServidorTeste, listaDeTrabalhos, montarApp, semIngles } from "../../../test/navegador.tsx";
import {
  conversaVista,
  daRevisao,
  itemDaRevisao,
  linkDaRevisao,
  ponteDaRevisao,
  semRevisoes,
} from "./apoio-navegador.ts";

const servidor = await iniciarServidorTeste({ atrasoLogin: 120 });

/** O app com a lista ao lado, sem as revisões dos testes anteriores. */
async function montar(rota = "/") {
  ponteDaRevisao(servidor);
  await page.viewport(1920, 1000);
  const app = await montarApp(servidor, rota);
  try {
    await semRevisoes(app.contexto.api);
  } catch (erro) {
    await app[Symbol.asyncDispose]();
    throw erro;
  }
  return app;
}

it("a revisão na lista com as conversas embaixo: aparece sozinha, recolhida fora da tela, aberta nela; o clique na revisão e numa conversa dela", async () => {
  await using app = await montar();
  const { revisao, painel } = app.contexto;
  const { roteador } = app;
  const lista = (await revisao.revisar(servidor.ppc))!;
  revisao.sair();
  // A revisão nova aparece sozinha (o módulo pede a recarga), ainda sem conversas.
  const item = itemDaRevisao("PPC de teste");
  await daRevisao(item, lista);
  expect(item.getByRole("button", { name: /conversa/ }).query()).toBeNull();

  const matriz = await conversaVista(app.contexto, lista, "Sobre a matriz?");
  await conversaVista(app.contexto, lista, "Sobre o estágio?");
  app.contexto.recargaConversas.pedir();

  // Fora da tela, recolhida: "2 conversas", e as conversas não estão no primeiro nível.
  // Pela lista, não pelo item: na seleção, o item fica sem o link por que ele se acha.
  const conversas = listaDeTrabalhos().getByRole("button", { name: "2 conversas" });
  await expect.element(conversas).toHaveAttribute("aria-expanded", "false");
  await expect.element(conversas).toHaveAccessibleDescription("PPC de teste");
  expect(item.getByRole("list").query()).toBeNull();
  expect(
    listaDeTrabalhos()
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
  const filhas = listaDeTrabalhos().getByRole("list", { name: "Conversas de PPC de teste" });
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
  expect(listaDeTrabalhos().getByRole("button", { name: "Selecionar" }).query()).toBeNull();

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

it("a revisão apagada sai da lista, e as conversas dela sobem ao primeiro nível com “revisão apagada”", async () => {
  await using app = await montar();
  const { api, revisao } = app.contexto;
  const lista = (await revisao.revisar(servidor.ppc))!;
  revisao.sair();
  await conversaVista(app.contexto, lista, "Sobre a revisão que sai?");
  app.contexto.recargaConversas.pedir();
  const item = itemDaRevisao("PPC de teste");
  await expect.element(item.getByRole("button", { name: "1 conversa" })).toHaveAttribute("aria-expanded", "false");
  await daRevisao(item, lista);
  expect(
    listaDeTrabalhos()
      .getByRole("link", { name: /Sobre a revisão que sai\?/ })
      .query(),
  ).toBeNull();

  await api.chamar((c) => c["revisaoPpc.apagarLista"]({ lista }));
  app.contexto.recargaConversas.pedir();
  await expect.element(item).not.toBeInTheDocument();
  const solta = listaDeTrabalhos().getByRole("link", { name: /Sobre a revisão que sai\?/ });
  await expect.element(solta.getByText("revisão apagada")).toBeVisible();
  // No primeiro nível: a lista do grupo, não a de uma revisão.
  expect(solta.element().closest("section > ul > li")).toBe(solta.element().closest("li"));
});

it("“Qual é o curso?” refaz a revisão com outro id, e as conversas continuam sob ela", async () => {
  await using app = await montar("/revisao-ppc");
  const { roteador } = app;
  await page.getByRole("button", { name: "Escolher o PPC" }).click();
  await expect.poll(() => roteador.state.location.search.id).toBeTypeOf("string");
  const antiga = String(roteador.state.location.search.id);
  await conversaVista(app.contexto, antiga, "Sobre o curso?");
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
  const link = linkDaRevisao(item);
  await daRevisao(item, nova);
  await expect.element(itemAntigo).not.toBeInTheDocument();
  await expect.element(link).toHaveAttribute("aria-current", "page");
  // Quando o título é o curso, o arquivo vai na dica, com a data inteira, e a tarefa continua de subtítulo; a
  // data curta (a hora, de hoje) fica à direita do título, fora do nome do link.
  await expect
    .element(link)
    .toHaveAttribute("title", expect.stringMatching(/^PPC de teste\.docx · \d{2}\/\d{2}\/\d{4},? \d{2}:\d{2}$/));
  expect(link.element().querySelector("[data-quando]")?.textContent).toMatch(/^\d{2}:\d{2}$/);
  await expect.element(link).toHaveAccessibleName(/^PPC Técnico em Enfermagem\s*Revisar um PPC/);
  await expect.element(link.getByText("Revisar um PPC", { exact: true })).toBeVisible();
  const conversa = item
    .getByRole("list", { name: "Conversas de PPC Técnico em Enfermagem" })
    .getByRole("link", { name: /Sobre o curso\?/ });
  await expect.element(conversa).toBeVisible();
  expect(
    listaDeTrabalhos()
      .getByRole("link", { name: /Sobre o curso\?/ })
      .elements(),
  ).toHaveLength(1);
  semIngles();
});

it("duas revisões na lista, na ordem do último uso: a mais nova primeiro, e a conversa de uma a traz para cima", async () => {
  await using app = await montar();
  const { revisao } = app.contexto;
  const primeira = (await revisao.revisar(servidor.ppc))!;
  const segunda = (await revisao.revisar(servidor.ppc))!;
  revisao.sair();
  // As revisões na ordem da lista, pelo link de cada uma (o primeiro do item).
  const ordem = () =>
    [...listaDeTrabalhos().element().querySelectorAll("[data-trabalho]")].map((item) =>
      item.querySelector("a")?.getAttribute("href"),
    );
  await expect.poll(ordem).toEqual([`/revisao-ppc?id=${segunda}`, `/revisao-ppc?id=${primeira}`]);

  // Uma conversa da primeira é o uso mais recente dela: a primeira sobe.
  await conversaVista(app.contexto, primeira, "Sobre a primeira revisão?");
  app.contexto.recargaConversas.pedir();
  await expect.poll(ordem).toEqual([`/revisao-ppc?id=${primeira}`, `/revisao-ppc?id=${segunda}`]);
  semIngles();
});
