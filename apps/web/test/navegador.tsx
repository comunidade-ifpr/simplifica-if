/**
 * Apoio dos testes de navegador: os comandos do `vite.config.ts` (que rodam no Node) e a montagem do
 * app inteiro numa `div`, com o histórico na memória.
 */
import { createMemoryHistory } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { expect, vi } from "vite-plus/test";
import { commands, page, userEvent } from "vite-plus/test/browser";
import type { OpcoesServidorTeste, ServidorTeste } from "../vite.config.ts";
import { App } from "../src/App.tsx";
import type { OpcoesConexao } from "../src/conexao/Conexao.ts";
import type { OrigemConexao } from "../src/conexao/origem.ts";
import { inicializar, type OpcoesApp } from "../src/inicializar.ts";
import { criarRoteador } from "../src/router.ts";
import { type Achado, palavrasSuspeitas } from "./ingles.ts";
import { PRAZO_ESPERA } from "./prazo.ts";
import "@fontsource-variable/hanken-grotesk";
import "@fontsource-variable/source-serif-4";
import "../src/index.css";

declare module "vite-plus/test/browser" {
  interface BrowserCommands {
    /** Sobe o `test/servidor-teste.ts` aceitando a origem da página; definido no `vite.config.ts`. */
    iniciarServidorTeste: (opcoes: OpcoesServidorTeste) => Promise<ServidorTeste>;
    /** Grava `texto` num arquivo de uma pasta de tarefa, como a pessoa editando fora da conversa. */
    editarArquivoDeTarefa: (caminho: string, texto: string) => Promise<void>;
    /** Apaga um arquivo de uma pasta de tarefa, como a pessoa fora da conversa. */
    apagarArquivoDeTarefa: (caminho: string) => Promise<void>;
    /** Faz o Claude Code do servidor de teste "aparecer" (instalado e com login), ou em versão antiga. */
    simularInstalacaoClaude: (sinal: string, versao: "antigo" | "atual") => Promise<void>;
    /** Liga ou desliga, na página, o pedido de menos movimento do sistema. */
    reduzirMovimento: (reduzir: boolean) => Promise<void>;
  }
}

/**
 * Um servidor de teste para o arquivo (no topo dele: `const servidor = await iniciarServidorTeste()`). Ele sai
 * com o processo dos testes, nunca no fim do arquivo: os arquivos rodam em paralelo (`vite.config.ts`).
 */
export const iniciarServidorTeste = (opcoes: OpcoesServidorTeste = {}) => commands.iniciarServidorTeste(opcoes);
export const simularInstalacaoClaude = (sinal: string, versao: "antigo" | "atual" = "atual") =>
  commands.simularInstalacaoClaude(sinal, versao);
export const editarArquivoDeTarefa = (caminho: string, texto: string) => commands.editarArquivoDeTarefa(caminho, texto);
export const apagarArquivoDeTarefa = (caminho: string) => commands.apagarArquivoDeTarefa(caminho);
export const reduzirMovimento = (reduzir: boolean) => commands.reduzirMovimento(reduzir);

/**
 * `vi.waitFor` com o prazo da suíte (`test/prazo.ts`), o mesmo de `expect.element`: o padrão do Vitest, 1 s,
 * é curto com os arquivos rodando juntos. Para o que só confere, `expect.poll` já tem esse prazo; `aguardar` é
 * para quando a espera devolve um valor.
 */
export const aguardar = <T,>(conferir: () => T | Promise<T>): Promise<T> =>
  vi.waitFor(conferir, { timeout: PRAZO_ESPERA, interval: 50 });

/**
 * O relógio falso inteiro (temporizadores, quadros e data), até o fim do bloco: `using relogio = fakeTimers()`.
 * Para um componente montado sozinho; o app inteiro precisa do relógio de verdade para falar com o servidor. O
 * nome é o que a regra `no-frame-waits-in-browser-tests` do lint espera.
 */
export function fakeTimers() {
  vi.useFakeTimers();
  return {
    avancar: (ms: number) => void vi.advanceTimersByTime(ms),
    [Symbol.dispose]: () => void vi.useRealTimers(),
  };
}

/** Os lugares da tela que vários arquivos procuram, pelo nome acessível. */
export const painelAoLado = () => page.getByRole("complementary", { name: "Painel ao lado" });
export const listaDeTrabalhos = () => page.getByRole("navigation", { name: "Seus trabalhos" });

export const janelaConfiguracoes = () => page.getByRole("dialog", { name: "Configurações" });

/** Abre as Configurações pelo trilho e vai à seção; devolve o painel dela. */
export async function abrirConfiguracoes(secao = "Sua IA") {
  await page.getByRole("navigation", { name: "Lugares do app" }).getByRole("button", { name: "Configurações" }).click();
  await janelaConfiguracoes().getByRole("tab", { name: secao }).click();
  return janelaConfiguracoes().getByRole("tabpanel", { name: secao });
}

/** Abre a paleta (Ctrl+K) e devolve o campo dela, já com o foco. */
export async function abrirPaleta() {
  await userEvent.keyboard("{Control>}k{/Control}");
  const campo = page.getByRole("combobox", { name: "Buscar ou ir para…" });
  await expect.element(campo).toHaveFocus();
  return campo;
}

/**
 * Monta o app conectado ao servidor; `Symbol.asyncDispose` desmonta e fecha a conexão (como o app fechando:
 * a continuidade, se ligada, grava antes). A continuidade vem desligada: o servidor é de todos os testes do
 * arquivo, e um não deve voltar onde o outro parou; quem a testa a liga (`{ continuidade: true }`), e o app
 * volta depois de ela restaurar o que guardou.
 */
export async function montarApp(servidor: ServidorTeste, rota = "/", opcoesApp: OpcoesApp = {}) {
  return montarAppComOrigem(
    { tipo: "navegador", credenciais: { urlServidor: servidor.urlServidor, token: servidor.token } },
    rota,
    undefined,
    opcoesApp,
  );
}

/**
 * Outra conexão com o servidor, sem tela e sem a continuidade (não volta nem grava): como outra janela, ou para
 * preparar e ler pelo RPC o que o teste confere. `Symbol.asyncDispose` a fecha.
 */
export async function conectar(servidor: ServidorTeste) {
  const conexao = await inicializar(
    { tipo: "navegador", credenciais: { urlServidor: servidor.urlServidor, token: servidor.token } },
    undefined,
    { continuidade: false },
  );
  return { contexto: conexao.contexto, api: conexao.contexto.api, [Symbol.asyncDispose]: conexao.encerrar };
}

/**
 * Monta o app com uma origem qualquer: sem servidor (`ausente`), ou um endereço que não responde, para
 * ver os avisos de conexão.
 */
export async function montarAppComOrigem(
  origem: OrigemConexao,
  rota = "/",
  opcoes?: OpcoesConexao,
  opcoesApp: OpcoesApp = {},
) {
  const iniciado = await inicializar(origem, opcoes, { continuidade: opcoesApp.continuidade === true });
  const roteador = criarRoteador(createMemoryHistory({ initialEntries: [rota] }));
  const elemento = document.createElement("div");
  document.body.append(elemento);
  const raiz = createRoot(elemento);
  raiz.render(
    <StrictMode>
      <App contexto={iniciado.contexto} roteador={roteador} />
    </StrictMode>,
  );
  const app = {
    contexto: iniciado.contexto,
    roteador,
    async [Symbol.asyncDispose]() {
      raiz.unmount();
      elemento.remove();
      await iniciado.encerrar();
    },
  };
  // Com a continuidade, o app só volta depois de ela decidir o que volta: antes disso, fechar não grava nada,
  // e o que ela restaura viria por cima das primeiras ações do teste (com os arquivos rodando juntos, a
  // decisão pode demorar).
  if (opcoesApp.continuidade === true) {
    try {
      await expect.poll(() => iniciado.contexto.continuidade.obter().restaurando).toBe(false);
    } catch (erro) {
      await app[Symbol.asyncDispose]();
      throw erro;
    }
  }
  return app;
}

/**
 * Com `VITE_CAPTURAS=<pasta dentro do checkout>` no ambiente, grava a tela em `<pasta>/<nome>.png`, para a
 * revisão visual; sem a variável, nada.
 */
export async function capturar(nome: string): Promise<void> {
  const pasta = import.meta.env.VITE_CAPTURAS as string | undefined;
  if (pasta === undefined || pasta === "") return;
  // `target: "page"`, do provedor do Playwright e fora do tipo público: a tela como está, com a rolagem da
  // janela (sem ele, sai o `body` inteiro, do topo).
  const opcoes: Parameters<typeof page.screenshot>[0] & { readonly target: "page" } = {
    path: `${pasta}/${nome}.png`,
    target: "page",
  };
  await page.screenshot(opcoes);
}

/** Os atributos acessíveis cujo texto a pessoa ouve ou vê (leitor de tela, dica, campo vazio, imagem). */
const ATRIBUTOS_ACESSIVEIS = [
  "aria-label",
  "aria-description",
  "aria-roledescription",
  "aria-valuetext",
  "aria-placeholder",
  "title",
  "placeholder",
  "alt",
] as const;

/**
 * Texto técnico de propósito, que não se confere: "Detalhes técnicos" (menos o `summary`), comandos e
 * caminhos em `code`, `kbd` e `pre`.
 */
const TECNICO =
  "[data-texto-tecnico] > :not(summary), [data-texto-tecnico] > :not(summary) *, code, code *, kbd, pre, pre *";

/**
 * O texto da tela (M1.14): o visível (inclusive o só para leitor de tela, `sr-only`) e os atributos
 * acessíveis, mais o título da janela. Cada pedaço diz se é conteúdo (`[data-conteudo]`: a resposta
 * da IA, o texto da base, a mensagem da pessoa), onde só se confere o inglês, não o jargão.
 */
function textosDaTela(): ReadonlyArray<{ readonly texto: string; readonly conteudo: boolean }> {
  const textos: Array<{ texto: string; conteudo: boolean }> = [{ texto: document.title, conteudo: false }];
  const caminhante = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let no = caminhante.nextNode(); no !== null; no = caminhante.nextNode()) {
    const pai = no.parentElement;
    const texto = no.textContent?.trim() ?? "";
    if (pai === null || texto === "" || pai.closest("script, style") !== null || pai.matches(TECNICO)) continue;
    if (!pai.checkVisibility({ visibilityProperty: true })) continue;
    textos.push({ texto, conteudo: pai.closest("[data-conteudo]") !== null });
  }
  for (const elemento of document.body.querySelectorAll("*")) {
    if (elemento.matches(TECNICO)) continue;
    for (const atributo of ATRIBUTOS_ACESSIVEIS) {
      const valor = elemento.getAttribute(atributo);
      if (valor !== null && valor.trim() !== "")
        textos.push({ texto: valor, conteudo: elemento.closest("[data-conteudo]") !== null });
    }
  }
  return textos;
}

/** Os achados de inglês e jargão da tela atual (vazio se está tudo em português). */
function achadosDaTela(): ReadonlyArray<Achado> {
  return textosDaTela().flatMap(({ texto, conteudo }) =>
    palavrasSuspeitas(texto).filter((achado) => !conteudo || achado.motivo === "inglês"),
  );
}

/**
 * Nenhum texto em inglês nem jargão técnico na tela (M1.14): o visível, o só para leitor de tela e os
 * atributos acessíveis (`achadosDaTela`, com a lista de palavras e as exceções em `test/ingles.ts`).
 */
export function semIngles(): void {
  expect(achadosDaTela()).toEqual([]);
}
