/**
 * As conversas na janela compacta, ao lado do Word, no Chromium conectado ao `apps/server` de verdade
 * (`test/servidor-teste.ts`) e com a ponte do desktop simulada: a bandeja da moldura compacta, que leva à
 * conversa no painel sem sair da coluna; o ⌥-clique no Ler, que fica no painel; ⤢ da conversa, que guarda a
 * volta sem o compacto. O painel aberto que recolhe ao entrar, o rascunho de outra conversa que fica, a caixa
 * que vai à conversa de cada pendência (sem puxar de volta a livre nem jogar fora o rascunho escrito),
 * "Conversas desta revisão" e a navegação para fora, que desliga o modo. O resto da coluna está em
 * `compacta.browser.test.tsx`.
 */
import { expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { iniciarServidorTeste, montarApp, painelAoLado, semIngles } from "../../../test/navegador.tsx";
import { escolherOPpc, montarComRevisao, paraAColuna, ponteComJanela } from "./apoio-navegador.ts";

const servidor = await iniciarServidorTeste({ atrasoLogin: 120 });

it("no compacto: a bandeja na moldura leva à conversa ao lado no painel, sem sair; ⌥-clique no Ler fica no painel; ⤢ guarda a volta sem o compacto", async () => {
  const { compacta } = ponteComJanela(servidor);
  await using app = await montarComRevisao(servidor);
  await paraAColuna(app);
  const id = String(app.roteador.state.location.search.id);

  // A pergunta pela caixa curta, com a pendência aberta (a IA de demonstração pede para gravar); a pessoa
  // volta à lista antes do pedido.
  await page
    .getByRole("list", { name: "Pendências" })
    .getByRole("button", { name: /O AEE aparece como componente/ })
    .click();
  const conversa = page.getByRole("region", { name: "Conversa sobre esta revisão" });
  await conversa.getByRole("textbox", { name: "Pergunta à IA" }).fill("O que falta?");
  await userEvent.keyboard("{Enter}");
  const painel = painelAoLado();
  const mensagens = painel.getByRole("log", { name: "Mensagens" });
  await expect.element(mensagens.getByText("O que falta?")).toBeVisible();
  await painel.getByRole("button", { name: "Voltar", exact: true }).click();
  await expect.element(painel).not.toBeInTheDocument();

  // Com o alfinete preso não há aviso do sistema: a moldura compacta mostra o pedido, e o clique abre a
  // conversa no painel, na coluna.
  const bandeja = page.getByRole("banner").getByRole("button", { name: /^Em andamento: / });
  await bandeja.click();
  const pedido = page.getByRole("list", { name: "Em andamento" }).getByRole("button", { name: /pede permissão/ });
  await pedido.click();
  await expect.element(mensagens.getByRole("button", { name: "Permitir" })).toBeVisible();
  expect(app.roteador.state.location.pathname).toBe("/revisao-ppc");
  expect(app.roteador.state.location.search).toMatchObject({ compacto: 1 });
  expect(compacta).not.toHaveBeenCalledWith(false);
  semIngles();
  await mensagens.getByRole("button", { name: "Permitir" }).click();

  // A norma da resposta abre no Ler; o ⌥-clique na aba fixada fica no painel, na coluna. As abas dos
  // documentos só aparecem com mais de um aberto.
  await mensagens.getByRole("button", { name: "Res. CNE/CP nº 1/2021" }).click();
  await painel.getByRole("button", { name: "Fixar este documento" }).click();
  app.contexto.painel.abrirLink("ifpr://norma/br/cne-cp/res/2026/2");
  await expect.element(painel.getByRole("heading", { level: 2, name: "Resolução CNE/CP nº 2/2026" })).toBeVisible();
  const abas = painel.getByRole("navigation", { name: "Documentos abertos" });
  await abas.getByRole("button", { name: "Res. CNE/CP 1/2021" }).click({ modifiers: ["Alt"] });
  await expect.element(painel.getByRole("tab", { name: "Ler" })).toHaveAttribute("aria-selected", "true");
  expect(app.roteador.state.location.pathname).toBe("/revisao-ppc");
  expect(compacta).not.toHaveBeenCalledWith(false);

  // ⤢ da aba Conversar sai do compacto; "Trazer de volta" volta à revisão na tela inteira.
  await painel.getByRole("tab", { name: "Conversar" }).click();
  await painel.getByRole("button", { name: "Abrir a conversa na tela cheia" }).click();
  await expect.poll(() => app.roteador.state.location.pathname).toBe("/conversa");
  expect(app.contexto.painel.obter().conversa.voltarPara).toBe(`/revisao-ppc?id=${id}`);
});

it("ao entrar, o painel recolhe e o rascunho de outra conversa fica; cada pendência leva à conversa dela; sair da revisão desliga o modo", async () => {
  const { compacta } = ponteComJanela(servidor);
  await page.viewport(1280, 900);
  await using app = await montarApp(servidor, "/");
  // Uma conversa livre com rascunho, no painel aberto.
  app.contexto.painel.conversar({ texto: "Rascunho da conversa livre" });
  await app.roteador.navigate({ to: "/revisao-ppc" });
  await escolherOPpc(app.contexto.revisao);
  const painel = painelAoLado();
  await expect.element(painel).toBeVisible();

  await paraAColuna(app);
  // O painel que estava aberto recolheu: a lista fica à vista.
  await expect.element(painel).not.toBeInTheDocument();
  const pendencias = page.getByRole("list", { name: "Pendências" });
  await expect.element(pendencias).toBeVisible();

  // A caixa curta guarda o rascunho da conversa livre e oferece a da revisão.
  const conversa = page.getByRole("region", { name: "Conversa sobre esta revisão" });
  const caixa = conversa.getByRole("textbox", { name: "Pergunta à IA" });
  await expect.element(caixa).toHaveValue("Rascunho da conversa livre");
  await conversa.getByRole("button", { name: "Conversar sobre esta revisão" }).click();
  const fichas = conversa.getByRole("region", { name: "Vai junto com a pergunta" });
  await expect.element(fichas.getByText("PPC de teste", { exact: true })).toBeVisible();
  // O que estava escrito vai junto.
  await expect.element(caixa).toHaveValue("Rascunho da conversa livre");
  await expect.element(conversa.getByRole("button", { name: "Conversar sobre esta revisão" })).not.toBeInTheDocument();
  await caixa.fill("");

  // Abrir uma pendência leva a caixa ao rascunho da conversa dela, com o PPC e a pendência.
  await fichas.getByRole("button", { name: "Tirar o PPC do contexto" }).click();
  const linhas = pendencias.element().querySelectorAll<HTMLElement>("li[data-chave] button[data-cabecalho]");
  linhas[0]!.click();
  await expect.element(fichas.getByText(/^Pendência: /)).toBeVisible();
  await expect.element(fichas.getByText("PPC de teste", { exact: true })).toBeVisible();
  const daPrimeira = app.contexto.painel.obter().conversa.origem?.chave;
  expect(daPrimeira).toMatch(/#/);
  // Outra pendência: a conversa dela, outra origem.
  const primeira = fichas.getByText(/^Pendência: /).element().textContent;
  linhas[1]!.click();
  await expect.element(fichas.getByText(/^Pendência: /)).not.toHaveTextContent(primeira!);
  expect(app.contexto.painel.obter().conversa.origem?.chave).not.toBe(daPrimeira);

  // O rascunho escrito numa pendência não se perde ao abrir outra: a caixa oferece a dela.
  await caixa.fill("Sobre esta, o que falta?");
  linhas[0]!.click();
  await expect.element(conversa.getByRole("button", { name: "Conversar sobre esta pendência" })).toBeVisible();
  await expect.element(caixa).toHaveValue("Sobre esta, o que falta?");
  await conversa.getByRole("button", { name: "Conversar sobre esta pendência" }).click();
  await expect.element(caixa).toHaveValue("Sobre esta, o que falta?");
  expect(app.contexto.painel.obter().conversa.origem?.chave).toBe(daPrimeira);

  // A conversa que a pessoa troca no painel não é puxada de volta ao abrir outra pendência.
  app.contexto.painel.novaConversa();
  linhas[1]!.click();
  await expect.element(conversa.getByRole("button", { name: "Conversar sobre esta pendência" })).toBeVisible();
  await expect.element(fichas).not.toBeInTheDocument();

  // "Conversas desta revisão", recolhida acima da caixa, tem a "Nova conversa sobre esta revisão".
  await conversa.getByText("Conversas desta revisão").click();
  await conversa.getByRole("button", { name: "Nova conversa sobre esta revisão" }).click();
  await expect.element(fichas.getByText("PPC de teste", { exact: true })).toBeVisible();
  expect(app.contexto.painel.obter().conversa.origem?.chave).toMatch(/~/);
  // A escolha da pessoa, com uma pendência aberta, fica: a caixa não oferece a da pendência.
  await expect
    .element(conversa.getByRole("button", { name: "Conversar sobre esta pendência" }))
    .not.toBeInTheDocument();

  // Ir a outra tela (o aviso do sistema, um link na tela) desliga o modo antes.
  await app.roteador.navigate({ to: "/" });
  await expect.poll(() => compacta).toHaveBeenLastCalledWith(false);
  expect(app.contexto.janela.obter().ligada).toBe(false);
  await expect.element(page.getByRole("navigation", { name: "Lugares do app" })).toBeVisible();
});

it("ao entrar, o rascunho de 'Nova conversa' que a pessoa deixou no painel fica, mesmo vazio: a caixa oferece a da revisão", async () => {
  ponteComJanela(servidor);
  await using app = await montarComRevisao(servidor);
  app.contexto.painel.novaConversa();
  await paraAColuna(app);
  const conversa = page.getByRole("region", { name: "Conversa sobre esta revisão" });
  await expect.element(conversa.getByRole("button", { name: "Conversar sobre esta revisão" })).toBeVisible();
  expect(app.contexto.painel.obter().conversa).toMatchObject({ livre: true, fichas: [] });
});
