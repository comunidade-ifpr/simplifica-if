/**
 * Configurações no Chromium, com o app conectado ao `apps/server` de teste (`test/servidor-teste.ts`): Sua IA
 * (os três providers, instalar, entrar, tirar da escolha das conversas e o aviso de uso recolhido), o
 * Diagnóstico (a prévia do pacote, gerar e mostrar na pasta) e a Aparência (o tema escolhido e o de outra
 * janela). A janela modal fica em `janela.browser.test.tsx`. O perfil e "Rever as boas-vindas" ficam com o primeiro uso (`primeiro-uso.browser.test.tsx`).
 */
import { expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { abrirConfiguracoes, capturar, iniciarServidorTeste, montarApp, semIngles } from "../../test/navegador.tsx";
import { ponteDoServidor } from "../../test/ponte.ts";

const servidor = await iniciarServidorTeste({ atrasoLogin: 120 });

it("Sua IA: os três providers, instalar, entrar, não usar no app e o aviso de uso recolhido", async () => {
  await page.viewport(1100, 760);
  await using _app = await montarApp(servidor);

  // Conectado, o cabeçalho não mostra nada: a região de estado fica vazia, à espera de uma queda.
  const estado = () => page.getByRole("banner").element().querySelector("[role=status]");
  await expect.poll(() => estado()?.getAttribute("data-fase")).toBe("conectada");
  expect(estado()?.textContent).toBe("");
  expect(page.getByRole("banner").element().textContent).not.toMatch(/Conectado/);
  await abrirConfiguracoes("Sua IA");
  // Os cartões vêm primeiro; o aviso de uso, recolhido abaixo deles.
  const claude = page.getByRole("region", { name: "Claude" });
  await expect.element(claude.getByText("Conectado")).toBeVisible();
  const aviso = page.getByRole("region", { name: "O que vai para a IA" });
  await expect.element(aviso.getByText(/não um serviço do IFPR/)).not.toBeVisible();
  expect(claude.element().compareDocumentPosition(aviso.element()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  await aviso.getByText("O que vai para a IA").click();
  await expect.element(aviso.getByText(/não um serviço do IFPR/)).toBeVisible();
  await expect.element(aviso.getByText(/o que vai junto com a pergunta/)).toBeVisible();
  await expect.element(claude.getByText("max")).toBeVisible();
  await expect.element(claude.getByText("2.1.326")).toBeVisible();
  // A marca de cada IA ao lado do nome, só decoração.
  for (const provider of ["claude", "codex", "antigravity"]) {
    const marca = document.querySelector(`section [data-marca-ia="${provider}"]`);
    expect(marca?.getAttribute("aria-hidden"), provider).toBe("true");
  }

  // Codex: o nome curto no cartão, e o programa numa linha menor (o nome com parênteses quebrava o cartão).
  const codex = page.getByRole("region", { name: "ChatGPT (Codex)" });
  await expect.element(codex.getByRole("heading", { name: "ChatGPT", exact: true })).toBeVisible();
  await expect.element(codex.getByText("Pelo Codex")).toBeVisible();
  // Não instalado: "Instalar" mostra a barra de progresso e termina instalado.
  await expect.element(codex.getByText("Não instalado")).toBeVisible();
  await codex.getByRole("button", { name: "Instalar" }).click();
  await expect.element(codex.getByRole("progressbar")).toBeInTheDocument();
  await expect.element(codex.getByText("Instalação concluída")).toBeVisible();
  await expect.element(codex.getByText("Instalado", { exact: true })).toBeVisible();
  // O app faz o login do Codex (M1.8): "Entrar" mostra a página de login da OpenAI e conclui.
  await codex.getByRole("button", { name: "Entrar" }).click();
  const linkCodex = codex.getByRole("link", { name: "Abrir a página de login" });
  await expect.element(linkCodex).toHaveAttribute("href", expect.stringMatching(/^https:\/\/auth\.openai\.com\//));
  await expect.element(codex.getByText("Conectado")).toBeVisible();
  // Em Configurações, cada IA pode sair da escolha das conversas sem sair da conta.
  await codex.getByRole("button", { name: "Não usar no app" }).click();
  await expect.element(codex.getByText("Fora da escolha das conversas.", { exact: false })).toBeVisible();
  await codex.getByRole("button", { name: "Voltar a usar no app" }).click();

  // Antigravity: "Entrar" mostra o link da página de login do Google enquanto espera, e conclui.
  const gemini = page.getByRole("region", { name: "Gemini (Antigravity)" });
  await expect.element(gemini.getByText("Sem login")).toBeVisible();
  await gemini.getByRole("button", { name: "Entrar" }).click();
  const link = gemini.getByRole("link", { name: "Abrir a página de login" });
  await expect.element(link).toBeVisible();
  await expect.element(link).toHaveAttribute("href", expect.stringMatching(/^https:\/\/accounts\.google\.com\//));
  await expect.element(gemini.getByText("Login concluído")).toBeVisible();
  await expect.element(gemini.getByText("Conectado")).toBeVisible();

  semIngles();
});

it("Diagnóstico: a prévia do pacote, gerar e mostrar na pasta", async () => {
  const mostrarArquivoTarefa = vi.fn(async (_caminho: string) => {});
  ponteDoServidor(servidor, { mostrarArquivoTarefa });
  await page.viewport(1440, 900);
  await using _app = await montarApp(servidor);
  const secao = await abrirConfiguracoes("Diagnóstico");
  await expect.element(secao.getByText(/anexe o arquivo ao relatar o problema/)).toBeVisible();
  // "Gerar diagnóstico" só depois de ver a prévia; a região viva já existe, vazia.
  await expect.element(secao.getByRole("button", { name: "Gerar diagnóstico" })).toBeDisabled();
  await expect.element(secao.getByRole("status")).toBeInTheDocument();

  await secao.getByRole("button", { name: "Ver o que vai no pacote" }).click();
  const arquivos = secao.getByRole("list", { name: "Arquivos do pacote" });
  await expect.element(arquivos.getByText("simplifica-if.log", { exact: true })).toBeVisible();
  await expect.element(arquivos.getByText("sistema.json", { exact: true })).toBeVisible();
  await expect.element(arquivos.getByText("LEIA-ME.txt", { exact: true })).toBeVisible();
  await secao.getByText("Ver o conteúdo de sistema.json").click();
  await expect.element(secao.getByText(/"plataforma":/)).toBeVisible();
  // O fim do registro, já saneado (o e-mail vira o marcador).
  await secao.getByText("Ver o fim de simplifica-if.log, como vai").click();
  await expect.element(secao.getByText(/conta=\[e-mail omitido\]/)).toBeVisible();
  await expect.element(secao.getByText(/montado na hora de gerar/)).toBeVisible();
  semIngles();

  await secao.getByRole("button", { name: "Gerar diagnóstico" }).click();
  await expect.element(secao.getByText(/^Diagnóstico gerado: diagnostico-\d{4}-\d{2}-\d{2}-\d{6}\.zip/)).toBeVisible();
  await secao.getByRole("button", { name: "Mostrar na pasta" }).click();
  await expect.poll(() => mostrarArquivoTarefa).toHaveBeenCalledTimes(1);
  expect(mostrarArquivoTarefa.mock.calls[0]![0]).toMatch(/[\\/]Diagnósticos[\\/]diagnostico-[\d-]+\.zip$/);
  semIngles();
});

it("Aparência: as três escolhas de tema pelo nome, a escolhida guardada e a de outra janela", async () => {
  window.localStorage.removeItem("simplifica-if:tema");
  await page.viewport(1100, 760);
  await using _app = await montarApp(servidor);
  await abrirConfiguracoes("Aparência");
  const tema = page.getByRole("radiogroup", { name: "Tema" });
  const escuro = () => document.documentElement.classList.contains("dark");
  const guardado = () => window.localStorage.getItem("simplifica-if:tema");
  await expect.element(tema.getByRole("radio", { name: "Automático" })).toBeChecked();
  await tema.getByRole("radio", { name: "Escuro" }).click();
  await expect.poll(escuro).toBe(true);
  expect(guardado()).toBe("escuro");
  await expect.element(tema.getByRole("radio", { name: "Escuro" })).toBeChecked();
  await capturar("aparencia-escuro");
  await tema.getByRole("radio", { name: "Automático" }).click();
  await expect.poll(escuro).toBe(false);
  expect(guardado()).toBeNull();

  // A escolha feita em outra janela do desktop (o `storage`): o seletor acompanha, e voltar ao automático
  // por aqui funciona.
  window.localStorage.setItem("simplifica-if:tema", "escuro");
  window.dispatchEvent(new StorageEvent("storage", { key: "simplifica-if:tema", newValue: "escuro" }));
  await expect.element(tema.getByRole("radio", { name: "Escuro" })).toBeChecked();
  await tema.getByRole("radio", { name: "Automático" }).click();
  await expect.poll(guardado).toBeNull();
  expect(escuro()).toBe(false);
});
