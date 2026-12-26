/**
 * A janela das Configurações no Chromium, com o app conectado ao `apps/server` de teste: abre por cima da tela sem
 * trocar o endereço nem perder o que a pessoa digitou, na seção de quem a abriu; fecha com Esc, no X e no clique
 * fora, uma camada por vez, e o foco volta; pergunta antes de descartar o perfil mudado; e a IA conectada nela
 * aparece na tela de trás. O conteúdo das seções fica em `configuracoes.browser.test.tsx`.
 */
import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import {
  abrirConfiguracoes,
  capturar,
  iniciarServidorTeste,
  janelaConfiguracoes,
  montarApp,
  semIngles,
} from "../../test/navegador.tsx";
import { ponteDoServidor } from "../../test/ponte.ts";

const [servidor, semIa] = await Promise.all([
  iniciarServidorTeste(),
  // Nenhuma IA pronta: o Claude Code ausente, o ChatGPT não instalado e o Gemini sem login (que demora, para a
  // janela fechar antes de ele terminar).
  iniciarServidorTeste({ atrasoLogin: 1500, claudeAusente: true }),
]);

const caixa = () => page.getByRole("textbox", { name: "O que você precisa hoje?" });
const botaoDoTrilho = () => page.getByRole("button", { name: "Configurações", exact: true });
const aba = (nome: string) => janelaConfiguracoes().getByRole("tab", { name: nome });

/** Um clique no fundo, fora da janela. */
const clicarFora = () => page.elementLocator(document.body).click({ position: { x: 8, y: 400 } });

it("abre por cima do Início sem trocar o endereço; Esc, o X e o clique fora fecham, e o pedido digitado fica", async () => {
  await page.viewport(1280, 820);
  await using app = await montarApp(servidor);
  await caixa().fill("Quais normas tratam do estágio?");

  await botaoDoTrilho().click();
  await expect.element(janelaConfiguracoes()).toBeVisible();
  await expect.element(aba("Sua IA")).toHaveAttribute("aria-selected", "true");
  expect(app.roteador.state.location.pathname).toBe("/");
  await expect.element(janelaConfiguracoes().getByText("Conectado").first()).toBeVisible();
  semIngles();
  await capturar("configuracoes-sua-ia");
  // Os avisos do sistema só existem no desktop.
  expect(aba("Avisos").query()).toBeNull();
  // As setas andam pelas seções.
  await aba("Sua IA").click();
  await userEvent.keyboard("{ArrowDown}");
  await expect.element(janelaConfiguracoes().getByRole("tabpanel", { name: "Seu perfil" })).toBeVisible();
  // A paleta não abre por cima dela.
  await userEvent.keyboard("{Control>}k{/Control}");
  expect(page.getByRole("dialog", { name: "Buscar ou ir para…" }).query()).toBeNull();

  await userEvent.keyboard("{Escape}");
  await expect.element(janelaConfiguracoes()).not.toBeInTheDocument();
  await expect.element(botaoDoTrilho()).toHaveFocus();
  await expect.element(caixa()).toHaveValue("Quais normas tratam do estágio?");

  // Pelo teclado, da caixa: o foco volta a ela.
  await caixa().click();
  await userEvent.keyboard("{Control>},{/Control}");
  await expect.element(janelaConfiguracoes()).toBeVisible();
  await janelaConfiguracoes().getByRole("button", { name: "Fechar as Configurações" }).click();
  await expect.element(janelaConfiguracoes()).not.toBeInTheDocument();
  await expect.element(caixa()).toHaveFocus();

  await userEvent.keyboard("{Control>},{/Control}");
  await expect.element(janelaConfiguracoes()).toBeVisible();
  await clicarFora();
  await expect.element(janelaConfiguracoes()).not.toBeInTheDocument();
  await expect.element(caixa()).toHaveFocus();
  await expect.element(caixa()).toHaveValue("Quais normas tratam do estágio?");
});

it("no formulário de uma tarefa, o pedido editado fica", async () => {
  await page.viewport(1280, 820);
  await using app = await montarApp(servidor, "/tarefa/conferir-fundamentacao-normativa");
  const pedido = page.getByRole("textbox", { name: "O pedido que vai para a IA" });
  await pedido.fill("Confira só a parte do estágio.");
  await abrirConfiguracoes("Aparência");
  await userEvent.keyboard("{Escape}");
  await expect.element(janelaConfiguracoes()).not.toBeInTheDocument();
  await expect.element(pedido).toHaveValue("Confira só a parte do estágio.");
  expect(app.roteador.state.location.pathname).toBe("/tarefa/conferir-fundamentacao-normativa");
});

it("o que leva a outra tela fecha a janela; com o perfil por salvar, só depois da pergunta", async () => {
  await page.viewport(1280, 820);
  const aviso: { clicar: (rota: string) => void } = { clicar: () => undefined };
  const ponte = ponteDoServidor(servidor);
  ponte.janela = {
    ...ponte.janela,
    aoAbrirRota: (ouvinte) => {
      aviso.clicar = ouvinte;
      return () => undefined;
    },
  };
  await using app = await montarApp(servidor);
  const rota = () => app.roteador.state.location.pathname;

  // O clique num aviso do sistema.
  await abrirConfiguracoes("Aparência");
  aviso.clicar("/ajuda");
  await expect.poll(rota).toBe("/ajuda");
  await expect.element(janelaConfiguracoes()).not.toBeInTheDocument();

  const perfil = await abrirConfiguracoes("Seu perfil");
  const editar = perfil.getByRole("button", { name: "Editar o perfil" });
  if (editar.query() !== null) await editar.click();
  await perfil.getByRole("radio", { name: "Docente" }).click();
  const pergunta = page.getByRole("alertdialog", { name: "Descartar as mudanças do perfil?" });
  aviso.clicar("/tarefas");
  await pergunta.getByRole("button", { name: "Continuar editando" }).click();
  await expect.element(pergunta).not.toBeInTheDocument();
  expect(rota()).toBe("/ajuda");
  await expect.element(perfil.getByRole("radio", { name: "Docente" })).toBeChecked();

  await perfil.getByRole("button", { name: "Rever as boas-vindas" }).click();
  await pergunta.getByRole("button", { name: "Descartar" }).click();
  await expect.poll(rota).toBe("/boas-vindas");
  // "Fechar" volta à tela em que a pessoa estava, sem a janela.
  await page.getByRole("button", { name: "Fechar" }).click();
  await expect.poll(rota).toBe("/ajuda");
  await expect.element(janelaConfiguracoes()).not.toBeInTheDocument();
});

it("o erro de uma seção fica nela: as outras seções e a tela de trás continuam", async () => {
  await page.viewport(1280, 820);
  await using app = await montarApp(servidor);
  await caixa().fill("Quais normas tratam do estágio?");
  await abrirConfiguracoes("Aparência");
  // Uma resposta fora do contrato quebra o desenho da seção.
  const chamar = vi.spyOn(app.contexto.api, "chamar").mockResolvedValue({});
  const registrar = vi.spyOn(console, "error").mockImplementation(() => undefined);
  await aba("Atualizações").click();
  await expect.element(janelaConfiguracoes().getByText("Algo deu errado nesta tela")).toBeVisible();
  chamar.mockRestore();
  registrar.mockRestore();
  await janelaConfiguracoes().getByRole("button", { name: "Tentar de novo" }).click();
  await expect.element(janelaConfiguracoes().getByText("Algo deu errado nesta tela")).not.toBeInTheDocument();
  await userEvent.keyboard("{Escape}");
  await expect.element(caixa()).toHaveValue("Quais normas tratam do estágio?");
});

it("o perfil mudado não se perde: trocar de seção o guarda, e fechar pergunta antes", async () => {
  await page.viewport(1280, 820);
  await using _app = await montarApp(servidor);
  // O convite do Início cai na seção dele.
  await page.getByRole("button", { name: /Preencha seu perfil/ }).click();
  const perfil = janelaConfiguracoes().getByRole("tabpanel", { name: "Seu perfil" });
  await expect.element(perfil).toBeVisible();
  const tecnico = perfil.getByRole("radio", { name: "Técnico-administrativo" });
  await tecnico.click();
  await aba("Aparência").click();
  await expect.element(perfil).not.toBeInTheDocument();
  await aba("Seu perfil").click();
  await expect.element(tecnico).toBeChecked();

  const pergunta = page.getByRole("alertdialog", { name: "Descartar as mudanças do perfil?" });
  await clicarFora();
  await expect.element(pergunta).toBeVisible();
  semIngles();
  await capturar("configuracoes-descartar-perfil");
  // Esc fecha só a pergunta.
  await userEvent.keyboard("{Escape}");
  await expect.element(pergunta).not.toBeInTheDocument();
  await expect.element(tecnico).toBeChecked();

  await userEvent.keyboard("{Escape}");
  await pergunta.getByRole("button", { name: "Descartar" }).click();
  await expect.element(janelaConfiguracoes()).not.toBeInTheDocument();

  // Salvo, fecha sem perguntar, e o Início já mostra o perfil.
  await page.getByRole("button", { name: /Preencha seu perfil/ }).click();
  await expect.element(tecnico).not.toBeChecked();
  await tecnico.click();
  await perfil.getByRole("button", { name: "Salvar o perfil" }).click();
  await expect.element(perfil.getByText("Perfil salvo.")).toBeVisible();
  await userEvent.keyboard("{Escape}");
  await expect.element(janelaConfiguracoes()).not.toBeInTheDocument();
  await expect.element(page.getByRole("button", { name: "Mudar" })).toBeVisible();
});

it("a detecção que falha não desfaz o que a tela de trás já sabia", async () => {
  await page.viewport(1280, 820);
  await using app = await montarApp(servidor);
  await expect.element(page.getByRole("combobox", { name: "IA: Claude" })).toBeVisible();
  const claude = (await abrirConfiguracoes()).getByRole("region", { name: "Claude", exact: true });
  await expect.element(claude.getByText("Conectado")).toBeVisible();
  vi.spyOn(app.contexto.api, "chamar").mockRejectedValueOnce(new Error("a conexão caiu"));
  await claude.getByRole("button", { name: "Detectar Claude de novo" }).click();
  await expect.element(claude.getByRole("alert")).toBeVisible();
  await userEvent.keyboard("{Escape}");
  await expect.element(janelaConfiguracoes()).not.toBeInTheDocument();
  expect(page.getByText("Conecte uma IA para começar").query()).toBeNull();
});

it("a IA conectada nas Configurações vale na tela de trás: o aviso do Início some e a caixa a oferece", async () => {
  await page.viewport(1280, 820);
  await using _app = await montarApp(semIa);
  await caixa().fill("Que campi oferecem o Técnico em Enfermagem?");
  await page.getByRole("button", { name: "Ir para Sua IA" }).click();
  const gemini = janelaConfiguracoes().getByRole("region", { name: "Gemini (Antigravity)" });
  await gemini.getByRole("button", { name: "Entrar" }).click();
  // O login termina no navegador, com a janela já fechada.
  await expect.element(gemini.getByText("Termine o login no navegador")).toBeVisible();
  await userEvent.keyboard("{Escape}");
  await expect.element(janelaConfiguracoes()).not.toBeInTheDocument();
  await expect.element(page.getByText("Conecte uma IA para começar")).toBeVisible();
  // Reaberta antes de o login terminar, o cartão novo também o recebe.
  await abrirConfiguracoes();
  await expect.element(gemini.getByText("Sem login")).toBeVisible();
  await expect.element(gemini.getByText("Conectado")).toBeVisible();
  await userEvent.keyboard("{Escape}");
  await expect.element(page.getByText("Conecte uma IA para começar")).not.toBeInTheDocument();
  await expect.element(page.getByRole("combobox", { name: "IA: Gemini" })).toBeVisible();
  await expect.element(caixa()).toHaveValue("Que campi oferecem o Técnico em Enfermagem?");
});

it("cabe na janela pequena, com o conteúdo rolando dentro dela", async () => {
  await page.viewport(800, 560);
  await using _app = await montarApp(servidor);
  await abrirConfiguracoes("Atualizações");
  const { top, bottom, left, right } = janelaConfiguracoes().element().getBoundingClientRect();
  expect(top).toBeGreaterThanOrEqual(48);
  expect(left).toBeGreaterThanOrEqual(0);
  expect(bottom).toBeLessThanOrEqual(560);
  expect(bottom - top).toBeGreaterThanOrEqual(480);
  expect(right).toBeLessThanOrEqual(800);
  await capturar("configuracoes-janela-pequena");
});
