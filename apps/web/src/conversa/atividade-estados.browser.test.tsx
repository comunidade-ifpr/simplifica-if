/**
 * A Dupla IF em cada estado, no Chromium com o app conectado ao `apps/server` de teste: na tela cheia e na
 * conversa ao lado, claro e escuro; e a pessoa que pediu menos movimento ou desligou o personagem.
 */
import { afterEach, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import {
  abrirConfiguracoes,
  capturar,
  iniciarServidorTeste,
  montarApp,
  reduzirMovimento,
  semIngles,
} from "../../test/navegador.tsx";
import { CHAVE_PERSONAGEM } from "../personagem.ts";
import {
  anuncio,
  capturarTemas,
  estadoDaFigura,
  figura,
  mensagens,
  movimentos,
  NORMA,
  perguntar,
  perguntarAoLado,
} from "./apoio-atividade.ts";

const servidor = await iniciarServidorTeste();

afterEach(async () => {
  window.localStorage.removeItem(CHAVE_PERSONAGEM);
  await reduzirMovimento(false);
});

/** O pedido que deixa a IA de demonstração parada em cada estado, e o que a tela diz nele. */
const ESTADOS = [
  { estado: "consultando", pedido: "Faça uma pausa na consulta", texto: "Buscar norma…" },
  { estado: "pensando", pedido: "Faça uma pausa depois da consulta", texto: "Pensando…" },
  { estado: "escrevendo", pedido: "Quero uma resposta que demora", texto: "Escrevendo a resposta…" },
  { estado: "permissao", pedido: "Escreva o resumo", texto: "Esperando a sua permissão" },
] as const;

it.each(ESTADOS)(
  "$estado: a figura e o texto, na tela cheia e na conversa ao lado",
  async ({ estado, pedido, texto }) => {
    await page.viewport(1100, 760);
    {
      await using _app = await montarApp(servidor);
      await perguntar(pedido);
      await expect.element(mensagens().getByText(texto, { exact: true })).toBeVisible();
      expect(estadoDaFigura()).toBe(estado);
      expect(document.querySelectorAll("[data-dupla-if]")).toHaveLength(1);
      expect(figura()!.getAttribute("aria-hidden")).toBe("true");
      await expect.element(anuncio()).toHaveTextContent("A IA está trabalhando na resposta.");
      semIngles();
      await capturarTemas(`dupla-${estado}`);
    }
    await page.viewport(1440, 900);
    await using _app = await montarApp(servidor, NORMA);
    const painel = await perguntarAoLado(pedido);
    await expect.element(mensagens(painel).getByText(texto, { exact: true })).toBeVisible();
    expect(estadoDaFigura()).toBe(estado);
    semIngles();
    await capturarTemas(`dupla-${estado}-ao-lado`);
  },
);

it("com menos movimento, a figura fica parada e o texto continua", async () => {
  await page.viewport(1100, 760);
  await using _app = await montarApp(servidor);
  await perguntar("Faça uma pausa na consulta");
  await expect.poll(estadoDaFigura).toBe("consultando");
  await expect.poll(() => movimentos().length).toBeGreaterThan(0);
  await reduzirMovimento(true);
  await expect.poll(() => movimentos().length).toBe(0);
  await expect.element(mensagens().getByText("Buscar norma…", { exact: true })).toBeVisible();
  expect(estadoDaFigura()).toBe("consultando");
  await capturar("dupla-movimento-reduzido");
});

it("desligado em Aparência, o personagem não volta, e o texto do que a IA faz continua", async () => {
  await page.viewport(1100, 760);
  const opcao = () => page.getByRole("checkbox", { name: "Mostrar o personagem enquanto a IA trabalha" });
  {
    await using _app = await montarApp(servidor);
    await abrirConfiguracoes("Aparência");
    await expect.element(opcao()).toBeChecked();
    await opcao().click();
    await expect.element(opcao()).not.toBeChecked();
    semIngles();
    await capturar("aparencia-personagem");
  }
  // O app aberto de novo.
  await using _app = await montarApp(servidor);
  await abrirConfiguracoes("Aparência");
  await expect.element(opcao()).not.toBeChecked();
  await userEvent.keyboard("{Escape}");
  await perguntar("Faça uma pausa na consulta");
  await expect.element(mensagens().getByText("Buscar norma…", { exact: true })).toBeVisible();
  expect(figura()).toBeNull();
  // O giro não é outra região viva: o anúncio continua um só.
  await expect.element(anuncio()).toHaveTextContent("A IA está trabalhando na resposta.");
  await capturar("dupla-desligada");
  // Ligado por outra janela, volta na hora.
  window.localStorage.removeItem(CHAVE_PERSONAGEM);
  window.dispatchEvent(new StorageEvent("storage", { key: CHAVE_PERSONAGEM, newValue: null }));
  await expect.poll(estadoDaFigura).toBe("consultando");
});
