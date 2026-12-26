/**
 * A moldura do app no Chromium, com o app conectado ao `apps/server` de teste: o Início (pedidos de exemplo,
 * tarefas prontas, sem repetir o trilho nem a lista) e o Catálogo de tarefas, a Ajuda, o cabeçalho como barra
 * de título do desktop (`barra-titulo.ts`: semáforos do macOS, botões do Windows e Linux, tela cheia) e os
 * avisos de conexão, sem inglês nem jargão (M1.14).
 */
import type { JanelaDesktop } from "@simplifica-if/contratos-app/ponte";
import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import {
  abrirConfiguracoes,
  capturar,
  iniciarServidorTeste,
  janelaConfiguracoes,
  listaDeTrabalhos,
  montarApp,
  montarAppComOrigem,
  semIngles,
  simularInstalacaoClaude,
} from "../test/navegador.tsx";
import { ponteDoServidor, ponteTeste } from "../test/ponte.ts";
import { ALTURA_BARRA_TITULO } from "./barra-titulo.ts";

const [servidor, semIa] = await Promise.all([
  iniciarServidorTeste(),
  // Só do teste do aviso: nenhuma IA pronta até o teste atualizar o Claude Code ou conectar outra.
  iniciarServidorTeste({ atrasoLogin: 120, claudeAusente: true }),
]);

const cabecalho = page.getByRole("banner");

/** A ponte do desktop ligada ao servidor, com a janela de `plataforma` e o que o teste sobrescreve nela. */
function desktop(plataforma: string, janela: Partial<JanelaDesktop> = {}) {
  ponteDoServidor(servidor, { janela: { ...ponteTeste().janela, plataforma, ...janela } });
}

it("Início: pedidos de exemplo que preenchem a caixa e tarefas prontas, sem repetir o trilho nem a lista; o Catálogo pelo trilho", async () => {
  await page.viewport(1280, 860);
  await using app = await montarApp(servidor, "/");
  const caixa = page.getByRole("textbox", { name: "O que você precisa hoje?" });
  await caixa.fill("Uma conversa antes dos atalhos");
  await userEvent.keyboard("{Enter}");
  await expect
    .element(page.getByRole("log", { name: "Mensagens" }).getByText("Uma conversa antes dos atalhos"))
    .toBeVisible();
  const trilho = page.getByRole("navigation", { name: "Lugares do app" });
  await trilho.getByRole("link", { name: "Início", exact: true }).click();
  await expect.element(caixa).toBeVisible();

  // A conversa está na lista "Seus trabalhos"; o Início não a repete nem repete os lugares do trilho.
  const conversa = /Uma conversa antes dos atalhos/;
  await expect.element(listaDeTrabalhos().getByRole("link", { name: conversa })).toBeVisible();
  const inicio = page.getByRole("main");
  expect(inicio.getByRole("link", { name: conversa }).query()).toBeNull();
  expect(inicio.getByRole("link", { name: "Explorar o IFPR" }).query()).toBeNull();
  expect(inicio.getByRole("link", { name: "Tarefas", exact: true }).query()).toBeNull();
  expect(inicio.getByText(/^Base de /).query()).toBeNull();

  // Um pedido de exemplo preenche a caixa, com o foco nela, sem enviar.
  await inicio.getByRole("button", { name: "Quais normas tratam do estágio nos cursos técnicos?" }).click();
  await expect.element(caixa).toHaveValue("Quais normas tratam do estágio nos cursos técnicos?");
  await expect.element(caixa).toHaveFocus();
  expect(app.roteador.state.location.pathname).toBe("/");

  // As tarefas prontas são cartões do catálogo; o cartão abre a página da tarefa.
  const prontas = inicio.getByRole("region", { name: "Ou comece por uma tarefa pronta" });
  await expect.element(prontas.getByRole("link", { name: /^Revisar um PPC/ })).toBeVisible();
  await prontas.getByRole("link", { name: /^Conferir a fundamentação normativa/ }).click();
  await expect.poll(() => app.roteador.state.location.pathname).toBe("/tarefa/conferir-fundamentacao-normativa");

  // O Catálogo, pelo trilho, com o título da tela e os cartões, sem inglês nem jargão (M1.14); no trilho, o
  // rótulo continua "Tarefas".
  await trilho.getByRole("link", { name: "Tarefas", exact: true }).click();
  await expect.element(page.getByRole("heading", { level: 1, name: "Catálogo de tarefas" })).toBeVisible();
  await expect.element(inicio.getByRole("link", { name: /^Revisar um PPC/ })).toBeVisible();
  await expect
    .element(trilho.getByRole("link", { name: "Tarefas", exact: true }))
    .toHaveAttribute("aria-current", "page");
  semIngles();
});

it("Ajuda: as perguntas abrem uma por vez, o e-mail abre pelo sistema e as maneiras de contribuir levam ao lugar certo", async () => {
  const abrirExterno = vi.fn(async (_url: string) => {});
  ponteDoServidor(servidor, { abrirExterno });
  await page.viewport(1100, 760);
  await using _app = await montarApp(servidor);
  await page.getByRole("link", { name: "Ajuda" }).click();
  await expect.element(page.getByRole("heading", { name: "Ajuda", level: 1 })).toBeVisible();

  const custo = page.getByRole("button", { name: "Preciso pagar para usar?" });
  const base = page.getByRole("button", { name: "De quando é a base?" });
  await custo.click();
  await expect.element(page.getByText(/gratuito e de código aberto/)).toBeVisible();
  await base.click();
  await expect.element(custo).toHaveAttribute("aria-expanded", "false");
  await expect.element(base).toHaveAttribute("aria-expanded", "true");
  await capturar("ajuda");

  await page.getByRole("link", { name: "gustavo.rahal@ifpr.edu.br" }).click();
  await expect
    .poll(() => abrirExterno)
    .toHaveBeenLastCalledWith("mailto:gustavo.rahal@ifpr.edu.br?subject=Simplifica%20IF%3A%20d%C3%BAvida");
  await page.getByRole("link", { name: "guia de contribuição" }).click();
  await expect
    .poll(() => abrirExterno)
    .toHaveBeenLastCalledWith("https://github.com/comunidade-ifpr/simplifica-if/blob/main/CONTRIBUTING.md");
  await page.getByRole("button", { name: "Configurações › Diagnóstico" }).click();
  await expect.element(page.getByRole("heading", { name: "Diagnóstico" })).toBeVisible();
});

it("Barra de título: no navegador, o cabeçalho não é barra de título", async () => {
  await page.viewport(1100, 760);
  await using _app = await montarApp(servidor);
  await expect.element(page.getByRole("button", { name: "Configurações" })).toBeVisible();
  // Só o logo, sem o rótulo "IFPR" ao lado; o nome vai no texto alternativo.
  const inicio = cabecalho.element().querySelector("a")!;
  expect(inicio.textContent).toBe("");
  expect(inicio.querySelector("img")?.alt).toBe("Simplifica IF");
  expect(cabecalho.element().classList.contains("drag-region")).toBe(false);
  expect(getComputedStyle(cabecalho.element()).getPropertyValue("-webkit-app-region")).not.toBe("drag");
});

it("Barra de título: no desktop (macOS), o cabeçalho arrasta a janela e abre espaço para os semáforos, menos em tela cheia", async () => {
  let avisar: (telaCheia: boolean) => void = () => {};
  desktop("darwin", {
    aoMudarTelaCheia: (ouvinte) => {
      avisar = ouvinte;
      return () => {
        avisar = () => {};
      };
    },
  });
  await page.viewport(1100, 760);
  await using _app = await montarApp(servidor);

  await expect.element(page.getByRole("button", { name: "Configurações" })).toBeVisible();
  const header = cabecalho.element();
  const estilo = getComputedStyle(header);
  expect(estilo.getPropertyValue("-webkit-app-region")).toBe("drag");
  expect(header.getBoundingClientRect().height).toBe(ALTURA_BARRA_TITULO);
  expect(estilo.paddingLeft).toBe("88px");
  // O botão ◧ (logo depois dos semáforos) e os links recebem o clique e o foco.
  const lista = header.querySelector("[data-botao-trabalhos]")!;
  expect(getComputedStyle(lista).getPropertyValue("-webkit-app-region")).toBe("no-drag");
  const logo = header.querySelector("a")!;
  expect(getComputedStyle(logo).getPropertyValue("-webkit-app-region")).toBe("no-drag");
  await userEvent.tab();
  await expect.poll(() => document.activeElement?.getAttribute("aria-label")).toBe("Seus trabalhos");
  await userEvent.tab();
  await expect.poll(() => document.activeElement?.querySelector("img")?.alt).toBe("Simplifica IF");

  avisar(true);
  await expect.poll(() => getComputedStyle(cabecalho.element()).paddingLeft).toBe("16px");
  avisar(false);
  await expect.poll(() => getComputedStyle(cabecalho.element()).paddingLeft).toBe("88px");
});

it("Barra de título: no desktop (Windows e Linux), o cabeçalho deixa a direita para os botões do sistema", async () => {
  desktop("win32");
  await page.viewport(1100, 760);
  await using _app = await montarApp(servidor);
  await expect.element(page.getByRole("button", { name: "Configurações" })).toBeVisible();
  const estilo = getComputedStyle(cabecalho.element());
  expect(estilo.paddingLeft).toBe("16px");
  // Sem o overlay de verdade, vale a largura reservada de 138px, mais a folga.
  expect(Number.parseFloat(estilo.paddingRight)).toBeGreaterThan(138);
});

it("Avisos de conexão, sem inglês nem jargão (M1.14)", async () => {
  await page.viewport(1100, 760);
  // Sem servidor configurado: o aviso diz o que fazer, e o técnico fica em "Detalhes técnicos".
  {
    await using _app = await montarAppComOrigem({ tipo: "ausente" });
    await expect
      .element(page.getByText("O Simplifica IF não achou a parte do app que roda no seu computador."))
      .toBeVisible();
    await expect.element(page.getByRole("status").getByText("Sem conexão")).toBeVisible();
    await expect.element(page.getByText("Detalhes técnicos")).toBeVisible();
    semIngles();
  }

  // Um endereço que não responde: depois da segunda tentativa, o aviso da queda.
  await using _app = await montarAppComOrigem(
    { tipo: "navegador", credenciais: { urlServidor: "http://127.0.0.1:9", token: "x" } },
    "/",
    { atraso: () => 50 },
  );
  // "Não foi possível falar com…" (sem resposta) ou "perdeu o contato com…" (a conexão não abriu).
  await expect.element(page.getByText(/a parte do app que roda no seu computador/).first()).toBeVisible();
  await expect.element(page.getByText("O app continua tentando.", { exact: false })).toBeVisible();
  await expect.element(page.getByRole("button", { name: "Tentar agora" })).toBeVisible();
  semIngles();
});

it("Início sem IA pronta: pede para conectar ou, com um Claude Code antigo, para atualizar; com outra IA pronta, nada", async () => {
  await page.viewport(1280, 860);
  await using app = await montarApp(semIa, "/");
  const conectar = page.getByText("Conecte uma IA para começar");
  const atualizar = page.getByText("Atualize o Claude Code para começar");
  const claude = janelaConfiguracoes().getByRole("region", { name: "Claude", exact: true });
  const fecharConfiguracoes = async () => {
    await userEvent.keyboard("{Escape}");
    await expect.element(janelaConfiguracoes()).not.toBeInTheDocument();
  };

  // Nenhuma IA: o convite para conectar.
  await expect.element(conectar).toBeVisible();
  expect(atualizar.query()).toBeNull();
  await capturar("17-inicio-sem-ia");

  // Só um Claude Code antigo: a pessoa já conectou, falta atualizar.
  await simularInstalacaoClaude(semIa.sinalClaude, "antigo");
  await abrirConfiguracoes();
  await expect.element(claude.getByText("Versão antiga")).toBeVisible();
  await fecharConfiguracoes();
  await expect.element(atualizar).toBeVisible();
  await expect.element(page.getByText(/tem o Claude Code 2\.1\.30, e o app precisa do 2\.1\.326/)).toBeVisible();
  expect(conectar.query()).toBeNull();
  await expect.element(page.getByRole("button", { name: "Ir para Sua IA" })).toBeVisible();
  semIngles();
  await capturar("18-inicio-claude-antigo");

  // O Claude que a pessoa deixou de usar no app não é o que falta: volta o convite para conectar.
  await abrirConfiguracoes();
  await claude.getByRole("button", { name: "Não usar no app" }).click();
  await expect.element(claude.getByRole("button", { name: "Voltar a usar no app" })).toBeVisible();
  await fecharConfiguracoes();
  await expect.element(conectar).toBeVisible();
  expect(atualizar.query()).toBeNull();
  await abrirConfiguracoes();
  await claude.getByRole("button", { name: "Voltar a usar no app" }).click();
  await expect.element(claude.getByRole("button", { name: "Não usar no app" })).toBeVisible();

  // As boas-vindas, revistas: o exemplo que depende da IA pede o mesmo.
  await app.roteador.navigate({ to: "/boas-vindas" });
  await page.getByRole("button", { name: "Entendi, continuar" }).click();
  await expect.element(page.getByRole("region", { name: "Claude" }).getByText("Versão antiga")).toBeVisible();
  await page.getByRole("button", { name: "Pular, conecto depois" }).click();
  await page.getByRole("button", { name: "Pular", exact: true }).click();
  await expect.element(page.getByText(/^Atualize o Claude Code no passo 1/).first()).toBeVisible();
  semIngles();
  await capturar("19-boas-vindas-exemplo-claude-antigo");

  // Com o ChatGPT pronto, nenhum aviso, mesmo com o Claude Code antigo.
  await app.roteador.navigate({ to: "/" });
  await abrirConfiguracoes();
  const codex = janelaConfiguracoes().getByRole("region", { name: "ChatGPT (Codex)" });
  await codex.getByRole("button", { name: "Instalar" }).click();
  await codex.getByRole("button", { name: "Entrar" }).click();
  await expect.element(codex.getByText("Conectado")).toBeVisible();
  await fecharConfiguracoes();
  // A caixa troca para o ChatGPT quando as mesmas detecções do aviso terminam: só então a ausência vale.
  await expect.element(page.getByRole("combobox", { name: "IA: ChatGPT" })).toBeVisible();
  expect(conectar.query()).toBeNull();
  expect(atualizar.query()).toBeNull();
});
