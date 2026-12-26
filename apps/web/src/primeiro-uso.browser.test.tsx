/**
 * O primeiro uso (M1.8) no Chromium, com o app conectado ao `apps/server` de teste: as boas-vindas em tela
 * cheia (o aviso de uso, conectar a IA, o perfil e a tarefa de exemplo), o perfil e "Rever as boas-vindas"
 * em Configurações, qualquer rota levando às boas-vindas enquanto o primeiro uso está por fazer, e a recusa
 * do servidor quando a interface deixa passar uma conversa sem o aviso aceito.
 */
import type { Preferencias } from "@simplifica-if/contratos-app";
import * as Effect from "effect/Effect";
import { expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import {
  abrirConfiguracoes,
  capturar,
  iniciarServidorTeste,
  janelaConfiguracoes,
  montarApp,
  painelAoLado,
  semIngles,
  simularInstalacaoClaude,
} from "../test/navegador.tsx";
import type { Api } from "./conexao/api.ts";
import type { ContextoApp } from "./contexto.tsx";

const [porFazer, comClaudeAusente, semClaude] = await Promise.all([
  // O primeiro uso por fazer; ninguém aceita o aviso neste servidor.
  iniciarServidorTeste({ atrasoLogin: 120, primeiroUso: true }),
  // Só do teste das boas-vindas, que as conclui: o Claude Code ausente até a pessoa "instalar"
  // (`simularInstalacaoClaude`), enquanto o app espera o "Já fiz, conferir".
  iniciarServidorTeste({ atrasoLogin: 300, primeiroUso: true, claudeAusente: true }),
  // Só do teste das boas-vindas revistas: sem o Claude Code, com o ChatGPT que o teste conecta.
  iniciarServidorTeste({ atrasoLogin: 120, claudeAusente: true }),
]);

/** Das boas-vindas ao exemplo, sem mexer nas IAs do passo 1 e pulando o perfil: a pessoa não abre o cartão de nenhuma outra IA. */
async function pularAteOExemplo(
  claude: "Não instalado" | "Conectado" = "Não instalado",
  // "Pular" com a IA pronta; "Pular, conecto depois" sem ela.
  seguir: RegExp | "Continuar" = /^Pular/,
) {
  await page.getByRole("button", { name: "Entendi, continuar" }).click();
  await expect.element(page.getByRole("radio", { name: /Claude/ })).toHaveAttribute("aria-checked", "true");
  await expect.element(page.getByRole("region", { name: "Claude" }).getByText(claude)).toBeVisible();
  await page.getByRole("button", { name: seguir }).click();
  await expect.element(page.getByRole("heading", { name: "Conte quem você é" })).toBeVisible();
  await page.getByRole("button", { name: "Pular", exact: true }).click();
  return page.getByRole("region", { name: "Conferir a fundamentação normativa de um trecho" });
}

it("Boas-vindas: aviso, conectar a IA (Claude guiado e Codex), perfil, tarefa de exemplo e Configurações", async () => {
  await page.viewport(1280, 860);
  await using app = await montarApp(comClaudeAusente, "/");
  const trilho = page.getByRole("navigation", { name: "Lugares do app" });

  // O Início leva às boas-vindas, em tela cheia: só o logo, sem o trilho, a lista, a busca nem o painel.
  await expect.element(page.getByRole("heading", { name: "Boas-vindas ao Simplifica IF" })).toBeVisible();
  expect(app.roteador.state.location.pathname).toBe("/boas-vindas");
  await expect.element(page.getByRole("img", { name: "Simplifica IF" }).first()).toBeInTheDocument();
  expect(trilho.query()).toBeNull();
  expect(page.getByRole("button", { name: "Buscar ou ir para…" }).query()).toBeNull();
  expect(page.getByRole("button", { name: "Painel ao lado" }).query()).toBeNull();
  expect(page.getByRole("button", { name: "Fechar" }).query()).toBeNull();
  // O aviso de uso: três frases à vista, o resto em "Saber mais".
  const aviso = page.getByRole("region", { name: "O que vai para a IA" });
  await expect.element(aviso.getByText(/sua conta pessoal .*não um serviço do IFPR/)).toBeVisible();
  await expect.element(aviso.getByText("Não envie dados pessoais nem documentos de acesso restrito.")).toBeVisible();
  await expect.element(aviso.getByText(/A IA pode errar: confira a fonte/)).toBeVisible();
  await expect.element(aviso.getByText(/os arquivos da pasta da tarefa/)).not.toBeVisible();
  semIngles();
  await capturar("10-boas-vindas-aviso");
  await aviso.getByText("Saber mais").click();
  await expect.element(aviso.getByText(/o que vai junto com a pergunta/)).toBeVisible();
  await expect.element(aviso.getByText(/os arquivos da pasta da tarefa/)).toBeVisible();
  await expect.element(aviso.getByText(/também pode ficar guardado pela empresa dela/)).toBeVisible();
  // Outra rota, antes do "Entendi": a moldura traz de volta às boas-vindas.
  await app.roteador.navigate({ to: "/explorar" });
  await expect.poll(() => app.roteador.state.location.pathname).toBe("/boas-vindas");
  await page.getByRole("button", { name: "Entendi, continuar" }).click();

  // Passo 1, Claude: o passo guiado, sem baixar nada pelo app. Os passos são um indicador, não botões.
  await expect.element(page.getByRole("heading", { name: "Conecte a sua IA" })).toBeVisible();
  const passos = page.getByRole("list", { name: "Passos das boas-vindas" });
  await expect.element(passos.getByRole("listitem").first()).toHaveAttribute("aria-current", "step");
  expect(passos.getByRole("button").query()).toBeNull();
  const claude = page.getByRole("region", { name: "Claude" });
  await expect.element(claude.getByRole("button", { name: "Abrir a página de instalação" })).toBeVisible();
  expect(claude.getByLabelText("Comando de instalação").element().textContent).toMatch(/^curl .*claude\.ai\/install/);
  expect(claude.getByLabelText("Comando de login").element().textContent).toBe("claude");
  // "Já fiz, conferir" antes de instalar: diz o que falta.
  await claude.getByRole("button", { name: "Já fiz, conferir" }).click();
  await expect.element(claude.getByText(/Ainda não encontramos o Claude Code/)).toBeVisible();
  await capturar("11-boas-vindas-claude");
  // Um Claude Code antigo demais: o mesmo passo, agora para atualizar, e nada se afirma do login.
  await simularInstalacaoClaude(comClaudeAusente.sinalClaude, "antigo");
  await claude.getByRole("button", { name: "Já fiz, conferir" }).click();
  await expect.element(claude.getByText("Versão antiga")).toBeVisible();
  await expect.element(claude.getByText(/tem o Claude Code 2\.1\.30, e o app precisa do 2\.1\.326/)).toBeVisible();
  await expect.element(claude.getByText(/ainda é o 2\.1\.30/)).toBeVisible();
  await expect.element(claude.getByLabelText("Comando de instalação")).toBeVisible();
  expect(claude.getByText("Sem login").query()).toBeNull();
  semIngles();
  await capturar("11-boas-vindas-claude-antigo");
  // A pessoa instala e entra; o app confere e segue.
  await simularInstalacaoClaude(comClaudeAusente.sinalClaude);
  await claude.getByRole("button", { name: "Já fiz, conferir" }).click();
  await expect.element(page.getByText("Pronto: Claude conectado.")).toBeVisible();
  await expect.element(claude.getByText("Conectado")).toBeVisible();

  // Passo 1, ChatGPT: o app instala e faz o login.
  await page.getByRole("radio", { name: /ChatGPT/ }).click();
  const codex = page.getByRole("region", { name: "ChatGPT (Codex)" });
  await codex.getByRole("button", { name: "Instalar" }).click();
  await codex.getByRole("button", { name: "Entrar" }).click();
  await expect.element(page.getByText("Pronto: ChatGPT conectado.")).toBeVisible();
  semIngles();
  await capturar("12-boas-vindas-ia");
  await page.getByRole("button", { name: "Continuar" }).click();

  // Passo 2: o perfil, na ordem do SUAP (sem os cursos).
  await expect.element(page.getByRole("heading", { name: "Conte quem você é" })).toBeVisible();
  await expect.element(page.getByText(/fica só neste computador/)).toBeVisible();
  await expect.element(page.getByText("Seus cursos")).not.toBeInTheDocument();
  await userEvent.selectOptions(page.getByLabelText("Campus ou pró-reitoria"), "curitiba");
  await expect.element(page.getByRole("option", { name: "Pró-Reitoria de Ensino (PROENS)" })).toBeInTheDocument();
  await page.getByRole("radio", { name: "Docente" }).click();
  // Docente: o cargo vem sugerido (professor EBTT).
  await expect.element(page.getByLabelText("Cargo")).toHaveValue("professor-ebtt");
  await page.getByRole("radio", { name: "Coordenação de Curso" }).click();
  semIngles();
  await capturar("13-boas-vindas-perfil");
  await page.getByRole("button", { name: "Salvar e continuar" }).click();

  // Passo 3: para a coordenação, revisar um PPC vem primeiro; a conversa de exemplo, depois.
  await expect.element(page.getByRole("heading", { name: "Experimente uma tarefa" })).toBeVisible();
  await expect.element(page.getByText("As outras ficam em Tarefas, no catálogo.", { exact: false })).toBeVisible();
  const ppc = page.getByRole("region", { name: "Revisar um PPC" });
  await expect.element(ppc.getByText("Sugerida")).toBeVisible();
  await expect.element(ppc.getByText(/não gasta o limite da sua assinatura/)).toBeVisible();
  const conferir = page.getByRole("region", { name: "Conferir a fundamentação normativa de um trecho" });
  await expect.element(conferir.getByText(/Usa pouco do limite da sua assinatura/)).toBeVisible();
  semIngles();
  await capturar("14-boas-vindas-exemplo");
  await conferir.getByRole("button", { name: "Fazer agora" }).click();
  const mensagens = page.getByRole("log", { name: "Mensagens" });
  await expect.element(mensagens.getByText(/Confira a fundamentação normativa deste trecho de PPC/)).toBeVisible();

  // O Início: a linha do perfil, sem voltar às boas-vindas; sem lembrete de dado pessoal ao lado do anexo
  // (o aviso de uso do primeiro uso basta).
  await app.roteador.navigate({ to: "/" });
  await expect.element(page.getByText("Coordenação de Curso · Campus Curitiba")).toBeVisible();
  await expect.element(page.getByText(/Não anexe/)).not.toBeInTheDocument();
  await capturar("15-inicio-com-perfil");
  await trilho.getByRole("link", { name: "Tarefas", exact: true }).click();
  await expect.element(page.getByRole("main").getByRole("link", { name: /Revisar um PPC/ })).toBeVisible();
  await expect
    .element(page.getByRole("main").getByRole("link", { name: /Conferir a fundamentação normativa/ }))
    .toBeVisible();

  // Configurações › Seu perfil: o salvo, editar e apagar; "Rever as boas-vindas".
  await abrirConfiguracoes("Seu perfil");
  await expect.element(page.getByText("Salvo: Coordenação de Curso · Campus Curitiba.")).toBeVisible();
  // Com o perfil salvo, o formulário só abre ao editar.
  expect(page.getByRole("radio", { name: "Técnico-administrativo" }).query()).toBeNull();
  await page.getByRole("button", { name: "Editar o perfil" }).click();
  await page.getByRole("radio", { name: "Técnico-administrativo" }).click();
  await userEvent.selectOptions(page.getByLabelText("Cargo"), "pedagogo");
  await page.getByRole("radio", { name: "Nenhuma das opções" }).click();
  await page.getByRole("button", { name: "Salvar o perfil" }).click();
  await expect.element(page.getByText("Salvo: Pedagogo · Campus Curitiba.")).toBeVisible();
  await expect.element(page.getByRole("button", { name: "Rever as boas-vindas" })).toBeVisible();
  semIngles();
  await capturar("16-configuracoes");
  await page.getByRole("button", { name: "Apagar o perfil" }).click();
  await expect.element(page.getByText("Nenhum perfil salvo.")).toBeVisible();
  // "Rever as boas-vindas" abre a mesma tela cheia, agora com "Fechar", que volta à tela em que se estava.
  await page.getByRole("button", { name: "Rever as boas-vindas" }).click();
  await expect.element(page.getByRole("heading", { name: "Boas-vindas ao Simplifica IF" })).toBeVisible();
  expect(trilho.query()).toBeNull();
  await page.getByRole("button", { name: "Fechar" }).click();
  await expect.poll(() => app.roteador.state.location.pathname).toBe("/tarefas");
  await expect.element(page.getByRole("heading", { name: "Catálogo de tarefas", level: 1 })).toBeVisible();
  await app.roteador.navigate({ to: "/" });
  await expect.element(page.getByRole("button", { name: /Preencha seu perfil/ })).toBeVisible();
});

it("Boas-vindas revistas: o exemplo usa a IA já conectada, mesmo pulando o passo 1, menos a que a pessoa desligou", async () => {
  await page.viewport(1280, 860);
  {
    await using _app = await montarApp(semClaude, "/boas-vindas");
    await page.getByRole("button", { name: "Entendi, continuar" }).click();
    await page.getByRole("radio", { name: /ChatGPT/ }).click();
    const codex = page.getByRole("region", { name: "ChatGPT (Codex)" });
    await codex.getByRole("button", { name: "Instalar" }).click();
    await codex.getByRole("button", { name: "Entrar" }).click();
    await expect.element(page.getByText("Pronto: ChatGPT conectado.")).toBeVisible();
  }
  // O app aberto de novo: o passo 1 volta a começar no Claude, que este computador não tem.
  {
    await using app = await montarApp(semClaude, "/boas-vindas");
    const { api } = app.contexto;
    await api.chamar((c) => c["preferencias.usarIa"]({ provider: "codex", usar: false }));
    await expect.element((await pularAteOExemplo()).getByText(/^Conecte uma IA no passo 1/)).toBeVisible();
    await api.chamar((c) => c["preferencias.usarIa"]({ provider: "codex", usar: true }));
  }
  {
    await using _app = await montarApp(semClaude, "/boas-vindas");
    const exemplo = await pularAteOExemplo();
    await expect.element(exemplo.getByRole("button", { name: "Fazer agora" })).toBeVisible();
    await capturar("20-boas-vindas-exemplo-chatgpt-pronto");
  }
  // O Claude pronto, mas desligado no app: a pré-seleção dele não conta como escolha.
  await simularInstalacaoClaude(semClaude.sinalClaude);
  const providers = async ({ api }: Pick<ContextoApp, "api">) =>
    (await api.chamar((c) => c["conversa.listar"]({}))).map((conversa) => conversa.provider);
  {
    await using app = await montarApp(semClaude, "/boas-vindas");
    await app.contexto.api.chamar((c) => c["preferencias.usarIa"]({ provider: "claude", usar: false }));
    await (await pularAteOExemplo("Conectado")).getByRole("button", { name: "Fazer agora" }).click();
    await expect
      .element(page.getByRole("log", { name: "Mensagens" }).getByText(/Confira a fundamentação/))
      .toBeVisible();
    expect(await providers(app.contexto)).toEqual(["codex"]);
  }
  // "Continuar" com ele é escolha: o exemplo vai com o Claude.
  await using app = await montarApp(semClaude, "/boas-vindas");
  const exemplo = await pularAteOExemplo("Conectado", "Continuar");
  await exemplo.getByRole("button", { name: "Fazer agora" }).click();
  await expect.element(page.getByRole("log", { name: "Mensagens" }).getByText(/Confira a fundamentação/)).toBeVisible();
  expect((await providers(app.contexto)).toSorted()).toEqual(["claude", "codex"]);
});

it("Primeiro uso por fazer: qualquer rota leva às boas-vindas, sem a moldura", async () => {
  await page.viewport(1280, 860);
  await using app = await montarApp(porFazer, "/tarefas");
  await expect.element(page.getByRole("heading", { name: "Boas-vindas ao Simplifica IF" })).toBeVisible();
  expect(app.roteador.state.location.pathname).toBe("/boas-vindas");
  expect(page.getByRole("heading", { name: "Catálogo de tarefas", level: 1 }).query()).toBeNull();
  expect(page.getByRole("navigation", { name: "Lugares do app" }).query()).toBeNull();
  expect(page.getByRole("button", { name: "Fechar" }).query()).toBeNull();
  // Nem a paleta nem as Configurações se abrem por cima das boas-vindas.
  await userEvent.keyboard("{Control>}k{/Control}");
  await userEvent.keyboard("{Control>},{/Control}");
  expect(janelaConfiguracoes().query()).toBeNull();
  expect(page.getByRole("dialog", { name: "Buscar ou ir para…" }).query()).toBeNull();
  semIngles();
});

it("Aviso de uso: a recusa do servidor chega à conversa ao lado, sem perder o texto", async () => {
  // A interface lê as preferências como se o primeiro uso estivesse feito (a moldura completa abre); o
  // servidor, que não tem o aviso aceito, recusa a conversa: a defesa que fica quando a interface erra.
  await page.viewport(1440, 900);
  await using app = await montarApp(
    porFazer,
    `/explorar/ver?link=${encodeURIComponent("ifpr://norma/br/cne-cp/res/2026/2")}`,
  );
  // Antes do primeiro efeito do app: a montagem só agenda a renderização.
  const { api } = app.contexto;
  const chamar = api.chamar;
  const aceito = "2026-11-01T00:00:00.000Z";
  const comAvisoAceito = <C extends object>(cliente: C): C =>
    new Proxy(cliente, {
      get: (alvo, nome, receptor) => {
        const metodo: unknown = Reflect.get(alvo, nome, receptor);
        if (nome !== "preferencias.ler" || typeof metodo !== "function") return metodo;
        return (entrada: unknown) =>
          Effect.map(Reflect.apply(metodo, alvo, [entrada]) as Effect.Effect<Preferencias>, (lidas): Preferencias => ({
            ...lidas,
            avisoAceitoEm: aceito,
            boasVindasEm: aceito,
          }));
      },
    });
  const espiada: Api["chamar"] = (chamada) => chamar((cliente) => chamada(comAvisoAceito(cliente)));
  Object.defineProperty(api, "chamar", { value: espiada, configurable: true });

  await expect.element(page.getByRole("document", { name: "Texto da norma" })).toBeVisible();
  expect(app.roteador.state.location.pathname).toBe("/explorar/ver");
  // ⌘J (Ctrl+J): a página vai à conversa ao lado.
  await userEvent.keyboard("{Control>}j{/Control}");
  const painel = painelAoLado();
  const caixa = painel.getByRole("textbox", { name: "Pergunta à IA" });
  await caixa.fill("Qual o prazo?");
  await userEvent.keyboard("{Enter}");
  await expect.element(painel.getByText(/^Antes de usar a IA, leia o aviso de uso/)).toBeVisible();
  await expect.element(painel.getByRole("link", { name: "Abrir as boas-vindas" })).toBeVisible();
  await expect.element(caixa).toHaveValue("Qual o prazo?");
  Object.defineProperty(api, "chamar", { value: chamar, configurable: true });
  // Nada foi à IA: nenhuma conversa.
  expect(await api.chamar((c) => c["conversa.listar"]({}))).toEqual([]);
  semIngles();
});
