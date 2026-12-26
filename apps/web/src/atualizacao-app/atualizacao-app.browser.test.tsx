/**
 * A atualização do app no Chromium, com a ponte do desktop simulada: a pílula do download, o botão de
 * reiniciar no canto direito, a confirmação com a IA trabalhando e a seção de Configurações.
 */
import type { AtualizacaoAppDesktop, EstadoAtualizacaoApp } from "@simplifica-if/contratos-app/ponte";
import { expect, it, onTestFinished, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { capturar, iniciarServidorTeste, montarApp, semIngles } from "../../test/navegador.tsx";
import { ponteDoServidor, ponteTeste } from "../../test/ponte.ts";

/** Os canais que a política diz publicados; cada teste os muda antes de abrir a tela. */
const canais = vi.hoisted(() => ["beta"]);
vi.mock("@simplifica-if/motor/politica-atualizacao", async (original) => {
  const modulo = await original<typeof import("@simplifica-if/motor/politica-atualizacao")>();
  return { ATUALIZACAO_FABRICA: { ...modulo.ATUALIZACAO_FABRICA, canaisPublicados: canais } };
});

const servidor = await iniciarServidorTeste();

/** A ponte com a atualização em `inicial`; `mudar` faz o papel do processo principal. */
function desktop(inicial: EstadoAtualizacaoApp, plataforma = "darwin") {
  const ouvintes = new Set<(estado: EstadoAtualizacaoApp) => void>();
  const reiniciar = vi.fn(async () => {});
  const procurar = vi.fn(async () => {});
  const atualizacaoApp: AtualizacaoAppDesktop = {
    estado: async () => inicial,
    aoMudar: (ouvinte) => {
      ouvintes.add(ouvinte);
      return () => void ouvintes.delete(ouvinte);
    },
    procurar,
    reiniciar,
  };
  ponteDoServidor(servidor, { atualizacaoApp, janela: { ...ponteTeste().janela, plataforma } });
  return { reiniciar, procurar, mudar: (e: EstadoAtualizacaoApp) => ouvintes.forEach((ouvinte) => ouvinte(e)) };
}

const cabecalho = page.getByRole("banner");
/** A seção "Atualizações" no alto da janela, para a captura. */
const mostrarAtualizacoes = () =>
  page.getByRole("heading", { name: "Atualizações" }).element().scrollIntoView({ block: "start" });
const pilula = () => document.querySelector<HTMLElement>("[data-atualizacao-app]");

it("baixa sozinha com a pílula, e pronta vira o botão que reinicia, no canto direito do cabeçalho", async () => {
  const { mudar, reiniciar } = desktop({ fase: "em-dia", conferidaEm: null });
  await page.viewport(1100, 760);
  await using _app = await montarApp(servidor);
  await expect.element(cabecalho.getByRole("button", { name: "Painel ao lado" })).toBeVisible();
  // Nada a atualizar, ou uma procura que falhou: nada no cabeçalho.
  mudar({ fase: "procurando" });
  mudar({ fase: "erro", detalhe: "net::ERR" });
  expect(pilula()).toBeNull();

  mudar({ fase: "baixando", versao: "0.2.1", percentual: 40 });
  await expect.element(cabecalho.getByText("Baixando atualização")).toBeVisible();
  await capturar("atualizacao-app-baixando");
  mudar({ fase: "pronta", versao: "0.2.1", falha: null });
  const botao = cabecalho.getByRole("button", { name: "Reiniciar para atualizar" });
  await expect.element(botao).toBeVisible();
  // O clique é do botão, e não do arrastar da janela.
  expect(getComputedStyle(botao.element()).getPropertyValue("-webkit-app-region")).toBe("no-drag");
  expect(botao.element().getBoundingClientRect().left).toBeGreaterThan(1100 / 2);
  await capturar("atualizacao-app-pronta");
  semIngles();
  await botao.click();
  expect(reiniciar).toHaveBeenCalledOnce();
  mudar({ fase: "reiniciando", versao: "0.2.1" });
  // Depois do clique, nada mais começa: o diálogo cobre a janela e não se fecha.
  const reiniciando = page.getByRole("alertdialog", { name: "Reiniciando para atualizar…" });
  await expect.element(reiniciando).toBeVisible();
  await userEvent.keyboard("{Escape}");
  await expect.element(reiniciando).toBeVisible();
  mudar({ fase: "pronta", versao: "0.2.1", falha: "sem permissão" });
  await expect.element(cabecalho.getByRole("button", { name: "Tentar atualizar de novo" })).toBeVisible();
});

it("na janela mínima, no Windows, o botão cabe no cabeçalho com o texto curto", async () => {
  desktop({ fase: "pronta", versao: "0.2.1", falha: null }, "win32");
  await page.viewport(800, 560);
  await using _app = await montarApp(servidor);
  const botao = cabecalho.getByRole("button", { name: "Reiniciar para atualizar" });
  await expect.element(botao).toBeVisible();
  const header = cabecalho.element();
  expect(header.scrollWidth).toBeLessThanOrEqual(header.clientWidth);
  // Os botões do sistema (138 px à direita) ficam livres.
  expect(botao.element().getBoundingClientRect().right).toBeLessThan(800 - 138);
  // Quem cede espaço é a busca: nem o logo nem o botão entram nela.
  const busca = cabecalho
    .getByRole("button", { name: /^Buscar ou ir para/ })
    .element()
    .getBoundingClientRect();
  expect(header.querySelector("a")!.getBoundingClientRect().right).toBeLessThanOrEqual(busca.left);
  expect(botao.element().getBoundingClientRect().left).toBeGreaterThanOrEqual(busca.right);
  await capturar("atualizacao-app-minima");
});

it("com a IA trabalhando, reiniciar pede confirmação", async () => {
  const { mudar, reiniciar } = desktop({ fase: "pronta", versao: "0.2.1", falha: null }, "win32");
  await page.viewport(1100, 760);
  await using app = await montarApp(servidor);
  const botao = cabecalho.getByRole("button", { name: "Reiniciar para atualizar" });
  await expect.element(botao).toBeVisible();
  // Uma conversa em segundo plano, parada num pedido de permissão: não termina durante o teste.
  const { api } = app.contexto;
  const { pasta } = await api.chamar((c) => c["pasta.criar"]({ titulo: "Trabalho" }));
  const { sessao } = await api.chamar((c) => c["conversa.iniciar"]({ provider: "claude", pastaTrabalho: pasta }));
  await api.chamar((c) => c["conversa.enviar"]({ sessao, texto: "Pode escrever o resumo?" }));
  const andamento = cabecalho.getByRole("button", { name: /^Em andamento: 1 pede permissão/ });
  await expect.element(andamento).toBeVisible();
  // Com os dois no cabeçalho, nada invade a busca, da largura em que o texto fica inteiro à padrão.
  const busca = cabecalho.getByRole("button", { name: /^Buscar ou ir para/ });
  const altura = cabecalho.element().getBoundingClientRect().height;
  for (const largura of [800, 1024, 1100, 1280]) {
    await page.viewport(largura, 760);
    const fim = busca.element().getBoundingClientRect().right;
    expect(andamento.element().getBoundingClientRect().left, String(largura)).toBeGreaterThanOrEqual(fim);
    expect(botao.element().getBoundingClientRect().right, String(largura)).toBeLessThan(largura - 138);
    expect(busca.element().getBoundingClientRect().height, String(largura)).toBeLessThan(altura);
  }
  await botao.click();
  const dialogo = page.getByRole("alertdialog", { name: "A IA ainda está trabalhando" });
  await expect.element(dialogo).toBeVisible();
  expect(reiniciar).not.toHaveBeenCalled();
  await dialogo.getByRole("button", { name: "Esperar terminar" }).click();
  await expect.element(dialogo).not.toBeInTheDocument();
  // Outra janela reiniciou com a pergunta aberta, e não deu certo: a pergunta não volta sozinha.
  await botao.click();
  await expect.element(dialogo).toBeVisible();
  mudar({ fase: "reiniciando", versao: "0.2.1" });
  await expect.element(page.getByRole("alertdialog", { name: "Reiniciando para atualizar…" })).toBeVisible();
  // E nada começa por trás dele: a paleta não abre.
  await userEvent.keyboard("{Control>}k{/Control}");
  await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
  mudar({ fase: "pronta", versao: "0.2.1", falha: null });
  await expect.element(page.getByRole("alertdialog")).not.toBeInTheDocument();
  await botao.click();
  await dialogo.getByRole("button", { name: "Reiniciar mesmo assim" }).click();
  expect(reiniciar).toHaveBeenCalledOnce();
});

it("Configurações: diz onde está a atualização do app, procura agora e segue o canal trocado", async () => {
  canais.push("estavel");
  onTestFinished(() => void canais.pop());
  const { mudar, procurar } = desktop({ fase: "erro", detalhe: "net::ERR_FAILED" });
  await page.viewport(1100, 760);
  await using _app = await montarApp(servidor, "/configuracoes");
  const secao = page.getByRole("region", { name: "App", exact: true });
  await expect.element(secao.getByText(/Não foi possível procurar ou baixar/)).toBeVisible();
  await secao.getByRole("button", { name: "Procurar versão nova do app" }).click();
  expect(procurar).toHaveBeenCalledOnce();
  // Procurando, o botão fica no lugar e guarda o foco.
  mudar({ fase: "procurando" });
  await expect.element(secao.getByRole("button", { name: "Procurar versão nova do app" })).toHaveFocus();
  mudar({ fase: "pronta", versao: "0.2.1", falha: null });
  await expect.element(secao.getByText(/A versão 0.2.1 está pronta/)).toBeVisible();
  mostrarAtualizacoes();
  await capturar("atualizacoes-dois-canais");
  await page.getByRole("button", { name: "Estável" }).click();
  await expect.poll(() => procurar.mock.calls.length).toBe(2);
});

it("Configurações: com um canal só publicado, não há o que escolher", async () => {
  desktop({ fase: "em-dia", conferidaEm: null });
  await page.viewport(1100, 760);
  await using _app = await montarApp(servidor, "/configuracoes");
  const base = page.getByRole("region", { name: "Base de conhecimento e tarefas" });
  await expect.element(base.getByRole("button", { name: /Procurar/ })).toBeVisible();
  await expect.element(base.getByRole("group", { name: "Canal" })).not.toBeInTheDocument();
  mostrarAtualizacoes();
  await capturar("atualizacoes-um-canal");
});
