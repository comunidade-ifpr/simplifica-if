/**
 * A Dupla IF ao longo do turno, no Chromium com o app conectado ao `apps/server` de teste: a comemoração, o
 * tempo de cada passo, o movimento das letras e o que a tira da tela. A figura em cada estado está em
 * `atividade-estados.browser.test.tsx`: são dois arquivos para nenhum ser o caminho mais longo da suíte.
 */
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { fakeTimers, iniciarServidorTeste, montarApp } from "../../test/navegador.tsx";
import { aplicar, concluida, iniciada, pedido, turno } from "../../test/turno.ts";
import { AtividadeDaIa } from "./AtividadeDaIa.tsx";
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
import type { Acao } from "./estado.ts";

const servidor = await iniciarServidorTeste();

/** O elemento que rola em volta de `elemento`. */
function rolagemDe(elemento: Element): Element {
  let atual: Element | null = elemento;
  while (atual !== null && !/auto|scroll/.test(getComputedStyle(atual).overflowY)) atual = atual.parentElement;
  if (atual === null) throw new Error("nada rola em volta das mensagens");
  return atual;
}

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
