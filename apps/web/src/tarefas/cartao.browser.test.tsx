/**
 * O cartão de uma tarefa de link no Chromium, sem servidor: ↗ junto ao título, o domínio de destino só na
 * dica, chips de autoria e mantenedor com iniciais e popover no cartão do catálogo (sem o usuário do GitHub,
 * e clicar no chip abre o mini cartão sem disparar o link do cartão) e ocultos no compacto; abre pelo
 * caminho de link externo do app (a ponte do desktop), sem navegar a janela do app; se o link não abre, o
 * cartão diz e a falha vai para o log.
 */
import type { ContribuidorTarefa, ResumoTarefa } from "@simplifica-if/contratos-app";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { palavrasSuspeitas } from "../../test/ingles.ts";
import { ponteTeste } from "../../test/ponte.ts";
import "../index.css";
import { CartaoTarefa } from "./CartaoTarefa.tsx";

const montados: Array<() => void> = [];
afterEach(() => {
  for (const desmontar of montados.splice(0)) desmontar();
});

function montar(elemento: React.ReactNode) {
  const conteiner = document.createElement("div");
  document.body.append(conteiner);
  const raiz = createRoot(conteiner);
  raiz.render(elemento);
  montados.push(() => {
    raiz.unmount();
    conteiner.remove();
  });
}

const PESSOA: ContribuidorTarefa = {
  id: "pessoa-de-teste",
  nome: "Pessoa de Teste",
  tipo: "pessoa",
  descricao: "Professora · Campus de Teste",
  email: "pessoa.teste@ifpr.edu.br",
  github: "pessoa-de-teste",
};

const COMISSAO: ContribuidorTarefa = {
  id: "comissao-de-teste",
  nome: "Comissão de Teste",
  tipo: "unidade",
  descricao: "Diretoria de Teste · PROENS",
};

const tarefaDeLink = (requerLogin: boolean): ResumoTarefa => ({
  id: "calendario-academico",
  titulo: "Consultar o calendário acadêmico",
  resumo: "Abre o calendário letivo do campus no sistema da instituição.",
  area: "ensino",
  publico: [],
  situacao: "estavel",
  mantenedor: PESSOA,
  autoria: [],
  abre: { tipo: "link", url: "https://calendario.example.org/letivo?ano=2026", requerLogin },
});

it("o cartão de link: ↗ no título, o domínio na dica, chips com popover sem disparar o link, e abre pela ponte do desktop", async () => {
  const abrirExterno = vi.fn(async (_url: string) => {});
  window.simplifica = ponteTeste({ abrirExterno });
  const endereco = window.location.href;
  montar(<CartaoTarefa tarefa={{ ...tarefaDeLink(true), autoria: [COMISSAO] }} />);

  const link = page.getByRole("link", { name: /^Consultar o calendário acadêmico \(abre no navegador\)/ });
  await expect
    .element(link)
    .toHaveAttribute("title", "Abre no navegador: calendario.example.org (pede o seu login de lá)");
  const cartao = document.querySelector<HTMLElement>('[data-tarefa="calendario-academico"]')!;
  // O domínio fica só na dica, e o usuário do GitHub não aparece; os chips de autoria e mantenedor aparecem.
  expect(cartao.textContent).not.toMatch(/calendario\.example\.org|pessoa-de-teste/);
  expect(cartao.querySelector('[data-contribuidor="comissao-de-teste"]')?.textContent).toContain("Comissão de Teste");
  expect(cartao.querySelector('[data-contribuidor="pessoa-de-teste"]')?.textContent).toContain("Pessoa de Teste");
  expect(palavrasSuspeitas(cartao.textContent ?? "")).toEqual([]);

  // Clicar no chip abre o mini cartão do contribuidor sem abrir o link da tarefa.
  await page.getByRole("button", { name: "Pessoa de Teste" }).click();
  await expect.element(page.getByText("Professora · Campus de Teste")).toBeVisible();
  await expect.element(page.getByText("Mantém esta tarefa")).toBeVisible();
  expect(abrirExterno).not.toHaveBeenCalled();

  // O e-mail institucional dentro do popover abre pela ponte externa (mailto:).
  await page.getByRole("link", { name: "pessoa.teste@ifpr.edu.br" }).click();
  await expect.poll(() => abrirExterno).toHaveBeenCalledExactlyOnceWith("mailto:pessoa.teste@ifpr.edu.br");

  await userEvent.keyboard("{Escape}");
  // Clicar na área de "Mantida por" (fora dos chips) atravessa o pointer-events-none e aciona o link do cartão.
  await page.getByText("Mantida por").click({ force: true });
  await expect.poll(() => abrirExterno).toHaveBeenLastCalledWith("https://calendario.example.org/letivo?ano=2026");
  // O link não troca a página do app.
  expect(window.location.href).toBe(endereco);
});

it("sem autoria mostra só quem mantém; no cartão compacto do Início não mostra crédito", async () => {
  montar(
    <>
      <CartaoTarefa tarefa={tarefaDeLink(false)} />
      <CartaoTarefa compacto tarefa={{ ...tarefaDeLink(false), id: "compacto", autoria: [COMISSAO] }} />
    </>,
  );
  await expect.element(page.getByRole("button", { name: "Pessoa de Teste" })).toBeVisible();
  const normal = document.querySelector<HTMLElement>('[data-tarefa="calendario-academico"]');
  expect(normal?.querySelector("[data-mantenedor]")?.textContent).toContain("Mantida por");
  const compacto = document.querySelector<HTMLElement>('[data-tarefa="compacto"]');
  expect(compacto?.querySelector("[data-mantenedor]")).toBeNull();
  expect(compacto?.textContent).not.toMatch(/Pessoa de Teste|Comissão de Teste/);
});

it("sem login no destino, a dica não fala em login", async () => {
  montar(<CartaoTarefa tarefa={tarefaDeLink(false)} />);
  const cartao = page.getByRole("link", { name: /^Consultar o calendário acadêmico/ });
  await expect.element(cartao).toHaveAttribute("title", "Abre no navegador: calendario.example.org");
});

it("o cartão tem borda e fundo de cartão, e o foco do teclado aparece", async () => {
  montar(<CartaoTarefa tarefa={tarefaDeLink(false)} />);
  const link = page.getByRole("link", { name: /^Consultar o calendário acadêmico/ });
  await expect.element(link).toBeVisible();
  const cartao = document.querySelector<HTMLElement>('[data-tarefa="calendario-academico"]')!;
  const estilo = getComputedStyle(cartao);
  expect(estilo.borderTopWidth).toBe("1px");
  expect(estilo.backgroundColor).not.toBe("rgba(0, 0, 0, 0)");
  const semFoco = estilo.boxShadow;
  await userEvent.tab();
  await expect.element(link).toHaveFocus();
  // O anel do foco soma-se à sombra do cartão.
  await expect.poll(() => getComputedStyle(cartao).boxShadow).not.toBe(semFoco);
});

it("link que não abre: o cartão diz, e a falha vai para o log do app só com o destino", async () => {
  const registrarErro = vi.fn(async (_linha: string) => {});
  window.simplifica = ponteTeste({
    abrirExterno: async () => {
      throw new Error("sem navegador padrão");
    },
    registrarErro,
  });
  montar(<CartaoTarefa tarefa={tarefaDeLink(false)} />);
  const cartao = page.getByRole("link", { name: /^Consultar o calendário acadêmico/ });
  await expect.element(cartao).toBeVisible();
  expect(document.querySelector("[data-erro-link]")).toBeNull();

  await cartao.click();
  await expect
    .element(page.getByRole("alert"))
    .toHaveTextContent("Não foi possível abrir calendario.example.org no navegador. Tente de novo.");
  await expect.poll(() => registrarErro).toHaveBeenCalledOnce();
  const linha = registrarErro.mock.calls[0]![0];
  expect(linha).toContain("tarefa de link: não abriu calendario.example.org");
  expect(linha).toContain("sem navegador padrão");
  // A consulta da URL não vai para o log.
  expect(linha).not.toContain("ano=2026");
});
