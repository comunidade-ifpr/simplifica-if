// @effect-diagnostics nodeBuiltinImport:off -- a configuração do Vite roda no Node, antes de qualquer runtime do Effect
/**
 * O Vite+ (`vp`) da interface, como o `apps/web/vite.config.ts` do T3: React, TanStack Router com rotas
 * por arquivo e Tailwind 4 no build e no `vp dev`. Os testes daqui são os de navegador
 * (`src/**\/*.browser.test.tsx`), no Chromium headless pelo Playwright (`@vitest/browser-playwright`,
 * como o T3): o comando `iniciarServidorTeste` sobe o `test/servidor-teste.ts` num processo Node e
 * devolve as credenciais; a interface fala com ele por RPC. Os de Node (`src/**\/*.test.ts`,
 * `test/**\/*.test.ts`) são o projeto `web` do `pnpm test` da raiz.
 *
 * O lint e a formatação são os da raiz (`vite.config.ts` do repositório).
 */
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import type * as NodeNet from "node:net";
import * as NodePath from "node:path";
import * as NodeReadline from "node:readline";
import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite-plus";
import { playwright } from "vite-plus/test/browser-playwright";
import { defineProject, type TestProjectInlineConfiguration } from "vite-plus/test/config";
import "vite-plus/test/config";
import { PRAZO_ESPERA } from "./test/prazo.ts";

/** A porta do `vp dev`; o servidor local precisa aceitar esta origem (`--origem`). */
export const PORTA_DEV = 5190;

const SERVIDOR_TESTE = new URL("./test/servidor-teste.ts", import.meta.url).pathname;

/** A linha de partida do `test/servidor-teste.ts`. */
export interface ServidorTeste {
  readonly porta: number;
  readonly urlServidor: string;
  readonly token: string;
  /** Uma pasta de trabalho temporária, que existe. */
  readonly pasta: string;
  /** Um PPC sintético em DOCX, dentro de `pasta`. */
  readonly ppc: string;
  /** O mesmo PPC corrigido, em `pasta/salvo/`, para testar a importação de nova versão do PPC. */
  readonly ppcSalvo: string;
  /** Um documento em Markdown, dentro de `pasta`, para anexar às tarefas. */
  readonly parecer: string;
  /** Uma imagem PNG (a tela do Início), dentro de `pasta`, para anexar às conversas. */
  readonly imagem: string;
  /** A raiz das pastas de tarefa (no app, Documentos/Simplifica IF). */
  readonly pastaTrabalhos: string;
  /** Com `claudeAusente`, o arquivo que faz o Claude Code "aparecer" (`simularInstalacaoClaude`). */
  readonly sinalClaude: string;
}

/** Os servidores de teste abertos pelos testes de navegador, por origem do pedido. */
const servidores = new Set<NodeChildProcess.ChildProcess>();

/** Como o servidor de teste começa (`test/servidor-teste.ts`). */
export interface OpcoesServidorTeste {
  /** Quanto o login simulado fica em `aguardando`, em ms. */
  readonly atrasoLogin?: number;
  /** O primeiro uso (boas-vindas, aviso) por fazer; sem a opção, já feito. */
  readonly primeiroUso?: boolean;
  /** O Claude Code ausente até o teste simular a instalação (`simularInstalacaoClaude`). */
  readonly claudeAusente?: boolean;
  /** O repositório da curadoria (`dono/repo`) para "Isto está errado" (M1.12); sem ele, `null`. */
  readonly curadoria?: string;
  /** No lugar das tarefas do checkout, as de teste do `servidor-teste.ts` (link, módulo e duas de conversa). */
  readonly tarefasDeTeste?: boolean;
  /** As normas que regem o Técnico em Enfermagem, na fixture (`inserirRegencia`). */
  readonly regencia?: boolean;
  /** Uma cópia deste `kb.sqlite` no lugar da fixture: a base real, para as capturas da revisão visual. */
  readonly banco?: string;
}

/**
 * O intervalo, em ms, entre os pedaços da resposta e os passos da instalação simulados nos testes: curto, para a
 * suíte não esperar o texto chegar aos poucos (o `servidor:teste` à mão fica com os 60 ms do padrão).
 */
const PASSO_TESTE = 10;

/** Sobe o `apps/server` de teste aceitando `origem` e devolve a linha de partida dele. */
function iniciarServidorTeste(origem: string, opcoes: OpcoesServidorTeste) {
  const processo = NodeChildProcess.spawn(
    process.execPath,
    [
      SERVIDOR_TESTE,
      "--origem",
      origem,
      "--atraso-login",
      String(opcoes.atrasoLogin ?? 1500),
      "--passo",
      String(PASSO_TESTE),
      ...(opcoes.primeiroUso === true ? ["--primeiro-uso"] : []),
      ...(opcoes.claudeAusente === true ? ["--claude-ausente"] : []),
      ...(opcoes.curadoria === undefined ? [] : ["--curadoria", opcoes.curadoria]),
      ...(opcoes.tarefasDeTeste === true ? ["--tarefas-de-teste"] : []),
      ...(opcoes.regencia === true ? ["--regencia"] : []),
      ...(opcoes.banco === undefined ? [] : ["--banco", opcoes.banco]),
    ],
    { stdio: ["pipe", "pipe", "inherit"] },
  );
  servidores.add(processo);
  processo.once("exit", () => servidores.delete(processo));
  // Os servidores não seguram o processo dos testes: no fim, ele sai e os para (`pararServidores`).
  processo.unref();
  for (const fluxo of [processo.stdin, processo.stdout]) (fluxo as NodeNet.Socket | null)?.unref();
  return new Promise<ServidorTeste>((resolve, reject) => {
    const linhas = NodeReadline.createInterface({ input: processo.stdout! });
    linhas.once("line", (linha) => resolve(JSON.parse(linha)));
    processo.once("exit", (codigo) => reject(new Error(`o servidor de teste saiu com o código ${codigo}`)));
  });
}

// Os servidores de teste saem só aqui, com o processo dos testes. Os arquivos de navegador rodam em
// paralelo, cada um com o seu servidor: nenhum teste para servidores, porque pararia os dos outros arquivos
// no meio (não há comando para isso).
const pararServidores = () => {
  for (const processo of servidores) processo.kill("SIGTERM");
};
process.once("exit", pararServidores);

/** Os comandos dos testes só mexem em arquivo de uma pasta de tarefa. */
const conferirPastaDeTarefa = (caminho: string) => {
  if (!/[\\/]Simplifica IF[\\/][^\\/]+[\\/]/.test(caminho) || caminho.includes(".."))
    throw new Error(`fora das pastas de tarefa: ${caminho}`);
};

const navegador = {
  extends: true,
  // O servidor dos testes herda o `strictPort` do `vp dev`: com outra execução em curso (outro terminal, outro
  // agente), ele fica com a porta seguinte, em vez de falhar.
  server: { strictPort: false },
  // Como no T3: as dependências pré-empacotadas antes do primeiro teste, para o Vite não recarregar a página
  // no meio da execução quando descobre uma nova.
  optimizeDeps: {
    include: [
      "vite-plus/test/browser",
      "react",
      "react-dom/client",
      "@tanstack/react-router",
      "@base-ui/react/alert-dialog",
      "@base-ui/react/context-menu",
      "@base-ui/react/dialog",
      "@base-ui/react/field",
      "@base-ui/react/input",
      "@base-ui/react/menu",
      "@base-ui/react/merge-props",
      "@base-ui/react/popover",
      "@base-ui/react/radio",
      "@base-ui/react/radio-group",
      "@base-ui/react/select",
      "@base-ui/react/tooltip",
      "@base-ui/react/use-render",
      "class-variance-authority",
      "lucide-react",
      "react-markdown",
      "remark-gfm",
      "tailwind-merge",
    ],
  },
  test: {
    name: "navegador",
    include: ["src/**/*.browser.test.{ts,tsx}"],
    setupFiles: ["./test/preparacao-navegador.ts"],
    // O prazo de `expect.element` e `expect.poll` (o padrão é 1 s): com os arquivos rodando juntos, a revisão
    // prévia de um PPC e a primeira resposta passam de 1 s, e o teste falhava sem defeito. O que já está na
    // tela continua resolvendo na hora; só a falha de verdade demora mais a aparecer.
    expect: { poll: { timeout: PRAZO_ESPERA } },
    browser: {
      enabled: true,
      headless: true,
      provider: playwright(),
      instances: [{ browser: "chromium" }],
      screenshotFailures: false,
      commands: {
        iniciarServidorTeste: async ({ page }, opcoes: OpcoesServidorTeste) =>
          iniciarServidorTeste(new URL(page.url()).origin, opcoes),
        /** A pessoa instalou o Claude Code (o `antigo` não serve ao app) e entrou na conta: o sinal do servidor de teste. */
        simularInstalacaoClaude: async (_contexto, sinal: string, versao: "antigo" | "atual") => {
          if (!sinal.endsWith(`${NodePath.sep}claude-instalado`)) throw new Error(`não é o sinal do Claude: ${sinal}`);
          NodeFS.writeFileSync(sinal, versao);
        },
        /** Simula a pessoa editando no Word um arquivo de uma pasta de tarefa (só dentro de "Simplifica IF/"). */
        editarArquivoDeTarefa: async (_contexto, caminho: string, texto: string) => {
          conferirPastaDeTarefa(caminho);
          NodeFS.writeFileSync(caminho, texto);
        },
        /** Simula a pessoa apagando um arquivo de uma pasta de tarefa. */
        apagarArquivoDeTarefa: async (_contexto, caminho: string) => {
          conferirPastaDeTarefa(caminho);
          NodeFS.rmSync(caminho);
        },
        /** A pessoa pediu menos movimento ao sistema (`prefers-reduced-motion`); `false` volta ao do navegador. */
        reduzirMovimento: async ({ page }, reduzir: boolean) => {
          await page.emulateMedia({ reducedMotion: reduzir ? "reduce" : null });
        },
      },
    },
  },
} satisfies TestProjectInlineConfiguration;

export default defineConfig({
  base: "./",
  plugins: [
    tanstackRouter({ target: "react", autoCodeSplitting: true, generatedRouteTree: "./src/routeTree.gen.ts" }),
    react(),
    tailwindcss(),
  ],
  resolve: {
    tsconfigPaths: true,
    dedupe: ["react", "react-dom"],
  },
  server: {
    host: "localhost",
    port: PORTA_DEV,
    strictPort: true,
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    // `main.tsx` espera a conexão com `await` no topo do módulo.
    target: "es2022",
    sourcemap: true,
    // Os pacotes de terceiros do bundle, que o build do desktop junta no `LICENCAS.md` do instalador
    // (`apps/desktop/scripts/licencas.ts`, `LICENCAS_WEB`).
    license: { fileName: ".vite/licencas.json" },
  },
  test: {
    testTimeout: 30_000,
    hookTimeout: 30_000,
    allowOnly: !process.env.CI,
    retry: 0,
    projects: [defineProject(navegador)],
  },
});
