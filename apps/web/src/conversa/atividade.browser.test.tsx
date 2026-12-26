/**
 * O que a IA está fazendo, no fim da conversa, no Chromium com o app conectado ao `apps/server` de teste: a
 * Dupla IF em cada estado, na tela cheia e na conversa ao lado, claro e escuro; o que a tira da tela; e a
 * pessoa que pediu menos movimento ou desligou o personagem.
 */
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { afterEach, expect, it } from "vite-plus/test";
import { type Locator, page, userEvent } from "vite-plus/test/browser";
import {
  abrirConfiguracoes,
  capturar,
  fakeTimers,
  iniciarServidorTeste,
  montarApp,
  painelAoLado,
  reduzirMovimento,
  semIngles,
} from "../../test/navegador.tsx";
import { aplicar, concluida, iniciada, pedido, turno } from "../../test/turno.ts";
import { CHAVE_PERSONAGEM } from "../personagem.ts";
import { AtividadeDaIa } from "./AtividadeDaIa.tsx";
import type { Acao } from "./estado.ts";

const servidor = await iniciarServidorTeste();
const NORMA = `/explorar/ver?link=${encodeURIComponent("ifpr://norma/br/cne-cp/res/2026/2")}`;

const mensagens = (onde: Pick<Locator, "getByRole"> = page) => onde.getByRole("log", { name: "Mensagens" });
const figura = () => document.querySelector("[data-dupla-if]");
const estadoDaFigura = () => figura()?.getAttribute("data-dupla-if");
const anuncio = () => mensagens().getByRole("status");
const movimentos = () =>
  document.getAnimations().filter((a) => {
    const alvo = a.effect instanceof KeyframeEffect ? a.effect.target : null;
    return alvo?.closest(".dupla-if, .dupla-if-saindo") != null;
  });

async function perguntar(texto: string) {
  await page.getByRole("textbox", { name: "O que você precisa hoje?" }).fill(texto);
  await userEvent.keyboard("{Enter}");
  await expect.element(mensagens().getByText(texto)).toBeVisible();
}

/** Abre a conversa ao lado do documento e pergunta nela. */
async function perguntarAoLado(texto: string) {
  await expect.element(page.getByRole("document", { name: "Texto da norma" })).toBeVisible();
  await userEvent.keyboard("{Control>}j{/Control}");
  const painel = painelAoLado();
  await painel.getByRole("textbox", { name: "Pergunta à IA" }).fill(texto);
  await userEvent.keyboard("{Enter}");
  return painel;
}

/** O elemento que rola em volta de `elemento`. */
function rolagemDe(elemento: Element): Element {
  let atual: Element | null = elemento;
  while (atual !== null && !/auto|scroll/.test(getComputedStyle(atual).overflowY)) atual = atual.parentElement;
  if (atual === null) throw new Error("nada rola em volta das mensagens");
  return atual;
}

/** A tela nos dois temas, para a revisão visual. */
async function capturarTemas(nome: string) {
  await capturar(`${nome}-claro`);
  document.documentElement.classList.add("dark");
  await capturar(`${nome}-escuro`);
  document.documentElement.classList.remove("dark");
}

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

it("a resposta que chega: a figura comemora e sai; a conversa reaberta não comemora", async () => {
  await page.viewport(1100, 760);
  await using app = await montarApp(servidor);
  await perguntar("Quais são as diretrizes da EPT?");
  await expect.poll(estadoDaFigura).toBe("pronta");
  await capturarTemas("dupla-pronta");
  expect(document.querySelector("[data-atividade]")).toBeNull();
  await expect.poll(figura).toBeNull();
  await expect.element(anuncio()).toHaveTextContent("");

  const { id } = app.roteador.state.location.search as { readonly id: string };
  await app.roteador.navigate({ to: "/" });
  await expect.element(page.getByRole("textbox", { name: "O que você precisa hoje?" })).toBeVisible();
  const vistas: Array<string> = [];
  const observador = new MutationObserver(() => {
    const visto = estadoDaFigura();
    if (visto != null) vistas.push(visto);
  });
  observador.observe(document.body, { childList: true, subtree: true });
  await app.roteador.navigate({ to: "/conversa", search: { id } });
  await expect.element(mensagens().getByRole("button", { name: "Res. CNE/CP nº 1/2021" })).toBeVisible();
  observador.disconnect();
  expect(vistas).toEqual([]);
});

it("cada passo fica 1,2 s à vista, também a consulta que a base responde na hora; a permissão não espera", () => {
  using relogio = fakeTimers();
  const elemento = document.body.appendChild(document.createElement("div"));
  const raiz = createRoot(elemento);
  let estado = turno();
  const chega = (...acoes: ReadonlyArray<Acao>) => {
    estado = aplicar(estado, ...acoes);
    flushSync(() => raiz.render(<AtividadeDaIa estado={estado} estreita={false} />));
    return estadoDaFigura();
  };
  const passar = (ms: number) => {
    flushSync(() => relogio.avancar(ms));
    return estadoDaFigura();
  };
  try {
    expect(chega()).toBe("pensando");
    passar(5000);
    expect(chega(iniciada("t1"), concluida("t1"))).toBe("consultando");
    expect(passar(1199)).toBe("consultando");
    expect(passar(1)).toBe("pensando");
    // A consulta seguinte espera o "Pensando…", que mal apareceu.
    passar(100);
    expect(chega(iniciada("t2"), concluida("t2"))).toBe("pensando");
    expect(passar(1099)).toBe("pensando");
    expect(passar(1)).toBe("consultando");
    expect(chega(pedido)).toBe("permissao");
  } finally {
    flushSync(() => raiz.unmount());
    elemento.remove();
  }
});

it.each(["pausa na consulta", "pausa depois da consulta"])(
  "%s: as duas letras nunca param ao mesmo tempo",
  async (pausa) => {
    await page.viewport(1100, 760);
    await using _app = await montarApp(servidor);
    await perguntar(`Faça uma ${pausa}`);
    await expect.element(mensagens().getByText("Detalhes técnicos · 1 consulta")).toBeVisible();
    await expect.poll(estadoDaFigura).toBe(pausa === "pausa na consulta" ? "consultando" : "pensando");
    const letras = [...document.querySelectorAll(".dupla-if .letra-i > .tinta, .dupla-if .letra-f > .tinta")];
    expect(letras).toHaveLength(2);
    // Quadro a quadro, sem o relógio: quanto anda a letra que mais anda.
    const animacoes = movimentos();
    const posicoes = (ms: number) => {
      for (const animacao of animacoes) animacao.currentTime = ms;
      return letras.map((letra) => letra.getBoundingClientRect());
    };
    for (const animacao of animacoes) animacao.pause();
    const passos = Array.from({ length: 150 }, (_, i) => {
      const [antes, depois] = [posicoes(5000 + i * 16), posicoes(5016 + i * 16)];
      return Math.max(
        ...antes.map((r, k) => Math.max(Math.abs(r.left - depois[k]!.left), Math.abs(r.right - depois[k]!.right))),
      );
    });
    expect(Math.min(...passos)).toBeGreaterThan(0.02);
  },
);

it("na conversa ao lado, a resposta que chega também comemora", async () => {
  await page.viewport(1440, 900);
  await using _app = await montarApp(servidor, NORMA);
  await perguntarAoLado("Quais são as diretrizes da EPT?");
  await expect.poll(estadoDaFigura).toBe("pronta");
  await capturarTemas("dupla-pronta-ao-lado");
  await expect.poll(figura).toBeNull();
});

it("o turno que se fecha não tira a pessoa de onde ela lê", async () => {
  // Baixa, para a resposta não caber na janela.
  await page.viewport(1100, 420);
  await using _app = await montarApp(servidor);
  await perguntar("Faça uma pausa antes do fim");
  await expect.element(mensagens().getByRole("button", { name: "Res. CNE/CP nº 1/2021" })).toBeVisible();
  await expect.poll(() => mensagens().element().querySelector(".cursor-resposta")).toBeNull();
  const rolagem = rolagemDe(mensagens().element());
  expect(rolagem.scrollTop).toBeGreaterThan(0);
  rolagem.scrollTop = 0;
  await expect.poll(estadoDaFigura).toBe("pronta");
  await expect.poll(figura).toBeNull();
  expect(rolagem.scrollTop).toBe(0);
});

it("interrompida ou no limite da assinatura, a conversa fica sem figura", async () => {
  await page.viewport(1100, 760);
  await using app = await montarApp(servidor);
  await perguntar("Quero uma resposta que demora");
  await expect.poll(estadoDaFigura).toBe("escrevendo");
  await page.getByRole("button", { name: "Interromper" }).click();
  await expect.element(mensagens().getByText("Resposta interrompida.")).toBeVisible();
  expect(figura()).toBeNull();

  await app.roteador.navigate({ to: "/" });
  await perguntar("Bati no limite de uso");
  await expect.element(mensagens().getByRole("alert")).toBeVisible();
  expect(figura()).toBeNull();
});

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
