/**
 * O painel do app completo no Chromium, com o app inteiro conectado ao `apps/server` de verdade: abrir ao
 * lado no Explorar (⌥-clique, ⇧↵ na paleta, "Abrir ao lado"), a sobreposição abaixo do limiar com Esc, o
 * clique fora e "Prender ao lado", o teclado (a paleta, a busca no texto, a alça e as abas), o erro de
 * uma tela com o painel aberto, os documentos marcados e a conversa usando o painel do app (trocar de
 * conversa não o fecha; a aba Pasta).
 */
import { afterEach, beforeAll, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import type { ServidorTeste } from "../../vite.config.ts";
import { achadosDaTela, iniciarServidorTeste, montarApp } from "../../test/navegador.tsx";
import { NO_MAC } from "../lib/teclado.ts";

// Uma tela que quebra quando o teste pede: o "Catálogo de tarefas" usa o catálogo.
const falha = vi.hoisted(() => ({ ligada: false }));
vi.mock("../tarefas/catalogo.ts", async (original) => {
  const modulo = await original<typeof import("../tarefas/catalogo.ts")>();
  return {
    ...modulo,
    useCatalogo: () => {
      if (falha.ligada) throw new Error("falha de teste na tela");
      return modulo.useCatalogo();
    },
  };
});

let servidor: ServidorTeste;

beforeAll(async () => {
  servidor = await iniciarServidorTeste();
});

afterEach(() => {
  falha.ligada = false;
});

function semIngles() {
  expect(achadosDaTela()).toEqual([]);
}

const painelAoLado = () => page.getByRole("complementary", { name: "Painel ao lado" });
const linhaDaNorma = (nome: string) => page.getByRole("main").getByRole("link", { name: nome, exact: true });
const larguraDaTela = () => page.getByRole("main").element().getBoundingClientRect().width;
/** O botão ◨ do cabeçalho do app, o único jeito de fechar o painel fora da janela compacta. */
const botaoDoPainel = () => page.getByRole("banner").getByRole("button", { name: "Painel ao lado" });

/** As abas do painel e as ferramentas do Ler na mesma fileira, sem o ✕ (o painel fecha pelo cabeçalho). */
function umaFileira() {
  const painel = painelAoLado();
  const abas = painel.getByRole("tablist", { name: "Abas do painel" }).element().getBoundingClientRect();
  const telaCheia = painel.getByRole("button", { name: "Abrir em tela cheia" }).element().getBoundingClientRect();
  expect(Math.abs(abas.top + abas.height / 2 - (telaCheia.top + telaCheia.height / 2))).toBeLessThan(4);
  expect(painel.getByRole("button", { name: "Fechar o painel" }).query()).toBeNull();
}

it("Explorar: ⌥-clique abre ao lado e a tela fica; o clique, ⇧↵ e “Abrir ao lado” trocam de lugar", async () => {
  await page.viewport(1600, 900);
  await using app = await montarApp(servidor, "/explorar/normas");
  const linha = linhaDaNorma("Resolução CNE/CP nº 2/2026");
  await expect.element(linha).toBeVisible();

  // ⌥-clique (Alt+clique): a norma no painel, e a lista continua na tela.
  await linha.click({ modifiers: ["Alt"] });
  const painel = painelAoLado();
  await expect.element(painel.getByRole("heading", { level: 2, name: "Resolução CNE/CP nº 2/2026" })).toBeVisible();
  expect(app.roteador.state.location.pathname).toBe("/explorar/normas");
  // com espaço, o painel é coluna, ao lado da tela
  expect(painel.element().closest("[data-painel-app]")?.hasAttribute("data-sobreposto")).toBe(false);
  umaFileira();
  // com um documento só, o título dele basta: sem a fileira de abas dos documentos
  expect(painel.getByRole("navigation", { name: "Documentos abertos" }).query()).toBeNull();
  semIngles();

  // O clique simples abre na tela, como sempre no Explorar.
  await linhaDaNorma("Resolução CNE/CP nº 1/2021").click();
  await expect.poll(() => app.roteador.state.location.pathname).toBe("/explorar/ver");
  expect(app.roteador.state.location.search).toMatchObject({ link: "ifpr://norma/br/cne-cp/res/2021/1" });

  // "Abrir ao lado" leva a página ao painel.
  await page.getByRole("button", { name: "Abrir ao lado" }).click();
  await expect.element(painel.getByRole("heading", { level: 2, name: "Resolução CNE/CP nº 1/2021" })).toBeVisible();

  // Na paleta do Explorar, ↵ abre na tela, e ⇧↵, ao lado; a linha diz qual é qual.
  await botaoDoPainel().click();
  await expect.element(painel).not.toBeInTheDocument();
  await userEvent.keyboard("{Control>}k{/Control}");
  await page.getByRole("combobox", { name: "Buscar ou ir para…" }).fill("Res. CNE/CP 1/2021, art. 20");
  const dialogo = page.getByRole("dialog", { name: "Buscar ou ir para…" });
  await expect.element(dialogo.getByRole("option").first()).toHaveAttribute("aria-selected", "true");
  await expect.element(dialogo.getByText("↵ abre na tela · ⇧↵ ao lado")).toBeVisible();
  semIngles();
  await userEvent.keyboard("{Shift>}{Enter}{/Shift}");
  await expect.element(dialogo).not.toBeInTheDocument();
  await expect.element(painel.getByRole("heading", { level: 2, name: "Resolução CNE/CP nº 1/2021" })).toBeVisible();
  expect(app.roteador.state.location.search).toMatchObject({ link: "ifpr://norma/br/cne-cp/res/2021/1" });

  // ⌘\ (Ctrl+\) esconde e mostra o painel, no mesmo documento.
  await userEvent.keyboard("{Control>}\\{/Control}");
  await expect.element(painel).not.toBeInTheDocument();
  await userEvent.keyboard("{Control>}\\{/Control}");
  await expect.element(painel.getByRole("heading", { level: 2, name: "Resolução CNE/CP nº 1/2021" })).toBeVisible();
});

it("tela estreita: o painel vem por cima; Esc e o clique fora o recolhem, e “Prender ao lado” o fixa como coluna", async () => {
  // O notebook de 1366 × 768 com o Windows em 125%.
  await page.viewport(1093, 614);
  {
    // "Prender ao lado" fica nas preferências do servidor, com o painel (a continuidade).
    await using _app = await montarApp(servidor, "/explorar/normas", { continuidade: true });
    const linha = linhaDaNorma("Resolução CNE/CP nº 2/2026");
    await expect.element(linha).toBeVisible();
    const larguraSemPainel = larguraDaTela();

    await linha.click({ modifiers: ["Alt"] });
    const painel = painelAoLado();
    await expect.element(painel.getByRole("heading", { level: 2, name: "Resolução CNE/CP nº 2/2026" })).toBeVisible();
    // por cima: a tela não se espreme
    expect(painel.element().closest("[data-painel-app]")?.hasAttribute("data-sobreposto")).toBe(true);
    expect(larguraDaTela()).toBe(larguraSemPainel);
    // o foco foi ao painel, sem prendê-lo (sem `aria-modal`)
    expect(painel.element().contains(document.activeElement)).toBe(true);
    expect(document.querySelector('[aria-modal="true"]')).toBeNull();
    // na largura mínima (26rem), com "Prender ao lado", ainda uma fileira só
    expect(painel.element().getBoundingClientRect().width).toBeLessThanOrEqual(420);
    umaFileira();
    semIngles();

    // Esc recolhe, e o foco volta ao link de onde o painel saiu.
    await userEvent.keyboard("{Escape}");
    await expect.element(painel).not.toBeInTheDocument();
    await expect.element(linha).toHaveFocus();

    // Reaberto (⌘\), um clique fora o recolhe, sem perder o documento.
    await userEvent.keyboard("{Control>}\\{/Control}");
    await expect.element(painel.getByRole("heading", { level: 2, name: "Resolução CNE/CP nº 2/2026" })).toBeVisible();
    await page.getByRole("region", { name: "As normas no tempo" }).click({ position: { x: 4, y: 4 } });
    await expect.element(painel).not.toBeInTheDocument();

    // "Prender ao lado": vira coluna, a tela cede espaço, e a escolha fica lembrada.
    await userEvent.keyboard("{Control>}\\{/Control}");
    const prender = painel.getByRole("button", { name: "Prender ao lado" });
    await expect.element(prender).toHaveAttribute("aria-pressed", "false");
    await prender.click();
    await expect.element(prender).toHaveAttribute("aria-pressed", "true");
    expect(painel.element().closest("[data-painel-app]")?.hasAttribute("data-sobreposto")).toBe(false);
    await expect.poll(larguraDaTela).toBeLessThan(larguraSemPainel);
    // presa, um clique fora não a recolhe
    await page.getByRole("region", { name: "As normas no tempo" }).click({ position: { x: 4, y: 4 } });
    await expect.element(painel).toBeVisible();
  }
  // O app reaberto lembra: o painel vem como coluna.
  await using _app = await montarApp(servidor, "/explorar/normas", { continuidade: true });
  await linhaDaNorma("Resolução CNE/CP nº 2/2026").click({ modifiers: ["Alt"] });
  await expect
    .element(painelAoLado().getByRole("button", { name: "Prender ao lado" }))
    .toHaveAttribute("aria-pressed", "true");
  expect(painelAoLado().element().closest("[data-painel-app]")?.hasAttribute("data-sobreposto")).toBe(false);
});

it("tela estreita, pelo teclado e pelo mouse: a paleta, a busca no texto, a alça, as abas e o clique fora", async () => {
  await page.viewport(1093, 614);
  await using app = await montarApp(servidor, "/explorar/normas");
  const linha = linhaDaNorma("Resolução CNE/CP nº 2/2026");
  await expect.element(linha).toBeVisible();
  const painel = painelAoLado();
  const dialogo = page.getByRole("dialog", { name: "Buscar ou ir para…" });
  const campo = page.getByRole("combobox", { name: "Buscar ou ir para…" });

  // Com a paleta aberta, ⌘\ (Ctrl+\) não abre o painel por baixo nem tira o foco dela.
  (linha.element() as HTMLElement).focus();
  await userEvent.keyboard("{Control>}k{/Control}");
  await expect.element(campo).toHaveFocus();
  await userEvent.keyboard("{Control>}\\{/Control}");
  await expect.element(campo).toHaveFocus();
  expect(painel.query()).toBeNull();

  // ⇧↵ abre ao lado; Esc o recolhe, e o foco volta à linha de onde a paleta saiu.
  await campo.fill("Res. CNE/CP 1/2021, art. 20");
  await expect.element(dialogo.getByRole("option").first()).toHaveAttribute("aria-selected", "true");
  await userEvent.keyboard("{Shift>}{Enter}{/Shift}");
  await expect.element(painel.getByRole("heading", { level: 2, name: "Resolução CNE/CP nº 1/2021" })).toBeVisible();
  expect(painel.element().closest("[data-painel-app]")?.hasAttribute("data-sobreposto")).toBe(true);
  await userEvent.keyboard("{Escape}");
  await expect.element(painel).not.toBeInTheDocument();
  await expect.element(linha).toHaveFocus();

  // Fora da janela compacta, o painel não repete a busca do cabeçalho do app; ⇧↵ manda o resultado ao Ler.
  await userEvent.keyboard("{Control>}\\{/Control}");
  await expect.element(painel).toBeVisible();
  expect(painel.getByRole("button", { name: "Buscar ou ir para…" }).query()).toBeNull();
  await page
    .getByRole("banner")
    .getByRole("button", { name: /^Buscar ou ir para/ })
    .click();
  await campo.fill("Res. 2/2026");
  await expect.element(dialogo.getByText("↵ abre na tela · ⇧↵ ao lado")).toBeVisible();
  await userEvent.keyboard("{Shift>}{Enter}{/Shift}");
  await expect.element(painel.getByRole("heading", { level: 2, name: "Resolução CNE/CP nº 2/2026" })).toBeVisible();
  expect(app.roteador.state.location.pathname).toBe("/explorar/normas");

  // O clique que pede o que o painel já mostra não é um clique fora; nem a seleção que começou nele.
  await linha.click({ modifiers: ["Alt"] });
  await expect.element(painel).toBeVisible();
  const fora = page.getByRole("region", { name: "As normas no tempo" }).element();
  painel.element().dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0 }));
  fora.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  await expect.element(painel).toBeVisible();

  // Esc com o foco nos botões da busca no texto fecha a busca; o seguinte, o painel.
  await painel.getByRole("button", { name: "Buscar no texto" }).click();
  await painel.getByRole("searchbox", { name: "Buscar no texto" }).fill("curso");
  await painel.getByRole("button", { name: "Próximo resultado" }).click();
  await userEvent.keyboard("{Escape}");
  await expect.element(painel.getByRole("searchbox", { name: "Buscar no texto" })).not.toBeInTheDocument();
  await expect.element(painel).toBeVisible();
  await userEvent.keyboard("{Escape}");
  await expect.element(painel).not.toBeInTheDocument();

  // Esc na alça da largura também recolhe.
  await userEvent.keyboard("{Control>}\\{/Control}");
  (page.getByRole("separator", { name: "Largura do painel ao lado" }).element() as HTMLElement).focus();
  await userEvent.keyboard("{Escape}");
  await expect.element(painel).not.toBeInTheDocument();

  // As setas andam pelas abas, também ao voltar ao Ler, que não toma o foco delas.
  await userEvent.keyboard("{Control>}\\{/Control}");
  const aba = (nome: string) => painel.getByRole("tab", { name: nome });
  (aba("Ler").element() as HTMLElement).focus();
  for (const nome of ["Conversar", "Pasta", "Ler", "Conversar"]) {
    await userEvent.keyboard("{ArrowRight}");
    await expect.element(aba(nome)).toHaveAttribute("aria-selected", "true");
    await expect.element(aba(nome)).toHaveFocus();
  }
  semIngles();
});

it("o erro de uma tela fica na área dela: o cabeçalho e o painel continuam de pé", async () => {
  await page.viewport(1600, 900);
  await using app = await montarApp(servidor, "/explorar/normas");
  await linhaDaNorma("Resolução CNE/CP nº 2/2026").click({ modifiers: ["Alt"] });
  const painel = painelAoLado();
  await expect.element(painel.getByRole("heading", { level: 2, name: "Resolução CNE/CP nº 2/2026" })).toBeVisible();

  falha.ligada = true;
  await app.roteador.navigate({ to: "/tarefas" });
  const aviso = page.getByRole("main").getByText("Algo deu errado nesta tela");
  await expect.element(aviso).toBeVisible();
  await expect.element(page.getByRole("navigation", { name: "Lugares do app" })).toBeVisible();
  await expect.element(painel.getByRole("heading", { level: 2, name: "Resolução CNE/CP nº 2/2026" })).toBeVisible();
  semIngles();

  // "Tentar de novo" monta a tela outra vez.
  falha.ligada = false;
  await page.getByRole("button", { name: "Tentar de novo" }).click();
  await expect.element(page.getByRole("heading", { level: 1, name: "Catálogo de tarefas" })).toBeVisible();

  // E ir para outra tela tira o erro.
  falha.ligada = true;
  const trilho = page.getByRole("navigation", { name: "Lugares do app" });
  await trilho.getByRole("link", { name: "Início", exact: true }).click();
  await trilho.getByRole("link", { name: "Tarefas", exact: true }).click();
  await expect.element(aviso).toBeVisible();
  falha.ligada = false;
  await trilho.getByRole("link", { name: "Explorar", exact: true }).click();
  await expect.element(aviso).not.toBeInTheDocument();
  await expect.element(painel).toBeVisible();
});

it("documentos abertos e fixados: com mais de um, cada documento vira aba, fixar leva ao início e fechar troca para a vizinha", async () => {
  await page.viewport(1600, 900);
  await using _app = await montarApp(servidor, "/explorar/normas");
  await linhaDaNorma("Resolução CNE/CP nº 2/2026").click({ modifiers: ["Alt"] });
  const painel = painelAoLado();
  await expect.element(painel.getByRole("heading", { level: 2, name: "Resolução CNE/CP nº 2/2026" })).toBeVisible();
  // Um documento só: o título dele basta, sem a fileira das abas; fechá-lo fica nas ferramentas.
  const abas = painel.getByRole("navigation", { name: "Documentos abertos" });
  expect(abas.query()).toBeNull();
  const fecharDocumento = painel.getByRole("button", { name: "Fechar documento" });
  await expect.element(fecharDocumento).toBeVisible();

  // Outra norma no painel: as duas aparecem como abas abertas.
  await linhaDaNorma("Resolução CNE/CP nº 1/2021").click({ modifiers: ["Alt"] });
  await expect.element(painel.getByRole("heading", { level: 2, name: "Resolução CNE/CP nº 1/2021" })).toBeVisible();
  await expect.element(abas.getByRole("listitem")).toHaveLength(2);
  await expect.element(abas.getByRole("button", { name: "Res. CNE/CP 2/2026" })).toBeVisible();
  await expect.element(fecharDocumento).not.toBeInTheDocument();

  // Fixar a segunda norma leva a aba dela para o início, com o ícone de desafixar.
  const fixar = painel.getByRole("button", { name: "Fixar este documento" });
  await expect.element(fixar).toHaveAttribute("aria-pressed", "false");
  await fixar.click();
  await expect.element(fixar).toHaveAttribute("aria-pressed", "true");
  await expect.element(abas.getByRole("listitem").nth(0)).toHaveTextContent("Res. CNE/CP 1/2021");
  await expect.element(abas.getByRole("button", { name: "Desafixar Res. CNE/CP 1/2021" })).toBeVisible();
  semIngles();

  // Um clique na aba da primeira volta a ela.
  await abas.getByRole("button", { name: "Res. CNE/CP 2/2026" }).click();
  await expect.element(painel.getByRole("heading", { level: 2, name: "Resolução CNE/CP nº 2/2026" })).toBeVisible();
  await expect.element(fixar).toHaveAttribute("aria-pressed", "false");

  // Desafixar pela aba mantém o documento aberto, agora com o botão de fechar.
  await abas.getByRole("button", { name: "Desafixar Res. CNE/CP 1/2021" }).click();
  await expect.element(abas.getByRole("listitem")).toHaveLength(2);
  await expect.element(abas.getByRole("button", { name: "Fechar Res. CNE/CP 1/2021" })).toBeVisible();

  // Fechar a aba ativa volta para a outra, e com ela só, a fileira das abas sai.
  await abas.getByRole("button", { name: "Fechar Res. CNE/CP 2/2026" }).click();
  await expect.element(painel.getByRole("heading", { level: 2, name: "Resolução CNE/CP nº 1/2021" })).toBeVisible();
  await expect.element(abas).not.toBeInTheDocument();
  await expect.element(fixar).toHaveAttribute("aria-pressed", "false");

  // E o último sai pelo "Fechar documento" das ferramentas: o painel fica, sem nada para ler.
  await fecharDocumento.click();
  await expect.element(painel.getByText("Nada aberto para ler", { exact: false })).toBeVisible();
  await expect.element(fecharDocumento).not.toBeInTheDocument();
});

it("conversa: os chips abrem no painel do app, que fica aberto ao trocar de conversa; a aba Pasta mostra a da tela", async () => {
  await page.viewport(1600, 900);
  await using app = await montarApp(servidor, "/");
  await page
    .getByRole("textbox", { name: "O que você precisa hoje?" })
    .fill("Abra no leitor o que a DCN pede sobre egressos");
  await page.getByRole("button", { name: "Enviar" }).click();
  const chip = page.getByRole("button", { name: "Res. CNE/CP nº 2/2026, art. 28, XVIII" });
  await chip.click();
  const painel = painelAoLado();
  const norma = () => painel.getByRole("heading", { level: 2, name: "Resolução CNE/CP nº 2/2026" });
  await expect.element(norma()).toBeVisible();
  expect(app.roteador.state.location.pathname).toBe("/conversa");
  const primeira = app.roteador.state.location.search;

  // Outra conversa: o painel é do app e continua aberto, com a mesma norma. Com o painel aberto, a lista
  // "Seus trabalhos" recolheu; ⌘B (Ctrl+B) a abre por cima.
  const trabalhos = page.getByRole("navigation", { name: "Seus trabalhos" });
  await expect.element(trabalhos).not.toBeInTheDocument();
  await userEvent.keyboard(NO_MAC ? "{Meta>}b{/Meta}" : "{Control>}b{/Control}");
  await trabalhos.getByRole("button", { name: "Novo", exact: true }).click();
  await page.getByRole("textbox", { name: "O que você precisa hoje?" }).fill("Quais normas tratam do estágio?");
  await page.getByRole("button", { name: "Enviar" }).click();
  await expect
    .element(page.getByRole("log", { name: "Mensagens" }).getByText("Quais normas tratam do estágio?"))
    .toBeVisible();
  await expect.element(norma()).toBeVisible();

  // "Pasta" abre a aba Pasta, com a pasta da conversa da tela.
  await page.getByRole("button", { name: "Pasta", exact: true }).click();
  const pasta = page.getByRole("tabpanel", { name: "Pasta" });
  await expect.element(pasta.getByText("Documentos › Simplifica IF › Quais normas tratam do estágio")).toBeVisible();
  await expect
    .element(page.getByRole("button", { name: "Pasta", exact: true }))
    .toHaveAttribute("aria-pressed", "true");
  // Na conversa, a tela já tem a caixa dela: a aba Conversar não abre outra caixa ao lado até a pessoa pedir.
  await painel.getByRole("tab", { name: "Conversar" }).click();
  await expect
    .element(painel.getByText(/^Para continuar a conversa aberta na tela, escreva na caixa dela/))
    .toBeVisible();
  expect(painel.getByRole("textbox", { name: "Pergunta à IA" }).query()).toBeNull();
  await painel.getByRole("button", { name: "Nova conversa" }).click();
  await expect.element(painel.getByRole("textbox", { name: "Pergunta à IA" })).toHaveFocus();
  semIngles();
  await page.getByRole("button", { name: "Pasta", exact: true }).click();
  // trocar de conversa pela lista troca a pasta, e o painel fica
  await userEvent.keyboard(NO_MAC ? "{Meta>}b{/Meta}" : "{Control>}b{/Control}");
  await trabalhos.getByRole("link", { name: /Abra no leitor o que a DCN pede/ }).click();
  await expect.poll(() => app.roteador.state.location.search).toEqual(primeira);
  await expect.element(pasta.getByText(/^Documentos › Simplifica IF › Abra no leitor/)).toBeVisible();
  // a aba Ler guardou a norma
  await painel.getByRole("tab", { name: "Ler" }).click();
  await expect.element(norma()).toBeVisible();

  // ⌥-clique no chip abre na página do Explorar.
  await chip.click({ modifiers: ["Alt"] });
  await expect.poll(() => app.roteador.state.location.pathname).toBe("/explorar/ver");
  // fora da conversa, a aba Pasta diz como ver uma
  await painel.getByRole("tab", { name: "Pasta" }).click();
  await expect.element(painel.getByText(/^Abra uma conversa para ver aqui a pasta dela/)).toBeVisible();
  // e a aba Conversar, vazia, é o rascunho de uma conversa ao lado
  await painel.getByRole("tab", { name: "Conversar" }).click();
  await expect.element(painel.getByText(/^Pergunte à IA sem sair da tela/)).toBeVisible();
  semIngles();
});
