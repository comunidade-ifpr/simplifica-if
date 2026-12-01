/**
 * A volta à revisão pela origem de uma conversa (`conversa=<id>`, `conversa/origem.ts` e `conversaPedida.ts`)
 * no Chromium, com o `apps/server` de verdade e os drivers de demonstração: a conversa da revisão, pelo link
 * da origem na tela cheia e pela lista "Seus trabalhos", volta à revisão com ela no painel, sem o parâmetro
 * na URL; o ⋯ dela na lista a abre na tela cheia; a conversa antiga de uma continuação (fora da lista da
 * revisão) cai na tela cheia; a revisão A aberta dá lugar à B pedida com a conversa dela; a conversa que a
 * lista em memória ainda não tem abre depois de relê-la; e a revisão apagada deixa a origem em texto, o
 * clique na tela cheia e a URL antiga também.
 */
import { expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import {
  aguardar,
  iniciarServidorTeste,
  listaDeTrabalhos,
  montarApp,
  painelAoLado,
  semIngles,
} from "../../../test/navegador.tsx";
import { conversaPeloServidor, escolherOPpc, ponteDaRevisao, respondida } from "./apoio-navegador.ts";

const servidor = await iniciarServidorTeste({ atrasoLogin: 120 });

/** Mostra as conversas da revisão recolhida na lista ("N conversas"), se ainda não estão à vista. */
async function mostrarConversas(): Promise<void> {
  const botao = listaDeTrabalhos().getByRole("button", { name: /^\d+ conversas?$/ });
  await expect.element(botao).toBeVisible();
  if (botao.element().getAttribute("aria-expanded") !== "true") await botao.click();
  await expect.element(botao).toHaveAttribute("aria-expanded", "true");
}
const mensagensDoPainel = () => painelAoLado().getByRole("log", { name: "Mensagens" });

/** O app a 1440 × 900, ligado ao servidor. */
async function montar(rota: string) {
  ponteDaRevisao(servidor);
  await page.viewport(1440, 900);
  return montarApp(servidor, rota);
}

it("a conversa da revisão volta a ela com a conversa no painel, pela origem na tela cheia e pela lista; o ⋯ abre a tela cheia; a antiga de uma continuação cai na tela cheia", async () => {
  await using app = await montar("/revisao-ppc");
  const { api, painel: controle, revisao } = app.contexto;
  const { roteador } = app;
  const lista = await escolherOPpc(revisao);

  // Uma conversa geral da revisão, com a primeira mensagem (o título).
  await page.getByRole("button", { name: "Conversar", exact: true }).click();
  const painel = painelAoLado();
  const mensagens = mensagensDoPainel();
  await painel.getByRole("textbox", { name: "Pergunta à IA" }).fill("Sobre a origem?");
  await userEvent.keyboard("{Enter}");
  await expect.element(mensagens.getByText("Sobre a origem?")).toBeVisible();
  const conversa = controle.obter().conversa.id!;
  // A revisão relê a lista depois do envio: a conversa entra nela.
  await expect.poll(() => revisao.obter().lista?.conversas.map((c) => c.conversa)).toContain(conversa);
  await respondida(api, conversa);

  // O painel passa a outra conversa e fecha: a volta à revisão é que traz esta de novo.
  const soltarPainel = async () => {
    await painel.getByRole("button", { name: "Nova conversa" }).click();
    await expect.element(mensagens).not.toBeInTheDocument();
    controle.fechar();
  };
  const voltouComAConversa = async () => {
    // O pedido sai da URL: não reabre ao voltar nem ao recarregar, e a continuidade não o grava.
    await expect.poll(() => roteador.state.location.search).toEqual({ id: lista.id });
    expect(roteador.state.location.pathname).toBe("/revisao-ppc");
    await expect.element(mensagens.getByText("Sobre a origem?")).toBeVisible();
    expect(controle.obter()).toMatchObject({ aberto: true, aba: "conversar", conversa: { id: conversa } });
  };
  await soltarPainel();

  // Na tela cheia, a origem ao lado do título leva de volta à revisão, com a conversa no painel.
  await roteador.navigate({ to: "/conversa", search: { id: conversa } });
  await page.getByRole("main").getByRole("link", { name: "da revisão de “PPC de teste”", exact: true }).click();
  await voltouComAConversa();
  await soltarPainel();

  // Pela lista "Seus trabalhos", com a revisão fechada antes (a tela abre a lista e, depois, a conversa).
  await roteador.navigate({ to: "/conversa", search: { id: conversa } });
  revisao.sair();
  await listaDeTrabalhos()
    .getByRole("link", { name: /Sobre a origem\?/ })
    .click();
  await voltouComAConversa();
  await soltarPainel();

  // Fora da revisão, na lista "Seus trabalhos", o ⋯ da conversa abre a tela cheia.
  await roteador.navigate({ to: "/" });
  await mostrarConversas();
  await listaDeTrabalhos().getByRole("button", { name: "Mais ações da conversa “Sobre a origem?”" }).click();
  await page.getByRole("menuitem", { name: "Abrir em tela cheia" }).click();
  await expect.poll(() => roteador.state.location.pathname).toBe("/conversa");
  expect(roteador.state.location.search).toEqual({ id: conversa });

  // A conversa continuada com outra IA: a lista da revisão guarda só a nova, e a antiga, que mantém a origem,
  // não está nela nem depois de relê-la. O clique na antiga cai na tela cheia dela.
  const { sessao: continuacao } = await api.chamar((c) =>
    c["conversa.iniciar"]({ provider: "claude", pastaTrabalho: "", continuaDe: conversa }),
  );
  await aguardar(async () => {
    const atual = await api.chamar((c) => c["revisaoPpc.lista"]({ lista: lista.id }));
    expect(atual.conversas.map((c) => c.conversa)).toEqual([continuacao]);
  });
  // A revisão fechada antes: a tela lê a lista como o servidor a tem agora.
  revisao.sair();
  await roteador.navigate({ to: "/" });
  await mostrarConversas();
  await listaDeTrabalhos()
    .getByRole("link", { name: /^Sobre a origem\?/ })
    .click();
  await expect.poll(() => roteador.state.location.search).toEqual({ id: conversa });
  expect(roteador.state.location.pathname).toBe("/conversa");
  expect(controle.obter().aberto).toBe(false);
  semIngles();
});

it("a revisão A aberta dá lugar à B pedida com a conversa dela; a conversa que a lista em memória não tem abre depois de relê-la", async () => {
  await using app = await montar("/");
  const { api, painel: controle, revisao } = app.contexto;
  const { roteador } = app;
  const a = await revisao.revisar(servidor.ppc);
  const b = await revisao.revisar(servidor.ppc);
  expect(a).toBeDefined();
  expect(b).toBeDefined();
  const daB = await conversaPeloServidor(api, b!, "Sobre a revisão B?");

  // A aberta; o pedido abre a B e a conversa dela no painel.
  await roteador.navigate({ to: "/revisao-ppc", search: { id: a! } });
  await expect.poll(() => revisao.obter()).toMatchObject({ fase: "resultado", lista: { id: a } });
  await roteador.navigate({ href: `/revisao-ppc?id=${b}&conversa=${daB}` });
  await expect.poll(() => roteador.state.location.search).toEqual({ id: b });
  expect(revisao.obter().lista?.id).toBe(b);
  await expect.element(mensagensDoPainel().getByText("Sobre a revisão B?")).toBeVisible();
  expect(controle.obter()).toMatchObject({ aberto: true, aba: "conversar", conversa: { id: daB } });

  // Outra conversa da B, aberta pelo servidor: a lista em memória não a tem, e a tela a relê.
  const outra = await conversaPeloServidor(api, b!, "Sobre a outra conversa?");
  expect(revisao.obter().lista?.conversas.map((c) => c.conversa)).not.toContain(outra);
  await roteador.navigate({ href: `/revisao-ppc?id=${b}&conversa=${outra}` });
  await expect.poll(() => roteador.state.location.search).toEqual({ id: b });
  await expect.element(mensagensDoPainel().getByText("Sobre a outra conversa?")).toBeVisible();
  expect(controle.obter().conversa.id).toBe(outra);
  expect(revisao.obter().lista?.conversas.map((c) => c.conversa)).toContain(outra);
});

it("a revisão apagada: a origem em texto na tela cheia, o clique na lista e a URL antiga abrem a tela cheia, e o ⋯ não oferece “Abrir em tela cheia”", async () => {
  await using app = await montar("/");
  const { api, revisao } = app.contexto;
  const { roteador } = app;
  const lista = await revisao.revisar(servidor.ppc);
  const conversa = await conversaPeloServidor(api, lista!, "Sobre a apagada?");
  revisao.sair();
  await api.chamar((c) => c["revisaoPpc.apagarLista"]({ lista: lista! }));

  // A URL de antes (a origem desatualizada): a revisão não abre, e a conversa abre na tela cheia.
  await roteador.navigate({ href: `/revisao-ppc?id=${lista}&conversa=${conversa}` });
  await expect.poll(() => roteador.state.location.pathname).toBe("/conversa");
  expect(roteador.state.location.search).toEqual({ id: conversa });
  // Na linha do título (a lista da barra também a mostra, dentro do link da conversa), em texto.
  const origem = () => document.querySelector("main p > [data-origem]");
  await expect.poll(() => origem()?.textContent).toBe("revisão apagada");
  expect(origem()?.tagName).toBe("SPAN");

  // Na lista "Seus trabalhos", no primeiro nível, o clique abre a tela cheia, e o ⋯ só apaga.
  await roteador.navigate({ to: "/" });
  await listaDeTrabalhos().getByRole("button", { name: "Mais ações da conversa “Sobre a apagada?”" }).click();
  await expect.element(page.getByRole("menuitem", { name: "Apagar…" })).toBeVisible();
  await expect.element(page.getByRole("menuitem", { name: "Abrir em tela cheia" })).not.toBeInTheDocument();
  await userEvent.keyboard("{Escape}");
  await listaDeTrabalhos()
    .getByRole("link", { name: /^Sobre a apagada\?/ })
    .click();
  await expect.poll(() => roteador.state.location.pathname).toBe("/conversa");
  expect(roteador.state.location.search).toEqual({ id: conversa });
  semIngles();
});
