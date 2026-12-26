/** Apoio dos testes de navegador da Dupla IF (`atividade*.browser.test.tsx`): as perguntas e o que a tela mostra. */
import { expect } from "vite-plus/test";
import { type Locator, page, userEvent } from "vite-plus/test/browser";
import { capturar, painelAoLado } from "../../test/navegador.tsx";

export const NORMA = `/explorar/ver?link=${encodeURIComponent("ifpr://norma/br/cne-cp/res/2026/2")}`;

export const mensagens = (onde: Pick<Locator, "getByRole"> = page) => onde.getByRole("log", { name: "Mensagens" });
export const figura = () => document.querySelector("[data-dupla-if]");
export const estadoDaFigura = () => figura()?.getAttribute("data-dupla-if");
export const anuncio = () => mensagens().getByRole("status");
export const movimentos = () =>
  document.getAnimations().filter((a) => {
    const alvo = a.effect instanceof KeyframeEffect ? a.effect.target : null;
    return alvo?.closest(".dupla-if, .dupla-if-saindo") != null;
  });

export async function perguntar(texto: string) {
  await page.getByRole("textbox", { name: "O que você precisa hoje?" }).fill(texto);
  await userEvent.keyboard("{Enter}");
  await expect.element(mensagens().getByText(texto)).toBeVisible();
}

/** Abre a conversa ao lado do documento e pergunta nela. */
export async function perguntarAoLado(texto: string) {
  await expect.element(page.getByRole("document", { name: "Texto da norma" })).toBeVisible();
  await userEvent.keyboard("{Control>}j{/Control}");
  const painel = painelAoLado();
  await painel.getByRole("textbox", { name: "Pergunta à IA" }).fill(texto);
  await userEvent.keyboard("{Enter}");
  return painel;
}

/** A tela nos dois temas, para a revisão visual. */
export async function capturarTemas(nome: string) {
  await capturar(`${nome}-claro`);
  document.documentElement.classList.add("dark");
  await capturar(`${nome}-escuro`);
  document.documentElement.classList.remove("dark");
}
