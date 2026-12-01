/**
 * O trilho e a lista "Seus trabalhos" no Chromium, com o app inteiro conectado ao `apps/server` de verdade
 * (`docs/plans/navegacao.md`, etapas 2 e 3): o lugar marcado no trilho, "+ Novo" com o foco na caixa
 * do Início, os grupos por data com "Mostrar mais", o estado escrito e a tarefa de subtítulo, a lista que
 * recolhe sozinha no notebook com o painel aberto e volta quando ele fecha, ⌘B por cima com Esc e o clique
 * fora, a escolha de recolher à mão lembrada ao reabrir e a janela mínima, com a lista sempre por cima.
 *
 * Os grupos por data pedem conversas de outros dias: nesse teste, a lista de `conversa.listar` é inventada
 * (`falsas`), e o resto do app fala com o servidor.
 */
import type { ResumoConversa } from "@simplifica-if/contratos-app";
import { afterEach, beforeAll, expect, it, vi } from "vite-plus/test";
import { type Locator, page, userEvent } from "vite-plus/test/browser";
import type { ServidorTeste } from "../../vite.config.ts";
import { achadosDaTela, iniciarServidorTeste, montarApp } from "../../test/navegador.tsx";
import { ponteTeste } from "../../test/ponte.ts";
import type { Api } from "../conexao/api.ts";
import { NO_MAC } from "../lib/teclado.ts";

const falsas = vi.hoisted(() => ({ conversas: undefined as ReadonlyArray<ResumoConversa> | undefined }));
vi.mock("../conexao/api.ts", async (original) => {
  const modulo = await original<typeof import("../conexao/api.ts")>();
  const Effect = await import("effect/Effect");
  return {
    ...modulo,
    criarApi: async (...argumentos: Parameters<typeof modulo.criarApi>) => {
      const api = await modulo.criarApi(...argumentos);
      const chamar = ((chamada) =>
        api.chamar((cliente) =>
          chamada(
            new Proxy(cliente, {
              get: (alvo, nome, receptor) =>
                nome === "conversa.listar" && falsas.conversas !== undefined
                  ? () => Effect.succeed(falsas.conversas)
                  : Reflect.get(alvo, nome, receptor),
            }),
          ),
        )) as Api["chamar"];
      return { ...api, chamar };
    },
  };
});

let servidor: ServidorTeste;

beforeAll(async () => {
  servidor = await iniciarServidorTeste();
});

afterEach(() => {
  falsas.conversas = undefined;
  vi.useRealTimers();
  delete window.simplifica;
  window.localStorage.removeItem("simplifica-if:largura-trabalhos");
});

/** ⌘B no macOS (Ctrl+B é da edição de texto), Ctrl+B nos outros sistemas. */
const ATALHO_B = NO_MAC ? "{Meta>}b{/Meta}" : "{Control>}b{/Control}";

function semIngles() {
  expect(achadosDaTela()).toEqual([]);
}

const trilho = () => page.getByRole("navigation", { name: "Lugares do app" });
/** O botão ◧ do cabeçalho, que mostra e esconde a lista. */
const botaoTrabalhos = () => page.getByRole("banner").getByRole("button", { name: "Seus trabalhos" });
const trabalhos = () => page.getByRole("navigation", { name: "Seus trabalhos" });
const caixaDoInicio = () => page.getByRole("textbox", { name: "O que você precisa hoje?" });
const painelAoLado = () => page.getByRole("complementary", { name: "Painel ao lado" });
/** A lista ao lado ou por cima (`data-lista-trabalhos`), ou nada. */
const formaDaLista = () => document.querySelector("[data-lista-trabalhos]")?.getAttribute("data-lista-trabalhos");

/** Um pedido no Início, que abre a conversa. */
async function pedir(texto: string) {
  await trilho().getByRole("link", { name: "Início", exact: true }).click();
  await caixaDoInicio().fill(texto);
  await userEvent.keyboard("{Enter}");
  await expect.element(page.getByRole("log", { name: "Mensagens" }).getByText(texto)).toBeVisible();
}

it("o trilho: os lugares do app com o rótulo, o lugar da tela marcado e nenhum na conversa", async () => {
  await page.viewport(1600, 900);
  await using app = await montarApp(servidor, "/");
  const marcado = () => trilho().element().querySelector('[aria-current="page"]')?.textContent ?? null;
  await expect
    .element(trilho().getByRole("link", { name: "Início", exact: true }))
    .toHaveAttribute("aria-current", "page");
  for (const nome of ["Tarefas", "Explorar", "Ajuda", "Configurações"])
    await expect.element(trilho().getByRole("link", { name: nome, exact: true })).toBeVisible();
  // O cabeçalho ficou com a busca, a conexão, a bandeja e o painel: os lugares saíram dele.
  expect(page.getByRole("banner").element().querySelectorAll("nav")).toHaveLength(0);
  await expect.element(botaoTrabalhos()).toHaveAttribute("aria-expanded", "true");
  expect(botaoTrabalhos().element().getAttribute("aria-controls")).toBe(trabalhos().element().id);
  // O trilho só tem lugares: quem mostra e esconde a lista é o botão do cabeçalho.
  expect(trilho().element().querySelectorAll("button")).toHaveLength(0);
  semIngles();
  // Os rótulos cabem na coluna, sem cortar ("Configurações" é o mais comprido), com a fonte do app.
  await document.fonts.load('600 13px "Hanken Grotesk Variable"');
  expect(document.fonts.check('600 13px "Hanken Grotesk Variable"')).toBe(true);
  for (const item of trilho().element().querySelectorAll("a, button"))
    expect(item.scrollWidth, item.textContent ?? "").toBeLessThanOrEqual(item.clientWidth);

  await trilho().getByRole("link", { name: "Tarefas", exact: true }).click();
  await expect.poll(marcado).toBe("Tarefas");
  // O formulário de uma tarefa é do catálogo.
  await app.roteador.navigate({ to: "/tarefa/$nome", params: { nome: "conferir-fundamentacao-normativa" } });
  await expect.poll(() => app.roteador.state.location.pathname).toBe("/tarefa/conferir-fundamentacao-normativa");
  expect(marcado()).toBe("Tarefas");
  await app.roteador.navigate({ to: "/explorar/normas" });
  await expect.poll(marcado).toBe("Explorar");
  await trilho().getByRole("link", { name: "Configurações", exact: true }).click();
  await expect.poll(marcado).toBe("Configurações");

  // A conversa (e a revisão) não marca nada no trilho: ela se marca na lista.
  await pedir("Onde está o regulamento de estágio?");
  expect(marcado()).toBeNull();
  await expect
    .element(trabalhos().getByRole("link", { name: /Onde está o regulamento de estágio/ }))
    .toHaveAttribute("aria-current", "page");
  await app.roteador.navigate({ to: "/revisao-ppc" });
  await expect.poll(() => app.roteador.state.location.pathname).toBe("/revisao-ppc");
  expect(marcado()).toBeNull();
});

it("“+ Novo” leva ao Início com o foco na caixa, também já no Início, sem nada na URL", async () => {
  await page.viewport(1600, 900);
  await using app = await montarApp(servidor, "/explorar");
  await expect.element(page.getByRole("heading", { level: 1, name: "Explorar o IFPR" })).toBeVisible();
  const novo = trabalhos().getByRole("button", { name: "Novo", exact: true });
  await novo.click();
  await expect.element(caixaDoInicio()).toHaveFocus();
  expect(app.roteador.state.location.href).toBe("/");

  // Já no Início, com o foco em outro lugar: o foco volta à caixa.
  await novo.click();
  await expect.element(caixaDoInicio()).toHaveFocus();
  (trilho().getByRole("link", { name: "Ajuda", exact: true }).element() as HTMLElement).focus();
  await novo.click();
  await expect.element(caixaDoInicio()).toHaveFocus();
  expect(app.roteador.state.location.href).toBe("/");
});

it("os grupos por data (Hoje, Esta semana, Antes), “Mostrar mais”, o estado escrito e a tarefa como subtítulo", async () => {
  await page.viewport(1600, 900);
  // Hoje é segunda, 30/11/2026, às 9h: só a data é falsa (sem `useFakeTimers`, os temporizadores do app
  // seguem os de verdade).
  vi.setSystemTime(new Date(2026, 10, 30, 9));
  const dia = (atras: number, hora = 0) => new Date(2026, 10, 30 - atras, hora, 0, 1).toISOString();
  const conversa = (id: string, titulo: string, data: string, extra: Partial<ResumoConversa> = {}): ResumoConversa => ({
    id,
    provider: "claude",
    pastaTrabalho: `/tmp/${id}`,
    titulo,
    estado: "liberada",
    turnos: 1,
    criadaEm: data,
    atualizadaEm: data,
    ...extra,
  });
  falsas.conversas = [
    conversa("hoje-1", "Calendário acadêmico 2027", dia(0), { estado: "respondendo" }),
    conversa(
      "hoje-2",
      "Confira a fundamentação normativa do documento edital-monitoria.docx, que está na pasta da tarefa.",
      dia(0),
      { tarefa: "conferir-fundamentacao-normativa", provider: "codex" },
    ),
    conversa("semana-1", "Ementa de Ética e Legislação", dia(3, 12)),
    ...Array.from({ length: 35 }, (_, i) => conversa(`antes-${i}`, `Conversa antiga ${i + 1}`, dia(10 + i, 12))),
  ];
  await using _app = await montarApp(servidor, "/");
  const lista = trabalhos();
  const grupo = (nome: string) => lista.getByRole("region", { name: nome });
  await expect.element(grupo("Hoje").getByRole("listitem")).toHaveLength(2);
  await expect.element(grupo("Esta semana").getByRole("listitem")).toHaveLength(1);
  await expect.element(grupo("Antes").getByRole("listitem")).toHaveLength(10);
  // A ordem dos grupos.
  expect([...lista.element().querySelectorAll("h3")].map((h) => h.textContent)).toEqual([
    "Hoje",
    "Esta semana",
    "Antes",
  ]);

  // O estado escrito na linha e a conversa do cartão: a entrada no título, a tarefa embaixo.
  await expect.element(grupo("Hoje").getByText("Respondendo")).toBeVisible();
  const doCartao = grupo("Hoje").getByRole("link", { name: /edital-monitoria\.docx/ });
  await expect.element(doCartao).toBeVisible();
  await expect.element(doCartao.getByText("Conferir a fundamentação normativa", { exact: true })).toBeVisible();
  expect(doCartao.element().textContent).not.toContain("que está na pasta da tarefa");

  // Duas linhas no máximo: em cima, o título e a data curta (a hora hoje, o dia da semana nesta semana, o dia
  // e o mês antes); embaixo, a tarefa e o estado. A IA e a data inteira vão na dica e, só para o leitor de
  // tela, no nome do link, que não leva a data curta.
  const quando = (link: Locator) => link.element().querySelector("[data-quando]")?.textContent;
  const aVista = (link: Locator) =>
    [...link.element().children]
      .filter((filho) => !filho.classList.contains("sr-only"))
      .map((filho) => filho.textContent)
      .join(" ");
  const respondendo = grupo("Hoje").getByRole("link", { name: /Calendário acadêmico 2027/ });
  expect(quando(respondendo)).toBe("00:00");
  await expect
    .element(respondendo)
    .toHaveAccessibleName(
      /^Calendário acadêmico 2027\s*Respondendo\s*, conversa com o Claude, atualizada em 30\/11\/2026,? 00:00$/,
    );
  expect(respondendo.element().getAttribute("title")).toMatch(/^Conversa com o Claude · 30\/11\/2026,? 00:00$/);
  expect(aVista(respondendo)).not.toContain("Claude");
  await expect
    .element(doCartao)
    .toHaveAccessibleName(
      /edital-monitoria\.docx\s*Conferir a fundamentação normativa\s*, conversa com o ChatGPT, atualizada em /,
    );
  expect(doCartao.element().getAttribute("title")).toMatch(/^Conversa com o ChatGPT · /);
  expect(quando(grupo("Esta semana").getByRole("link", { name: /Ementa de Ética e Legislação/ }))).toBe("sex.");
  expect(quando(grupo("Antes").getByRole("link", { name: /Conversa antiga 1\s*,/ }))).toBe("20/11");
  semIngles();

  // "Mostrar mais" acrescenta 20; com os 35 à vista, ele sai.
  await grupo("Antes").getByRole("button", { name: "Mostrar mais" }).click();
  await expect.element(grupo("Antes").getByRole("listitem")).toHaveLength(30);
  await grupo("Antes").getByRole("button", { name: "Mostrar mais" }).click();
  await expect.element(grupo("Antes").getByRole("listitem")).toHaveLength(35);
  await expect.element(grupo("Antes").getByRole("button", { name: "Mostrar mais" })).not.toBeInTheDocument();

  // "Buscar na lista": todas as palavras, sem acento; em "Antes", tudo o que casou, sem "Mostrar mais".
  const busca = lista.getByRole("searchbox", { name: "Buscar na lista" });
  await busca.fill("etica legislacao");
  await expect.element(lista.getByRole("listitem")).toHaveLength(1);
  await expect.element(grupo("Esta semana").getByRole("link", { name: /Ementa de Ética e Legislação/ })).toBeVisible();
  await busca.fill("antiga");
  await expect.element(grupo("Antes").getByRole("listitem")).toHaveLength(35);
  await expect.element(grupo("Antes").getByRole("button", { name: "Mostrar mais" })).not.toBeInTheDocument();
  await busca.fill("nada disso");
  await expect.element(lista.getByText("Nada encontrado.")).toBeVisible();
  semIngles();
  // Esc limpa a busca, e a lista volta inteira.
  await userEvent.keyboard("{Escape}");
  await expect.element(busca).toHaveValue("");
  await expect.element(grupo("Hoje").getByRole("listitem")).toHaveLength(2);
});

it("no notebook (1366), a lista recolhe sozinha com o painel aberto e volta quando ele fecha; ⌘B a abre por cima", async () => {
  await page.viewport(1366, 768);
  await using _app = await montarApp(servidor, "/");
  await pedir("Quais normas tratam da carga horária?");
  await expect.element(trabalhos()).toBeVisible();
  expect(formaDaLista()).toBe("ao-lado");
  const larguraComLista = page.getByRole("main").element().getBoundingClientRect().width;

  // O painel aberto (⌘\): a lista recolhe, e o painel fica em coluna, com a tela de pé.
  await userEvent.keyboard("{Control>}\\{/Control}");
  await expect.element(painelAoLado()).toBeVisible();
  await expect.element(trabalhos()).not.toBeInTheDocument();
  expect(painelAoLado().element().closest("[data-painel-app]")?.hasAttribute("data-sobreposto")).toBe(false);
  expect(page.getByRole("main").element().getBoundingClientRect().width).toBeGreaterThanOrEqual(760);
  await expect.element(botaoTrabalhos()).toHaveAttribute("aria-expanded", "false");

  // ⌘B (Ctrl+B) abre por cima, com o foco na lista e sem `aria-modal`; Esc fecha, e o foco volta.
  await botaoTrabalhos().click();
  await expect.element(trabalhos()).toBeVisible();
  expect(formaDaLista()).toBe("por-cima");
  await expect.element(botaoTrabalhos()).toHaveAttribute("aria-expanded", "true");
  expect(trabalhos().element().contains(document.activeElement)).toBe(true);
  expect(document.querySelector('[aria-modal="true"]')).toBeNull();
  semIngles();
  await userEvent.keyboard("{Escape}");
  await expect.element(trabalhos()).not.toBeInTheDocument();
  await expect.element(botaoTrabalhos()).toHaveFocus();
  await expect.element(painelAoLado()).toBeVisible();

  // Pelo teclado: ⌘B abre e fecha.
  await userEvent.keyboard(ATALHO_B);
  await expect.element(trabalhos()).toBeVisible();
  await userEvent.keyboard(ATALHO_B);
  await expect.element(trabalhos()).not.toBeInTheDocument();

  // Escolher um item fecha a lista e navega.
  await userEvent.keyboard(ATALHO_B);
  await trabalhos().getByRole("button", { name: "Novo", exact: true }).click();
  await expect.element(trabalhos()).not.toBeInTheDocument();
  await expect.element(caixaDoInicio()).toHaveFocus();

  // O clique fora (na tela) também fecha.
  await userEvent.keyboard(ATALHO_B);
  await expect.element(trabalhos()).toBeVisible();
  await page.getByRole("heading", { name: "O que você precisa hoje?" }).click();
  await expect.element(trabalhos()).not.toBeInTheDocument();

  // O painel fechado: a lista volta ao lado sozinha.
  await userEvent.keyboard("{Control>}\\{/Control}");
  await expect.element(painelAoLado()).not.toBeInTheDocument();
  await expect.element(trabalhos()).toBeVisible();
  expect(formaDaLista()).toBe("ao-lado");
  expect(page.getByRole("main").element().getBoundingClientRect().width).toBe(larguraComLista);
});

it("recolhida à mão, a lista não volta sozinha, e a escolha fica lembrada ao reabrir o app", async () => {
  await page.viewport(1600, 900);
  const LIGADA = { continuidade: true } as const;
  {
    await using _app = await montarApp(servidor, "/", LIGADA);
    await expect.element(trabalhos()).toBeVisible();
    await botaoTrabalhos().click();
    await expect.element(trabalhos()).not.toBeInTheDocument();
    await expect.element(botaoTrabalhos()).toHaveAttribute("aria-expanded", "false");
    // O painel abre e fecha: a lista recolhida à mão não volta.
    await userEvent.keyboard("{Control>}\\{/Control}");
    await expect.element(painelAoLado()).toBeVisible();
    await userEvent.keyboard("{Control>}\\{/Control}");
    await expect.element(painelAoLado()).not.toBeInTheDocument();
    await expect.element(trabalhos()).not.toBeInTheDocument();
  }
  {
    // Reaberto: continua recolhida. O botão ◧, com espaço, a traz de volta ao lado.
    await using _app = await montarApp(servidor, "/", LIGADA);
    await expect.element(caixaDoInicio()).toBeVisible();
    await expect.element(botaoTrabalhos()).toHaveAttribute("aria-expanded", "false");
    await expect.element(trabalhos()).not.toBeInTheDocument();
    await botaoTrabalhos().click();
    await expect.element(trabalhos()).toBeVisible();
    expect(formaDaLista()).toBe("ao-lado");
  }
  // E a volta ao lado também fica lembrada.
  await using _app = await montarApp(servidor, "/", LIGADA);
  await expect.element(caixaDoInicio()).toBeVisible();
  await expect.element(trabalhos()).toBeVisible();
});

it("na janela mínima (800 × 560), a lista fica sempre por cima", async () => {
  await page.viewport(800, 560);
  await using app = await montarApp(servidor, "/explorar");
  await expect.element(page.getByRole("heading", { level: 1, name: "Explorar o IFPR" })).toBeVisible();
  await expect.element(trabalhos()).not.toBeInTheDocument();
  await expect.element(botaoTrabalhos()).toHaveAttribute("aria-expanded", "false");
  const larguraDaTela = page.getByRole("main").element().getBoundingClientRect().width;

  await botaoTrabalhos().click();
  await expect.element(trabalhos()).toBeVisible();
  expect(formaDaLista()).toBe("por-cima");
  // Por cima: a tela não se espreme.
  expect(page.getByRole("main").element().getBoundingClientRect().width).toBe(larguraDaTela);
  semIngles();
  // O botão ◧ fecha de novo.
  await botaoTrabalhos().click();
  await expect.element(trabalhos()).not.toBeInTheDocument();

  // Uma conversa escolhida na lista por cima abre, e a lista fecha.
  await pedir("O que diz a LDB sobre a frequência mínima?");
  await app.roteador.navigate({ to: "/explorar" });
  await userEvent.keyboard(ATALHO_B);
  await trabalhos()
    .getByRole("link", { name: /O que diz a LDB sobre a frequência mínima/ })
    .click();
  await expect.element(trabalhos()).not.toBeInTheDocument();
  await expect.poll(() => app.roteador.state.location.pathname).toBe("/conversa");
});

it("em 1280 (Full HD a 150%), o painel padrão encolhe e continua coluna, e a lista recolhe", async () => {
  await page.viewport(1280, 800);
  await using _app = await montarApp(servidor, "/");
  await expect.element(caixaDoInicio()).toBeVisible();
  expect(formaDaLista()).toBe("ao-lado");
  await userEvent.keyboard("{Control>}\\{/Control}");
  await expect.element(painelAoLado()).toBeVisible();
  const caixaDoPainel = painelAoLado().element().closest("[data-painel-app]")!;
  // Em coluna, encolhido de 486 (38% da janela) para caber: 1280 − 84 − 760 = 436.
  expect(caixaDoPainel.hasAttribute("data-sobreposto")).toBe(false);
  expect(caixaDoPainel.getBoundingClientRect().width).toBe(436);
  expect(page.getByRole("main").element().getBoundingClientRect().width).toBeGreaterThanOrEqual(760);
  await expect.element(trabalhos()).not.toBeInTheDocument();
  await expect.element(botaoTrabalhos()).toHaveAttribute("aria-expanded", "false");
});

it("na janela estreita, o botão ◧ abre a lista por cima sem fechar o painel por cima; o Esc fecha também com o foco nele", async () => {
  await page.viewport(900, 640);
  await using _app = await montarApp(servidor, "/explorar");
  await expect.element(page.getByRole("heading", { level: 1, name: "Explorar o IFPR" })).toBeVisible();
  await userEvent.keyboard("{Control>}\\{/Control}");
  await expect.element(painelAoLado()).toBeVisible();
  expect(painelAoLado().element().closest("[data-painel-app]")?.hasAttribute("data-sobreposto")).toBe(true);
  await botaoTrabalhos().click();
  await expect.element(trabalhos()).toBeVisible();
  await expect.element(painelAoLado()).toBeVisible();

  // O foco volta ao botão ◧: ela fica aberta, e o Esc a fecha.
  (botaoTrabalhos().element() as HTMLElement).focus();
  await expect.element(trabalhos()).toBeVisible();
  await userEvent.keyboard("{Escape}");
  await expect.element(trabalhos()).not.toBeInTheDocument();

  // O foco que sai para a tela fecha a lista, sem voltar para ela.
  await botaoTrabalhos().click();
  await expect.element(trabalhos()).toBeVisible();
  const linkDaTela = page.getByRole("main").getByRole("link").first();
  (linkDaTela.element() as HTMLElement).focus();
  await expect.element(trabalhos()).not.toBeInTheDocument();
  await expect.element(linkDaTela).toHaveFocus();
});

it("por cima, o diálogo de apagar fica: o clique fora e ⌘B não fecham a lista; com a paleta aberta, ⌘B não age", async () => {
  await page.viewport(800, 560);
  await using _app = await montarApp(servidor, "/");
  await pedir("Uma conversa para o diálogo de apagar");
  await userEvent.keyboard(ATALHO_B);
  await expect.element(trabalhos()).toBeVisible();
  await trabalhos()
    .getByRole("button", { name: "Mais ações da conversa “Uma conversa para o diálogo de apagar”" })
    .click();
  await page.getByRole("menuitem", { name: "Apagar…" }).click();
  const dialogo = page.getByRole("alertdialog", { name: /^Apagar a conversa/ });
  await expect.element(dialogo).toBeVisible();

  // O clique fora (no fundo do diálogo, sobre a tela) e ⌘B não tiram a lista, nem o diálogo com ela. (Com o
  // diálogo aberto, o resto da página sai da árvore acessível: a lista se confere pelo elemento.)
  await userEvent.click(document.body, { position: { x: 780, y: 540 } });
  await userEvent.keyboard(ATALHO_B);
  await expect.element(dialogo).toBeVisible();
  expect(formaDaLista()).toBe("por-cima");
  await dialogo.getByRole("button", { name: "Cancelar" }).click();
  await expect.element(dialogo).not.toBeInTheDocument();
  await expect.element(trabalhos()).toBeVisible();

  // Com a paleta aberta, ⌘B não fecha a lista; fechada a paleta, ⌘B volta a agir.
  await userEvent.keyboard("{Control>}k{/Control}");
  const paleta = page.getByRole("dialog", { name: "Buscar ou ir para…" });
  await expect.element(paleta).toBeVisible();
  await userEvent.keyboard(ATALHO_B);
  await expect.element(paleta).toBeVisible();
  await expect.element(trabalhos()).toBeVisible();
  await userEvent.keyboard("{Escape}");
  await expect.element(paleta).not.toBeInTheDocument();
  await expect.element(trabalhos()).toBeVisible();
  await userEvent.keyboard(ATALHO_B);
  await expect.element(trabalhos()).not.toBeInTheDocument();
});

it("ajustar a largura não muda a forma da lista no meio do gesto; ao soltar, a que não cabe vai para cima, com o foco", async () => {
  // 1100 − 84 = 1016: a lista padrão cabe ao lado na conta exata (1016 − 256 = 760).
  await page.viewport(1100, 760);
  await using _app = await montarApp(servidor, "/explorar");
  await expect.element(trabalhos()).toBeVisible();
  expect(formaDaLista()).toBe("ao-lado");
  const alca = page.getByRole("separator", { name: "Largura de seus trabalhos" });
  (alca.element() as HTMLElement).focus();
  // Pelas setas, mais larga: não cabe mais ao lado, mas a lista fica enquanto o foco está na alça.
  await userEvent.keyboard("{ArrowRight}");
  await expect.poll(() => trabalhos().element().getBoundingClientRect().width).toBeGreaterThan(256);
  expect(formaDaLista()).toBe("ao-lado");
  await expect.element(alca).toHaveFocus();
  await userEvent.keyboard("{ArrowRight}");
  expect(formaDaLista()).toBe("ao-lado");

  // O foco sai da alça: a lista passa para cima, com o foco na alça dela.
  await userEvent.tab();
  await expect.poll(formaDaLista).toBe("por-cima");
  await expect.element(alca).toHaveFocus();
  expect(alca.element().closest("[data-lista-trabalhos]")?.getAttribute("data-lista-trabalhos")).toBe("por-cima");

  // De volta à largura padrão (Home), ela cabe e volta ao lado quando o ajuste termina.
  await userEvent.keyboard("{Home}");
  expect(formaDaLista()).toBe("por-cima");
  await userEvent.keyboard("{Escape}");
  await expect.poll(formaDaLista).toBe("ao-lado");
});

it("apagar a revisão atualiza “Seus trabalhos” sem navegar: mantendo as conversas e com a Lixeira", async () => {
  window.simplifica = ponteTeste({
    conexao: async () => ({ urlServidor: servidor.urlServidor, token: servidor.token }),
    escolherDocx: async () => servidor.ppc,
  });
  await page.viewport(1600, 900);
  await using app = await montarApp(servidor, "/");
  const { api, revisao } = app.contexto;
  const conversaDaRevisao = async (texto: string) => {
    const lista = (await revisao.revisar(servidor.ppc))!;
    revisao.sair();
    const { conversa } = await api.chamar((c) =>
      c["revisaoPpc.conversarSobre"]({ lista, provider: "claude", ppc: false, docx: false }),
    );
    await api.chamar((c) => c["conversa.enviar"]({ sessao: conversa, texto }));
    return conversa;
  };
  const apagarARevisao = async (lixeira: boolean) => {
    await page
      .getByRole("main")
      .getByRole("button", { name: /^Mais ações da revisão/ })
      .click();
    await page.getByRole("menuitem", { name: "Apagar esta revisão…" }).click();
    const confirmacao = page.getByRole("alertdialog", { name: /^Apagar a revisão/ });
    if (lixeira) await confirmacao.getByRole("checkbox").click();
    await confirmacao.getByRole("button", { name: "Apagar a revisão" }).click();
  };

  // Mantendo as conversas: sob a revisão, a conversa não repete a origem; solta, diz "revisão apagada", na
  // lista, sem sair da tela.
  await conversaDaRevisao("Sobre a revisão que fica sem PPC?");
  await app.roteador.navigate({ to: "/revisao-ppc" });
  const linha = trabalhos().getByRole("link", { name: /Sobre a revisão que fica sem PPC/ });
  await expect.poll(() => linha.element().closest("[data-trabalho]")).not.toBeNull();
  expect(linha.element().querySelector("[data-origem]")).toBeNull();
  await apagarARevisao(false);
  await expect.poll(() => linha.element().querySelector("[data-origem]")?.textContent).toBe("revisão apagada");
  expect(app.roteador.state.location.pathname).toBe("/revisao-ppc");

  // Com a Lixeira, a conversa sai da lista.
  await conversaDaRevisao("Sobre a revisão que vai para a Lixeira?");
  await app.roteador.navigate({ to: "/" });
  await app.roteador.navigate({ to: "/revisao-ppc" });
  const daLixeira = trabalhos().getByRole("link", { name: /Sobre a revisão que vai para a Lixeira/ });
  await expect.element(daLixeira).toBeVisible();
  await apagarARevisao(true);
  await expect.element(daLixeira).not.toBeInTheDocument();
  expect(app.roteador.state.location.pathname).toBe("/revisao-ppc");
  await expect.element(linha).toBeVisible();
});

it("botão direito e Arquivados: arquiva e desarquiva conversas, também com a lista por cima", async () => {
  await page.viewport(1600, 900);
  await using _app = await montarApp(servidor, "/");
  await pedir("Conversa para arquivar no contexto");
  const item = trabalhos().getByRole("link", { name: /Conversa para arquivar no contexto/ });
  await expect.element(item).toBeVisible();
  expect(trabalhos().getByRole("button", { name: "Selecionar" }).query()).toBeNull();

  // Botão direito abre o menu de contexto; Arquivar tira da lista ativa e mostra o rodapé "Arquivados".
  await userEvent.click(item, { button: "right" });
  await page.getByRole("menuitem", { name: "Arquivar" }).click();
  await expect.element(item).not.toBeInTheDocument();
  const rodape = trabalhos().getByRole("button", { name: /Arquivados/ });
  await expect.element(rodape).toBeVisible();
  semIngles();

  // Abre Arquivados, desarquiva pelo botão direito e volta automaticamente para "Seus trabalhos".
  await rodape.click();
  await expect.element(trabalhos().getByRole("heading", { name: "Arquivados" })).toBeVisible();
  const arquivado = trabalhos().getByRole("link", { name: /Conversa para arquivar no contexto/ });
  await expect.element(arquivado).toBeVisible();
  await userEvent.click(arquivado, { button: "right" });
  await page.getByRole("menuitem", { name: "Desarquivar" }).click();
  await expect.element(trabalhos().getByRole("heading", { name: "Arquivados" })).not.toBeInTheDocument();
  await expect.element(item).toBeVisible();
  semIngles();

  // Na janela estreita (lista por cima), clicar com o botão direito e apertar Esc fecha só o menu, sem fechar a lista.
  await page.viewport(800, 560);
  await expect.poll(formaDaLista).toBeUndefined();
  await userEvent.keyboard(ATALHO_B);
  await expect.element(trabalhos()).toBeVisible();
  await userEvent.click(item, { button: "right" });
  await expect.element(page.getByRole("menuitem", { name: "Arquivar" })).toBeVisible();
  expect(formaDaLista()).toBe("por-cima");
  await userEvent.keyboard("{Escape}");
  await expect.element(page.getByRole("menuitem", { name: "Arquivar" })).not.toBeInTheDocument();
  await expect.element(trabalhos()).toBeVisible();
  expect(formaDaLista()).toBe("por-cima");

  // Pelo botão ⋯ (descoberta/teclado), arquiva sem fechar a lista por cima.
  await trabalhos()
    .getByRole("button", { name: "Mais ações da conversa “Conversa para arquivar no contexto”" })
    .click();
  await page.getByRole("menuitem", { name: "Arquivar" }).click();
  await expect.element(trabalhos()).toBeVisible();
  await expect.element(item).not.toBeInTheDocument();
  await expect.element(trabalhos().getByRole("button", { name: /Arquivados/ })).toBeVisible();
});
