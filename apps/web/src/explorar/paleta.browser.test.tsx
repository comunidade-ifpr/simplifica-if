/**
 * A paleta (Ctrl/Cmd+K) além da base, no Chromium, com o app inteiro conectado ao `apps/server` de verdade:
 * com o campo vazio, os trabalhos recentes, as tarefas, os lugares e as ações; ao digitar, os grupos locais
 * filtrados na hora, antes dos da base (salvo a citação); ↵ leva ao lugar (também a uma seção de Configurações ou da Ajuda), à
 * tarefa, à conversa e executa a ação. E a seção "Atalhos de teclado" da Ajuda, com as teclas do sistema.
 */
import { beforeAll, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import type { ServidorTeste } from "../../vite.config.ts";
import { achadosDaTela, iniciarServidorTeste, montarApp } from "../../test/navegador.tsx";
import { ATALHO_NOVA_JANELA, ATALHO_PAINEL, ATALHO_PALETA, ATALHO_TRABALHOS } from "../lib/teclado.ts";

let servidor: ServidorTeste;

beforeAll(async () => {
  servidor = await iniciarServidorTeste();
});

function semIngles() {
  expect(achadosDaTela()).toEqual([]);
}

const dialogo = () => page.getByRole("dialog", { name: "Buscar ou ir para…" });
const grupo = (nome: string) => dialogo().getByRole("group", { name: nome, exact: true });
const caixaDoInicio = () => page.getByRole("textbox", { name: "O que você precisa hoje?" });
const ativa = () => dialogo().element().querySelector('[role="option"][aria-selected="true"]')?.textContent ?? "";

async function abrirPaleta() {
  await userEvent.keyboard("{Control>}k{/Control}");
  const campo = page.getByRole("combobox", { name: "Buscar ou ir para…" });
  await expect.element(campo).toHaveFocus();
  return campo;
}

it("com o campo vazio, a paleta mostra as tarefas, os lugares e as ações; ↵ leva a uma seção de Configurações", async () => {
  await page.viewport(1440, 900);
  await using app = await montarApp(servidor, "/explorar");
  await expect.element(page.getByRole("heading", { level: 1, name: "Explorar o IFPR" })).toBeVisible();
  const campo = await abrirPaleta();
  await expect.element(grupo("Tarefas").getByRole("option", { name: /^Revisar um PPC/ })).toBeVisible();
  for (const lugar of ["Início", "Catálogo de tarefas", "Explorar", "Ajuda", "Configurações"])
    await expect.element(grupo("Ir para").getByRole("option", { name: lugar, exact: true })).toBeVisible();
  await expect.element(grupo("Ações").getByRole("option", { name: /^Novo\b/ })).toBeVisible();
  // o painel com o atalho dele à direita
  const painel = grupo("Ações").getByRole("option", { name: /^Mostrar ou esconder o painel/ });
  await expect.poll(() => painel.element().textContent).toContain(ATALHO_PAINEL);
  // a primeira opção já ativa
  await expect.element(dialogo().getByRole("option").first()).toHaveAttribute("aria-selected", "true");
  semIngles();

  // sem acento, pelo começo das palavras; só o grupo que casa, e a opção ativa volta à primeira
  await userEvent.keyboard("{ArrowDown}{ArrowDown}");
  await campo.fill("CONFIG atualiz");
  await expect.element(grupo("Ir para").getByRole("option")).toHaveTextContent("Configurações › Atualizações");
  expect(ativa()).toContain("Configurações › Atualizações");
  expect(dialogo().element().querySelector('[aria-label="Tarefas"], [aria-label="Ações"]')).toBeNull();
  await userEvent.keyboard("{Enter}");
  await expect.element(dialogo()).not.toBeInTheDocument();
  expect(app.roteador.state.location.pathname).toBe("/configuracoes");
  expect(app.roteador.state.location.hash).toBe("atualizacoes");
  await expect.element(page.getByRole("heading", { level: 2, name: "Atualizações" })).toBeInViewport();
});

it("↵ numa tarefa abre como o cartão: a de módulo na tela dele, a de conversa no formulário", async () => {
  await using app = await montarApp(servidor, "/");
  await expect.element(caixaDoInicio()).toBeVisible();
  const campo = await abrirPaleta();
  await campo.fill("revisar");
  const revisar = grupo("Tarefas").getByRole("option", { name: /^Revisar um PPC/ });
  await expect.element(revisar).toBeVisible();
  await revisar.click();
  await expect.element(dialogo()).not.toBeInTheDocument();
  expect(app.roteador.state.location.pathname).toBe("/revisao-ppc");

  const outro = await abrirPaleta();
  await outro.fill("fundamentacao");
  await expect.element(grupo("Tarefas").getByRole("option", { name: /^Conferir a fundamentação/ })).toBeVisible();
  await userEvent.keyboard("{Enter}");
  await expect.element(dialogo()).not.toBeInTheDocument();
  expect(app.roteador.state.location.pathname).toBe("/tarefa/conferir-fundamentacao-normativa");
  semIngles();
});

it("Seus trabalhos: a conversa recente com o campo vazio e pelo título; as ações abrem o painel e o Início", async () => {
  await page.viewport(1440, 900);
  await using app = await montarApp(servidor, "/");
  const caixa = caixaDoInicio();
  await caixa.fill("Quais normas tratam do estágio obrigatório?");
  await userEvent.keyboard("{Enter}");
  await expect.element(page.getByRole("log", { name: "Mensagens" })).toBeVisible();
  const id = (app.roteador.state.location.search as { readonly id?: string }).id;
  expect(id).toBeTypeOf("string");

  await app.roteador.navigate({ to: "/explorar" });
  const campo = await abrirPaleta();
  // a conversa vem primeiro, com o campo vazio: é o trabalho mais recente
  const recente = grupo("Seus trabalhos").getByRole("option").first();
  await expect.poll(() => recente.element().textContent).toMatch(/^Quais normas tratam do estágio obrigatório\?/);
  await campo.fill("estagio obrig");
  await expect
    .poll(() =>
      grupo("Seus trabalhos")
        .getByRole("option")
        .elements()
        .map((o) => o.textContent),
    )
    .toEqual([expect.stringMatching(/estágio obrigatório/)]);
  // os grupos locais vêm antes dos da base
  await expect.element(dialogo().getByRole("group").nth(1)).toBeVisible();
  expect(dialogo().element().querySelector('[role="group"]')?.getAttribute("aria-labelledby")).toMatch(
    /local-trabalhos$/,
  );
  expect(ativa()).toContain("estágio obrigatório");
  await userEvent.keyboard("{Enter}");
  await expect.element(dialogo()).not.toBeInTheDocument();
  expect(app.roteador.state.location.pathname).toBe("/conversa");
  expect(app.roteador.state.location.search).toEqual({ id });

  // a ação abre o painel
  const painel = page.getByRole("complementary", { name: "Painel ao lado" });
  await expect.element(painel).not.toBeInTheDocument();
  const acao = await abrirPaleta();
  await acao.fill("painel");
  await expect.element(grupo("Ações").getByRole("option", { name: /^Mostrar ou esconder o painel/ })).toBeVisible();
  await userEvent.keyboard("{Enter}");
  await expect.element(painel).toBeVisible();

  // "Novo": o Início, com o foco na caixa
  const novo = await abrirPaleta();
  await novo.fill("nova conversa");
  await userEvent.keyboard("{Enter}");
  await expect.element(caixa).toHaveFocus();
  expect(app.roteador.state.location.pathname).toBe("/");
  semIngles();
});

it("a citação vem antes dos seus trabalhos, já ativa; sem nada na base, o rodapé não diz que nada foi achado", async () => {
  await page.viewport(1440, 900);
  await using app = await montarApp(servidor, "/");
  // uma conversa cujo título também casa com a citação
  await caixaDoInicio().fill("Zzqxv: o que a Res. CNE/CP 1/2021, art. 20 pede do estágio?");
  await userEvent.keyboard("{Enter}");
  await expect.element(page.getByRole("log", { name: "Mensagens" })).toBeVisible();
  await app.roteador.navigate({ to: "/explorar" });

  const campo = await abrirPaleta();
  await campo.fill("Res. CNE/CP 1/2021, art. 20");
  const trechos = grupo("Trechos de normas");
  await expect.element(trechos.getByRole("option").first()).toHaveAttribute("aria-selected", "true");
  await expect.element(grupo("Seus trabalhos").getByRole("option", { name: /^Zzqxv/ })).toBeVisible();
  expect(dialogo().element().querySelector('[role="group"]')?.getAttribute("aria-labelledby")).toMatch(/dispositivo$/);

  // só a conversa casa: a base não achou nada, e o rodapé diz só isso
  await campo.fill("zzqxv");
  await expect.element(grupo("Seus trabalhos").getByRole("option", { name: /^Zzqxv/ })).toBeVisible();
  await expect.element(dialogo().getByText("Nada na base para esta busca.")).toBeVisible();
  expect(
    dialogo()
      .getByText(/Tente outras palavras/)
      .query(),
  ).toBeNull();
  semIngles();
});

it("Ajuda: os atalhos de teclado, com as teclas do sistema, e a paleta leva a eles", async () => {
  await using app = await montarApp(servidor, "/");
  await expect.element(caixaDoInicio()).toBeVisible();
  const campo = await abrirPaleta();
  await campo.fill("atalhos");
  await expect.element(grupo("Ir para").getByRole("option")).toHaveTextContent("Ajuda › Atalhos de teclado");
  await userEvent.keyboard("{Enter}");
  expect(app.roteador.state.location.pathname).toBe("/ajuda");
  const secao = page.getByRole("region", { name: "Atalhos de teclado" });
  await expect.element(secao.getByRole("heading", { level: 2, name: "Atalhos de teclado" })).toBeInViewport();
  await expect.element(secao.getByRole("definition").first()).toBeVisible();
  const teclas = [...secao.element().querySelectorAll("kbd")].map((kbd) => kbd.textContent);
  for (const tecla of [ATALHO_PALETA, ATALHO_TRABALHOS, ATALHO_PAINEL, ATALHO_NOVA_JANELA, "Esc"])
    expect(teclas).toContain(tecla);
  semIngles();
});
