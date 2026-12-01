/**
 * A revisão na janela compacta, ao lado do Word, no Chromium conectado ao `apps/server` de verdade
 * (`test/servidor-teste.ts`) e com a ponte do desktop simulada: "Acompanhar no Word" abre a cópia comentada
 * e liga o modo; a moldura compacta (título, alfinete, ⤢), a dica, o filtro por gravidade, "Feito", a
 * norma no painel que cobre a coluna e volta, o salvamento conferido sem IA ("Resolvido ao salvar"), a
 * caixa curta da conversa com a resposta na coluna, e ⤢ de volta ao app inteiro. O desktop que recusa ligar
 * o modo, e Voltar no histórico, que o desliga. A página que abre com `compacto=1` sem a janela compacta
 * (recarregada) volta à tela inteira; sem o desktop, não há modo. As conversas na coluna estão em
 * `compacta-conversa.browser.test.tsx`.
 */
import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { iniciarServidorTeste, montarApp, painelAoLado, salvarNoWord, semIngles } from "../../../test/navegador.tsx";
import { escolherOPpc, montarComRevisao, paraAColuna, ponteComJanela } from "./apoio-navegador.ts";

const servidor = await iniciarServidorTeste({ atrasoLogin: 120 });

it("Acompanhar no Word: a coluna ao lado do Word, com a lista, o salvamento, a conversa e ⤢", async () => {
  const abrirDocumento = vi.fn(async (_caminho: string) => {});
  const { compacta, naFrente } = ponteComJanela(servidor, { plataforma: "win32", abrirDocumento });
  await using app = await montarComRevisao(servidor);

  // "Acompanhar no Word": a cópia comentada abre no Word, e a janela vira a coluna.
  await paraAColuna(app);
  expect(compacta).toHaveBeenCalledWith(true);
  expect(abrirDocumento).toHaveBeenCalledTimes(1);
  const copia = abrirDocumento.mock.calls[0]![0];

  // A moldura compacta: só o título, o alfinete e ⤢, com o lugar dos botões do Windows à direita.
  const barra = page.getByRole("banner");
  await expect.element(barra.getByText("Acompanhando o PPC")).toBeVisible();
  expect(barra.element().getAttribute("data-botoes")).toBe("overlay");
  await expect.element(page.getByRole("navigation", { name: "Lugares do app" })).not.toBeInTheDocument();
  const alfinete = page.getByRole("button", { name: "Sempre por cima" });
  await expect.element(alfinete).toHaveAttribute("aria-pressed", "true");
  await alfinete.click();
  await expect.element(alfinete).toHaveAttribute("aria-pressed", "false");
  expect(naFrente).toHaveBeenLastCalledWith(false);

  // A dica, com o atalho do Windows, e o que a coluna mostra.
  await expect.element(page.getByText(/^Deixe o Word à esquerda \(⊞\+←\)/)).toBeVisible();
  await page.getByRole("button", { name: "Entendi" }).click();
  await expect.element(page.getByText(/^Deixe o Word à esquerda/)).not.toBeInTheDocument();
  await expect.element(page.getByText("Salve no Word para conferir.")).toBeVisible();
  // A coluna não rola para o lado.
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(380);

  // O filtro por gravidade: só as de corrigir, depois todas.
  const pendencias = page.getByRole("list", { name: "Pendências" });
  const linhas = () => [...pendencias.element().querySelectorAll("li[data-chave]")];
  const todas = linhas().length;
  expect(todas).toBeGreaterThan(1);
  // O glifo é só visual; a contagem é a das linhas que o filtro mostra.
  const corrigir = page.getByRole("button", { name: /^Corrigir \d+$/ });
  await corrigir.click();
  await expect.poll(() => linhas().length).toBeLessThan(todas);
  expect(linhas().every((li) => li.textContent?.includes("Corrigir"))).toBe(true);
  expect(corrigir.element().textContent).toBe(`●Corrigir ${linhas().length}`);
  expect(linhas()[0]!.querySelector("button")!.getAttribute("aria-keyshortcuts")).toBe("F");
  await page.getByRole("button", { name: /^Tudo/ }).click();
  await expect.poll(linhas).toHaveLength(todas);

  // Uma pendência aberta: o trecho, "Feito" e a norma, que abre no painel por cima da coluna, com "Voltar".
  const aee = pendencias.getByRole("button", { name: /O AEE aparece como componente/ });
  await aee.click();
  const aberta = pendencias.getByRole("region", { name: /O AEE aparece como componente/ });
  await expect.element(aberta.getByRole("button", { name: "Copiar trecho" })).toBeVisible();
  // "Feito" fecha a linha, que fica marcada.
  await aberta.getByRole("button", { name: "Feito" }).click();
  await expect.element(aee.getByText("Feito")).toBeVisible();
  await aee.click();
  await aberta.getByRole("button", { name: "Desfazer" }).click();
  await expect.element(aberta.getByRole("button", { name: "Feito" })).toBeVisible();
  // Uma norma só, a da nota técnica: o botão a abre direto, sem o menu de "Normas".
  await aberta.getByRole("button", { name: "Norma", exact: true }).click();
  const painel = painelAoLado();
  await expect.element(painel).toBeVisible();
  // O painel cobre a coluna: a lista embaixo sai do teclado e do leitor de tela, e a barra cabe na coluna.
  expect(document.querySelector("main")!.inert).toBe(true);
  const barraDoPainel = painel.element().querySelector("header")!;
  expect(barraDoPainel.scrollWidth).toBeLessThanOrEqual(barraDoPainel.clientWidth);
  await page.viewport(320, 760);
  await expect.poll(() => barraDoPainel.clientWidth).toBeLessThanOrEqual(320);
  expect(barraDoPainel.scrollWidth).toBeLessThanOrEqual(barraDoPainel.clientWidth);
  await page.viewport(380, 760);
  await painel.getByRole("button", { name: "Voltar", exact: true }).click();
  await expect.element(painel).not.toBeInTheDocument();
  expect(document.querySelector("main")!.inert).toBe(false);
  await expect.element(aberta).toBeVisible();

  // O Word salva a versão corrigida, e a pessoa volta à janela: a coluna diz que conferiu sem IA, e a pendência
  // saiu resolvida. Pela volta à janela, que confere na hora; o vigia do servidor, que espera 2 s sem mudança na
  // pasta, está em `acompanhar.browser.test.tsx`.
  await salvarNoWord(servidor.ppcSalvo, copia);
  window.dispatchEvent(new Event("focus"));
  const conferencia = page.getByRole("region", { name: "Conferência ao salvar" }).getByRole("status");
  // Uma linha por parágrafo: o leitor de tela não as junta numa palavra só.
  await expect
    .poll(() => [...conferencia.element().querySelectorAll("p")].map((p) => p.textContent))
    .toEqual([
      expect.stringMatching(/^Salvo às \d{2}:\d{2} · conferido sem IA$/),
      expect.stringMatching(/^1 ponto resolvido/),
    ]);
  await expect.element(aee.getByText("Resolvido ao salvar")).toBeVisible();
  semIngles();

  // A caixa curta pergunta com o PPC e a pendência aberta; a resposta abre na coluna, e "Voltar" volta à lista.
  await aee.click();
  await aee.click();
  const conversa = page.getByRole("region", { name: "Conversa sobre esta revisão" });
  const fichas = conversa.getByRole("region", { name: "Vai junto com a pergunta" });
  await expect.element(fichas.getByText("PPC de teste", { exact: true })).toBeVisible();
  await expect.element(fichas.getByText(/^Pendência: O AEE aparece como componente/)).toBeVisible();
  await conversa.getByRole("textbox", { name: "Pergunta à IA" }).fill("O que falta no AEE?");
  await userEvent.keyboard("{Enter}");
  const mensagens = painel.getByRole("log", { name: "Mensagens" });
  await expect.element(mensagens.getByText("O que falta no AEE?")).toBeVisible();
  await mensagens.getByRole("button", { name: "Permitir" }).click();
  await expect.element(mensagens.getByRole("button", { name: "Res. CNE/CP nº 1/2021" })).toBeVisible();
  await painel.getByRole("button", { name: "Voltar", exact: true }).click();
  await expect.element(pendencias).toBeVisible();

  // ⤢: a janela volta ao tamanho de antes, e a revisão, à tela inteira.
  await page.getByRole("button", { name: "Voltar ao app inteiro" }).click();
  await expect.poll(() => compacta).toHaveBeenLastCalledWith(false);
  await page.viewport(1280, 900);
  await expect.poll(() => app.roteador.state.location.search).not.toHaveProperty("compacto");
  await expect.element(page.getByRole("heading", { name: "Revisar um PPC" })).toBeVisible();
  await expect.element(page.getByRole("navigation", { name: "Lugares do app" })).toBeVisible();
  // Já acompanhando, "Acompanhar no Word" abre o mesmo arquivo e volta à coluna, sem outra cópia.
  abrirDocumento.mockClear();
  await paraAColuna(app);
  expect(abrirDocumento).toHaveBeenCalledWith(copia);
  await expect.element(page.getByText(/^Deixe o Word à esquerda: /)).not.toBeInTheDocument();
  await expect.element(page.getByText(/^Deixe o Word à esquerda \(⊞\+←\)/)).toBeVisible();
  await page.getByRole("button", { name: "Voltar ao app inteiro" }).click();
});

it("a janela que não sai da tela cheia: o modo não liga e avisa; Voltar no histórico sai da revisão e do modo", async () => {
  const { compacta } = ponteComJanela(servidor, { liga: false });
  await page.viewport(1280, 900);
  await using app = await montarApp(servidor, "/");
  await app.roteador.navigate({ to: "/revisao-ppc" });
  await escolherOPpc(app.contexto.revisao);
  const acompanhar = page.getByRole("button", { name: "Corrigir no Word" });

  await acompanhar.click();
  await expect.element(page.getByRole("alert").getByText(/^A janela não virou a coluna/)).toBeVisible();
  expect(compacta).toHaveBeenCalledWith(true);
  expect(app.roteador.state.location.search).not.toHaveProperty("compacto");
  await expect.element(page.getByRole("button", { name: "Voltar ao app inteiro" })).not.toBeInTheDocument();

  // Agora a janela sai da tela cheia a tempo; o `compacto=1` troca a entrada do histórico, sem outra.
  compacta.mockImplementation(async (ligar) => ligar);
  const entradas = app.roteador.history.length;
  await acompanhar.click();
  await expect.poll(() => app.roteador.state.location.search).toMatchObject({ compacto: 1 });
  await expect.element(page.getByText(/^A janela não virou a coluna/)).not.toBeInTheDocument();
  expect(app.roteador.history.length).toBe(entradas);

  // Voltar leva à entrada de antes da revisão aberta (a de escolher o PPC): o modo desliga, a janela volta ao
  // normal, e a revisão deixada não volta à URL (o modo desliga antes de a tela ver a entrada nova).
  app.roteador.history.back();
  await expect.poll(() => compacta).toHaveBeenLastCalledWith(false);
  expect(app.contexto.janela.obter().ligada).toBe(false);
  await expect.element(page.getByRole("navigation", { name: "Lugares do app" })).toBeVisible();
  await expect.element(page.getByRole("button", { name: "Escolher o PPC" })).toBeVisible();
  expect(app.roteador.state.location.href).toBe("/revisao-ppc");
});

it("a página recarregada com compacto=1, sem a janela compacta, volta à tela inteira", async () => {
  const { compacta } = ponteComJanela(servidor);
  await page.viewport(1280, 900);
  // Uma revisão que existe, aberta direto pela rota lembrada com `compacto=1`.
  let id: string | undefined;
  {
    await using app = await montarApp(servidor, "/");
    id = await app.contexto.revisao.revisar(servidor.ppc);
  }
  expect(id).toBeTypeOf("string");
  await using app = await montarApp(servidor, `/revisao-ppc?id=${id}&compacto=1`);
  await expect.poll(() => app.roteador.state.location.search).toEqual({ id });
  await expect.element(page.getByRole("heading", { name: "Revisar um PPC" })).toBeVisible();
  await expect.element(page.getByRole("button", { name: "Voltar ao app inteiro" })).not.toBeInTheDocument();
  expect(compacta).not.toHaveBeenCalled();
});

it("no navegador, sem o desktop, não há modo compacto", async () => {
  await using app = await montarApp(servidor, "/revisao-ppc");
  expect(app.contexto.janela.disponivel).toBe(false);
  expect(await app.contexto.janela.ligar("Acompanhando o PPC", () => true)).toBe("recusada");
  expect(app.contexto.janela.obter().ligada).toBe(false);
});
