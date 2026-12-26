/**
 * "Revisar um PPC" no Chromium, conectado por RPC ao `apps/server` de verdade (`test/servidor-teste.ts`):
 * a revisão prévia sem IA, com o Worker de verdade e a ponte do desktop simulada (o diálogo devolve o PPC
 * sintético do servidor de teste), do cartão do Início ao resultado, e o arquivo que não existe.
 */
import { expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import {
  abrirPaleta,
  capturar,
  conectar,
  iniciarServidorTeste,
  janelaConfiguracoes,
  montarApp,
  painelAoLado,
  semIngles,
  simularInstalacaoClaude,
} from "../../../test/navegador.tsx";
import { NO_MAC } from "../../lib/teclado.ts";
import { escolherOPpc, montarComRevisao, ponteDaRevisao } from "./apoio-navegador.ts";

const [servidor, claudeAntigo] = await Promise.all([
  iniciarServidorTeste({ atrasoLogin: 120 }),
  // Só do teste da faixa sem IA pronta.
  iniciarServidorTeste({ claudeAusente: true }),
]);

it("Revisar um PPC: do Início ao resultado, com a régua, o bloqueio do curso, a lista por tema e o leitor em Markdown", async () => {
  ponteDaRevisao(servidor);
  await page.viewport(1366, 900);
  await using app = await montarApp(servidor);

  // O cartão da tarefa de módulo leva à entrada: a frase e a área de soltar, com o botão.
  await page
    .getByRole("navigation", { name: "Lugares do app" })
    .getByRole("link", { name: "Tarefas", exact: true })
    .click();
  await page.getByRole("link", { name: /^Revisar um PPC/ }).click();
  await expect.element(page.getByRole("heading", { name: "Revisar um PPC" })).toBeVisible();
  await expect.element(page.getByText("Confira seu PPC contra as normas antes de enviar à PROENS.")).toBeVisible();
  await expect.element(page.getByRole("button", { name: "Gustavo Rahal" })).toBeVisible();
  // A volta ao Catálogo de tarefas, como na página de uma tarefa de conversa.
  await expect.element(page.getByRole("link", { name: "Catálogo de tarefas" })).toBeVisible();
  await page.getByRole("button", { name: "Escolher o PPC" }).click();

  // A frase-resultado conta pendências e diz quanto foi lido; a régua tem um traço por critério, agrupados
  // por tema, e diz que conta critérios.
  const frase = page.getByRole("heading", {
    name: /^\d+ pendências? para corrigir.*critérios que o app confere sozinho\.$/,
  });
  await expect.element(frase).toBeVisible();
  await expect
    .element(page.getByRole("group", { name: /^Régua de critérios\. Os \d+ critérios da revisão: / }))
    .toBeVisible();
  // A volta ao Catálogo de tarefas também na revisão aberta.
  await expect.element(page.getByRole("link", { name: "Catálogo de tarefas" })).toBeVisible();
  await expect.element(page.getByText("PPC de teste.docx", { exact: true })).toBeVisible();

  // A faixa da IA, numa linha: o que falta e o tempo, sem "etapas", "referência provisória", o plano nem o modelo.
  const faixa = page.getByRole("region", { name: "Conferência com IA" });
  await expect.element(faixa.getByText(/^O Claude lê( .+)? em cerca de \d+ minutos?\.$/)).toBeVisible();
  await expect.element(faixa.getByRole("button", { name: "Conferir com o Claude" })).toBeEnabled();
  expect(faixa.element().textContent).not.toMatch(/etapa|provisória|limite|Modelo|claude-/);
  // Quanto usa do plano e o modelo, fixo por IA, ficam nas opções.
  await faixa.getByRole("button", { name: "Opções" }).click();
  const opcoes = page.getByRole("dialog", { name: "Opções da conferência" });
  await expect.element(opcoes.getByText(/^Usa perto de .+ do /)).toBeVisible();
  await expect.element(opcoes.getByText(/^Modelo: .+ em toda conferência com o Claude\.$/)).toBeVisible();
  expect(opcoes.element().textContent).not.toMatch(/claude-|Todos os 1\b/);
  await userEvent.keyboard("{Escape}");
  await expect.element(opcoes).not.toBeInTheDocument();

  // O curso não identificado vira um bloqueio só, com as pendências que dependem dele.
  await expect
    .element(page.getByRole("heading", { name: "Não reconhecemos o curso no Catálogo Nacional (CNCT)" }))
    .toBeVisible();
  await expect.element(page.getByRole("button", { name: /pendências? dependem? disso/ })).toBeVisible();
  semIngles();

  // A coluna de temas filtra a lista; a pendência abre com o que fazer, o trecho e a fonte pelo nome.
  await page
    .getByRole("navigation", { name: "Temas" })
    .getByRole("button", { name: /inclusão e AEE/ })
    .click();
  await expect.element(page.getByRole("heading", { name: "Atendimento, inclusão e AEE" })).toBeVisible();
  const linha = page.getByRole("button", { name: /^Corrigir O AEE aparece como componente/ });
  await linha.click();
  await expect.element(page.getByText("O que fazer")).toBeVisible();
  await expect.element(page.getByText("Atendimento Educacional Especializado", { exact: true })).toBeVisible();
  // ⌥-clique (Alt+clique) na fonte abre no outro lugar, a página do Explorar; o clique, no painel.
  const fonte = page.getByRole("button", { name: "Nota Técnica PROENS/IFPR nº 1/2025" });
  await fonte.click({ modifiers: ["Alt"] });
  await expect.poll(() => app.roteador.state.location.pathname).toBe("/explorar/ver");
  app.roteador.history.back();
  await fonte.click();
  await expect.element(painelAoLado()).toBeVisible();
  // "Ver no PPC": o texto convertido do arquivo, no painel, com o trecho da pendência destacado.
  await page.getByRole("button", { name: "Ver no PPC", exact: true }).click();
  const revisado = page.getByRole("article", { name: "PPC em revisão" });
  await expect.element(revisado.getByRole("heading", { level: 2, name: "PPC de teste.docx" })).toBeVisible();
  await expect.element(revisado.getByText(/Trecho citado: o trecho apontado, destacado no texto/)).toBeVisible();
  // No PPC em revisão, só os parágrafos com pendência levam marcação (sem grifo amarelo de norma).
  await expect
    .poll(() => [...revisado.element().querySelectorAll(".anotacao-bloco")].map((m) => m.textContent ?? "").join(" "))
    .toContain("Atendimento Educacional Especializado");
  // dentro do bloco, a frase exata do trecho, realçada
  await expect
    .poll(() => [...(CSS.highlights.get("trecho-exato") ?? [])].map((r) => (r as Range).toString()).join(" "))
    .toContain("Atendimento Educacional Especializado");
  expect(revisado.element().querySelectorAll("mark.trecho-citado")).toHaveLength(0);
  // ⌘F (macOS) ou Ctrl+F busca no texto do painel: a contagem e a ocorrência atual realçada.
  await userEvent.keyboard(NO_MAC ? "{Meta>}f{/Meta}" : "{Control>}f{/Control}");
  const busca = page.getByRole("searchbox", { name: "Buscar no texto" });
  await expect.element(busca).toHaveFocus();
  await busca.fill("educacional especializado");
  await expect.element(page.getByText(/^1 de \d+$/)).toBeVisible();
  expect(CSS.highlights.get("busca-atual")?.size).toBe(1);
  await userEvent.keyboard("{Escape}");
  await expect.element(busca).not.toBeInTheDocument();
  expect(CSS.highlights.has("busca")).toBe(false);
  await page.getByRole("banner").getByRole("button", { name: "Painel ao lado" }).click();
  // "Abrir PPC ao lado": ação principal que abre o texto do PPC no painel, desde o começo.
  await page.getByRole("button", { name: "Abrir PPC ao lado" }).click();
  await expect
    .element(page.getByRole("article", { name: "PPC em revisão" }).getByRole("heading", { name: "PPC de teste.docx" }))
    .toBeVisible();
  // Com o painel aberto, a tela fica estreita: o seletor de tema (o do app, não o nativo) no lugar da coluna.
  const seletor = page.getByRole("combobox", { name: "Tema" });
  await expect.element(seletor).toHaveTextContent("Atendimento, inclusão e AEE (1)");
  await seletor.click();
  await page.getByRole("option", { name: "Todos os temas" }).click();
  await expect.element(seletor).toHaveTextContent("Todos os temas");
  await expect.poll(() => app.contexto.revisao.obter().tema).toBe(null);
  await page.getByRole("banner").getByRole("button", { name: "Painel ao lado" }).click();
  // O código do critério só aparece no link da ficha dele ("aee-fora-da-matriz · O que este critério confere").
  expect(document.body.innerText.replace(/[a-z0-9-]+ · O que este critério confere/g, "")).not.toMatch(
    /nao_atende|a_conferir|ifpr:\/\/|aee-fora-da-matriz|CT-[A-Z]+-\d/,
  );
  semIngles();

  // "Feito" esmaece a linha e conta; F, com o foco na linha, desfaz.
  await page.getByRole("button", { name: "Feito", exact: true }).click();
  await expect.element(page.getByText(/^1 de \d+ feitas?$/).first()).toBeInTheDocument();
  (linha.element() as HTMLElement).focus();
  await userEvent.keyboard("f");
  await expect.element(page.getByText(/^0 de \d+ feitas?$/).first()).toBeInTheDocument();

  // "Qual é o curso?": a escolha no CNCT revisa de novo, e o bloqueio sai.
  await page.getByRole("combobox", { name: "Qual é o curso?" }).fill("enferm");
  await page.getByRole("option", { name: /Técnico em Enfermagem/ }).click();
  await page.getByRole("button", { name: "Conferir com este curso" }).click();
  await expect.element(page.getByText(/^Técnico em Enfermagem/)).toBeVisible();
  await expect
    .element(page.getByRole("heading", { name: "Não reconhecemos o curso no Catálogo Nacional (CNCT)" }))
    .not.toBeInTheDocument();

  // Apagar pede confirmação, com o que sai e o que fica: cancelar não apaga; confirmar volta à entrada.
  await page.getByRole("button", { name: "Mais ações do documento" }).click();
  await page.getByRole("menuitem", { name: "Apagar esta revisão" }).click();
  const confirmacao = page.getByRole("alertdialog", { name: "Apagar a revisão de “PPC de teste.docx”?" });
  await expect.element(confirmacao.getByText(/^Seu arquivo/)).toBeVisible();
  await confirmacao.getByRole("button", { name: "Cancelar" }).click();
  await expect.element(confirmacao).not.toBeInTheDocument();
  // Com o PPC no painel, apagar o tira de lá também.
  await page.getByRole("button", { name: "Abrir PPC ao lado" }).click();
  const painelLeitura = painelAoLado();
  await expect.element(painelLeitura.getByRole("article", { name: "PPC em revisão" })).toBeVisible();
  await page.getByRole("button", { name: "Mais ações do documento" }).click();
  await page.getByRole("menuitem", { name: "Apagar esta revisão" }).click();
  await page.getByRole("button", { name: "Apagar a revisão" }).click();
  await expect.element(page.getByRole("button", { name: "Escolher o PPC" })).toBeVisible();
  await expect.element(painelLeitura).not.toBeInTheDocument();
  // A revisão apagada sai das revisões recentes (este é o primeiro teste do arquivo: não há outras no servidor).
  await expect.element(page.getByRole("heading", { name: "Revisões recentes" })).not.toBeInTheDocument();
  semIngles();
});

it("Revisar um PPC: buscar na base (⌘K) abre a norma no painel, ao lado, e a revisão fica na tela", async () => {
  ponteDaRevisao(servidor);
  await page.viewport(1366, 768);
  await using app = await montarApp(servidor, "/revisao-ppc");
  await page.getByRole("button", { name: "Escolher o PPC" }).click();
  const frase = page.getByRole("heading", { name: /critérios que o app confere sozinho\.$/ });
  await expect.element(frase).toBeVisible();
  // A 1366 × 768, com a faixa da IA e o bloqueio do curso, a primeira pendência já está na primeira tela.
  const primeira = page.getByRole("button", { name: /^Corrigir O AEE aparece como componente/ });
  await expect.element(primeira).toBeVisible();
  expect(primeira.element().getBoundingClientRect().bottom).toBeLessThan(768);

  await (await abrirPaleta()).fill("Res. 2/2026");
  const dialogo = page.getByRole("dialog", { name: "Buscar ou ir para…" });
  await expect.element(dialogo.getByRole("option").first()).toHaveAttribute("aria-selected", "true");
  // a dica diz onde Enter abre, e como abrir na tela
  await expect.element(dialogo.getByText("↵ abre ao lado · ⇧↵ na tela")).toBeVisible();
  semIngles();
  await userEvent.keyboard("{Enter}");
  await expect.element(dialogo).not.toBeInTheDocument();

  // A norma no painel do app; a revisão continua na tela, na mesma rota.
  const painel = painelAoLado();
  await expect.element(painel.getByRole("heading", { level: 2, name: "Resolução CNE/CP nº 2/2026" })).toBeVisible();
  expect(app.roteador.state.location.pathname).toBe("/revisao-ppc");
  await expect.element(frase).toBeVisible();
  semIngles();

  // O painel é do app: sai da revisão e segue aberto no Início; volta e ele está lá.
  await page.getByRole("link", { name: "Início", exact: true }).click();
  await expect.element(painel.getByRole("heading", { level: 2, name: "Resolução CNE/CP nº 2/2026" })).toBeVisible();
  app.roteador.history.back();
  await expect.element(frase).toBeVisible();
  await expect.element(painel).toBeVisible();

  // Shift+Enter abre na página do Explorar, como fora da revisão.
  await (await abrirPaleta()).fill("Res. CNE/CP 1/2021, art. 20");
  await expect.element(dialogo.getByRole("option").first()).toHaveAttribute("aria-selected", "true");
  await userEvent.keyboard("{Shift>}{Enter}{/Shift}");
  await expect.poll(() => app.roteador.state.location.pathname).toBe("/explorar/ver");
});

it("Revisar um PPC sem IA pronta: a faixa pede para conectar ou, com um Claude Code antigo, para atualizar", async () => {
  ponteDaRevisao(claudeAntigo);
  await using app = await montarComRevisao(claudeAntigo);
  const faixa = page.getByRole("region", { name: "Conferência com IA" });
  const voltarDoInicio = async () => {
    await app.roteador.navigate({ to: "/" });
    await expect.element(page.getByRole("heading", { name: "O que você precisa hoje?" })).toBeVisible();
    app.roteador.history.back();
  };
  await expect.element(faixa.getByText(/conecte uma IA \(Claude, ChatGPT ou Gemini\)/)).toBeVisible();

  await simularInstalacaoClaude(claudeAntigo.sinalClaude, "antigo");
  await voltarDoInicio();
  await expect.element(faixa.getByText(/atualize o Claude Code/)).toBeVisible();
  await capturar("21-revisao-faixa-claude-antigo");
  expect(faixa.getByText(/conecte uma IA/).query()).toBeNull();
  semIngles();

  // Atualizado, vale na faixa assim que as Configurações o detectam por cima dela, sem sair da revisão.
  await simularInstalacaoClaude(claudeAntigo.sinalClaude);
  await faixa.getByRole("button", { name: "Abrir Configurações" }).click();
  const claude = janelaConfiguracoes().getByRole("region", { name: "Claude", exact: true });
  await expect.element(claude.getByText("Conectado")).toBeVisible();
  await userEvent.keyboard("{Escape}");
  await expect.element(faixa.getByRole("button", { name: "Conferir com o Claude" })).toBeEnabled();
  expect(app.roteador.state.location.pathname).toBe("/revisao-ppc");
});

it("Revisar um PPC: a IA desligada em outra janela não é oferecida", async () => {
  ponteDaRevisao(servidor);
  await using app = await montarApp(servidor, "/revisao-ppc");
  await using outra = await conectar(servidor);
  const usarClaude = (usar: boolean) => outra.api.chamar((c) => c["preferencias.usarIa"]({ provider: "claude", usar }));
  await usarClaude(false);
  try {
    await escolherOPpc(app.contexto.revisao);
    const faixa = page.getByRole("region", { name: "Conferência com IA" });
    await expect.element(faixa.getByText(/conecte uma IA/)).toBeVisible();
    expect(app.contexto.revisao.obter().ia.usaveis).toEqual([]);
  } finally {
    await usarClaude(true);
  }
});

it("Revisar um PPC: arquivo que não existe, com a mensagem do servidor em português", async () => {
  ponteDaRevisao(servidor, { escolherDocx: async () => `${servidor.pasta}/não existe.docx` });
  await using app = await montarApp(servidor, "/revisao-ppc");
  await page.getByRole("button", { name: "Escolher o PPC" }).click();
  await expect.element(page.getByText("O arquivo não foi encontrado ou não pode ser lido.")).toBeVisible();
  semIngles();
  // Com o código do erro, "Detalhes técnicos" abre Configurações › Diagnóstico por cima da revisão.
  await page.getByText("Detalhes técnicos").click();
  await expect.element(page.getByText(/^[0-9A-F]{8}$/)).toBeVisible();
  await page.getByRole("button", { name: "Gerar diagnóstico" }).click();
  await expect.element(janelaConfiguracoes().getByRole("tabpanel", { name: "Diagnóstico" })).toBeVisible();
  expect(app.roteador.state.location.pathname).toBe("/revisao-ppc");
});
