/**
 * A caixa de pedido (`CaixaPedido.tsx`) no Chromium, com o app conectado ao `apps/server` de teste: o
 * cartão flutuante no Início e na conversa, a escolha da IA e do modelo (pelo mouse e pelo teclado), Enter,
 * Shift+Enter, o clipe e o arrastar e soltar, "Interromper", e a largura mínima da janela. A escolha da IA só
 * oferece as IAs instaladas e com login.
 */
import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import type { ServidorTeste } from "../../vite.config.ts";
import { capturar, conectar, iniciarServidorTeste, montarApp, semIngles } from "../../test/navegador.tsx";
import { ponteDoServidor } from "../../test/ponte.ts";

// Os dois começam com o Claude pronto, o ChatGPT sem instalar e o Gemini sem login.
const [servidor, soClaude] = await Promise.all([iniciarServidorTeste({ atrasoLogin: 100 }), iniciarServidorTeste()]);

/** Instala o ChatGPT e entra nele e no Gemini pelo RPC, como Configurações › Sua IA: as três IAs prontas. */
async function prepararAsTresIas(alvo: ServidorTeste) {
  await using conexao = await conectar(alvo);
  const { api } = conexao;
  await api.acompanhar(
    (c) => c["providers.instalar"]({ provider: "codex" }),
    () => {},
  ).fim;
  await Promise.all(
    (["codex", "antigravity"] as const).map(
      (provider) =>
        api.acompanhar(
          (c) => c["providers.entrar"]({ provider }),
          () => {},
        ).fim,
    ),
  );
}
await prepararAsTresIas(servidor);

/**
 * Com `VITE_CAPTURAS`, grava a tela no tema claro e no escuro (`capturar`), esperando as transições de cor
 * terminarem entre um e outro.
 */
async function nosDoisTemas(nome: string) {
  const capturas = import.meta.env.VITE_CAPTURAS as string | undefined;
  if (capturas === undefined || capturas === "") return;
  for (const [escuro, tema] of [
    [false, "claro"],
    [true, "escuro"],
  ] as const) {
    document.documentElement.classList.toggle("dark", escuro);
    await Promise.all(document.getAnimations().map((animacao) => animacao.finished.catch(() => undefined)));
    await capturar(`${nome}-${tema}`);
  }
  document.documentElement.classList.remove("dark");
}

it("o cartão flutuante no Início e na conversa, a escolha da IA e do modelo, Enter, Shift+Enter e o botão redondo", async () => {
  const escolherAnexo = vi.fn(async (_extensoes?: ReadonlyArray<string>) => servidor.parecer);
  // O preload libera o arquivo de verdade e recusa o resto (pasta, programa).
  const anexarSoltos = vi.fn(async (arquivos: ReadonlyArray<File>) =>
    arquivos.map((arquivo) => (arquivo.name === "parecer.md" ? servidor.parecer : null)),
  );
  ponteDoServidor(servidor, { escolherAnexo, anexarSoltos });
  await page.viewport(1100, 760);
  await using _app = await montarApp(servidor);

  // Início: o campo, o clipe (só o ícone, sem lembrete), a IA com a marca e o botão de enviar apagado
  // com o campo vazio.
  const caixa = page.getByRole("textbox", { name: "O que você precisa hoje?" });
  await expect.element(caixa).toHaveAttribute("placeholder", "Pergunte sobre uma norma, um curso ou um PPC");
  await expect.element(caixa).toHaveAccessibleDescription(/Enter envia; Shift\+Enter quebra a linha/);
  const formulario = page.getByRole("form", { name: "O que você precisa hoje?" });
  const enviar = formulario.getByRole("button", { name: "Enviar" });
  await expect.element(enviar).toBeDisabled();
  const clipe = formulario.getByRole("button", { name: "Anexar arquivo", exact: true });
  await expect.element(clipe).toBeVisible();
  await expect.element(clipe).toHaveAttribute("title", "Anexar arquivo");
  expect(clipe.element().textContent).toBe("");
  expect(clipe.element().getBoundingClientRect().width).toBe(clipe.element().getBoundingClientRect().height);
  await expect.element(formulario.getByText(/Não anexe/)).not.toBeInTheDocument();
  // A escolha da IA: a marca ao lado do nome, no botão e em cada opção; o nome continua em texto.
  const ia = formulario.getByRole("combobox", { name: /^IA: / });
  const opcoes = page.getByRole("listbox");
  const escolherIa = async (nome: string) => {
    await ia.click();
    await opcoes.getByRole("option", { name: nome }).click();
    await expect.element(ia).toHaveTextContent(nome);
  };
  await expect.element(ia).toHaveTextContent("Claude");
  expect(ia.element().querySelector('[data-marca-ia="claude"]')?.getAttribute("aria-hidden")).toBe("true");
  await ia.click();
  await expect.element(opcoes.getByRole("option", { name: "ChatGPT" })).toBeVisible();
  for (const provider of ["claude", "codex", "antigravity"]) {
    expect(opcoes.element().querySelector(`[data-marca-ia="${provider}"]`), provider).not.toBeNull();
  }
  await nosDoisTemas("escolha-ia");
  await opcoes.getByRole("option", { name: "ChatGPT" }).click();
  await expect.element(ia).toHaveTextContent("ChatGPT");
  expect(ia.element().querySelector('[data-marca-ia="codex"]')).not.toBeNull();
  await escolherIa("Claude");
  // Pelo teclado: Enter abre a lista, as setas andam, Enter escolhe; Esc fecha e devolve o foco à escolha.
  (ia.element() as HTMLElement).focus();
  await userEvent.keyboard("{Enter}");
  await expect.element(opcoes).toBeVisible();
  await userEvent.keyboard("{ArrowDown}{Enter}");
  await expect.element(ia).toHaveTextContent("ChatGPT");
  await expect.element(opcoes).not.toBeInTheDocument();
  await expect.element(ia).toHaveFocus();
  await userEvent.keyboard("{Enter}");
  await expect.element(opcoes).toBeVisible();
  await userEvent.keyboard("{Escape}");
  await expect.element(opcoes).not.toBeInTheDocument();
  await expect.element(ia).toHaveFocus();
  await expect.element(ia).toHaveTextContent("ChatGPT");
  await escolherIa("Claude");
  // O modelo, ao lado da IA: o padrão da conta pelo nome, sem "Automático"; o raciocínio só no modelo
  // que aceita.
  const modelo = formulario.getByRole("button", { name: /^Modelo:/ });
  await expect.element(modelo).toHaveTextContent("Sonnet");
  await modelo.click();
  const menu = page.getByRole("menu");
  await expect
    .element(menu.getByRole("menuitemradio", { name: /Sonnet.*recomendado/ }))
    .toHaveAttribute("aria-checked", "true");
  await expect.element(menu.getByRole("menuitemradio", { name: /Automático/ })).not.toBeInTheDocument();
  await expect.element(menu.getByRole("menuitemradio", { name: /Aprofundado/ })).toBeVisible();
  // O menu continua aberto depois da escolha: o raciocínio aparece para o modelo que o aceita.
  await menu.getByRole("menuitemradio", { name: /Opus/ }).click();
  await menu.getByRole("menuitemradio", { name: /Aprofundado/ }).click();
  await expect
    .element(menu.getByRole("menuitemradio", { name: /Aprofundado/ }))
    .toHaveAttribute("aria-checked", "true");
  await nosDoisTemas("escolha-modelo");
  await userEvent.keyboard("{Escape}");
  await expect.element(modelo).toHaveTextContent("Opus · Aprofundado");
  await modelo.click();
  await menu.getByRole("menuitemradio", { name: /Haiku/ }).click();
  await expect.element(menu.getByRole("menuitemradio", { name: /Aprofundado/ })).not.toBeInTheDocument();
  await userEvent.keyboard("{Escape}");
  await expect.element(modelo).toHaveTextContent("Haiku");
  // Trocar de IA volta ao padrão da conta; a IA sem lista de modelos não mostra o botão.
  await escolherIa("ChatGPT");
  await expect.element(modelo).not.toBeInTheDocument();
  await escolherIa("Claude");
  await expect.element(modelo).toHaveTextContent("Sonnet");
  // Shift+Enter quebra a linha, sem enviar; o botão acende.
  await caixa.click();
  await userEvent.keyboard("Quais normas tratam{Shift>}{Enter}{/Shift}do estágio?");
  await expect.element(caixa).toHaveValue("Quais normas tratam\ndo estágio?");
  await expect.element(enviar).toBeEnabled();
  await clipe.click();
  await expect.element(formulario.getByRole("list", { name: "Arquivos anexados" })).toBeVisible();
  semIngles();
  await nosDoisTemas("caixa-inicio");

  // Enter envia e abre a conversa; a caixa da conversa é o mesmo cartão, com "Mensagem".
  await caixa.click();
  await userEvent.keyboard("{Enter}");
  const mensagens = page.getByRole("log", { name: "Mensagens" });
  await expect.element(mensagens.getByText(/Quais normas tratam/)).toBeVisible();
  const mensagem = page.getByRole("textbox", { name: "Mensagem" });
  await expect.element(mensagem).toHaveAttribute("placeholder", "Responder…");
  const enviarNaConversa = page.getByRole("button", { name: "Enviar" });
  const interromper = page.getByRole("button", { name: "Interromper" });
  await expect.element(enviarNaConversa).toBeVisible();
  await expect.element(enviarNaConversa).toBeDisabled();
  // Cada resposta inteira chega antes da próxima pergunta (sem ela, "Interromper" ausente não diria nada).
  const respostas = () => mensagens.getByText(/define as Diretrizes Curriculares/).elements().length;
  await expect.poll(respostas).toBe(1);
  for (const [i, pergunta] of ["E a carga horária mínima?", "E o estágio no integrado?"].entries()) {
    await expect.element(interromper).not.toBeInTheDocument();
    await mensagem.fill(pergunta);
    await userEvent.keyboard("{Enter}");
    await expect.element(mensagens.getByText(pergunta)).toBeVisible();
    await expect.poll(respostas).toBe(i + 2);
  }
  await expect.element(interromper).not.toBeInTheDocument();
  await expect.element(mensagem).toHaveValue("");

  // Na conversa, o mesmo clipe e o arrastar e soltar; o anexo entra na pasta ao enviar, com o nome que
  // ganhou lá (o Início já tinha copiado o mesmo arquivo).
  const cartao = () => document.querySelector<HTMLElement>("[data-caixa-pedido]")!;
  await expect.element(page.getByRole("button", { name: "Anexar arquivo", exact: true })).toBeVisible();
  const alvoSoltar = cartao();
  const arrasto = new DataTransfer();
  arrasto.items.add(new File(["# Nota"], "parecer.md", { type: "text/markdown" }));
  arrasto.items.add(new File(["MZ"], "instalar.exe"));
  alvoSoltar.dispatchEvent(new DragEvent("dragenter", { bubbles: true, cancelable: true, dataTransfer: arrasto }));
  await expect.element(page.getByText("Solte para anexar")).toBeVisible();
  expect(alvoSoltar.hasAttribute("data-arrastando")).toBe(true);
  alvoSoltar.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: arrasto }));
  await expect.element(page.getByText("Solte para anexar")).not.toBeInTheDocument();
  const anexadosConversa = page.getByRole("list", { name: "Arquivos anexados" });
  await expect.element(anexadosConversa.getByText("parecer.md")).toBeVisible();
  await expect.element(page.getByText(/^Não entrou: instalar\.exe\./)).toBeVisible();
  expect(anexarSoltos).toHaveBeenCalledOnce();
  semIngles();
  await mensagem.fill("Confira o parecer anexado");
  await userEvent.keyboard("{Enter}");
  await expect.element(mensagens.getByRole("button", { name: "Abrir parecer (2).md" })).toBeVisible();
  await expect.element(mensagens.getByText("A IA foi avisada.").last()).toBeVisible();
  await expect.element(anexadosConversa).not.toBeInTheDocument();
  await expect.element(page.getByText(/^Não entrou/)).not.toBeInTheDocument();
  await expect.element(interromper).not.toBeInTheDocument();

  // A conversa rola por baixo do cartão: rolada até o fim, a última mensagem fica acima dele.
  const ultima = () => mensagens.element().lastElementChild!;
  const rolagem = cartao().closest<HTMLElement>(".overflow-y-auto")!;
  expect(rolagem.scrollHeight).toBeGreaterThan(rolagem.clientHeight);
  rolagem.scrollTop = rolagem.scrollHeight;
  await expect
    .poll(() => ultima().getBoundingClientRect().bottom - cartao().getBoundingClientRect().top)
    .toBeLessThanOrEqual(0);
  // Flutuante: com margem dos lados e de baixo dentro da coluna.
  const area = rolagem.getBoundingClientRect();
  const caixaConversa = cartao().getBoundingClientRect();
  expect(area.bottom - caixaConversa.bottom).toBeGreaterThanOrEqual(12);
  expect(caixaConversa.left - area.left).toBeGreaterThanOrEqual(12);
  semIngles();
  await nosDoisTemas("caixa-conversa");

  // Na largura mínima da janela (800 × 560), o cartão cabe sem rolagem lateral.
  await page.viewport(800, 560);
  await expect.poll(() => cartao().getBoundingClientRect().right - window.innerWidth).toBeLessThanOrEqual(0);
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  await nosDoisTemas("caixa-conversa-estreita");

  // Durante a resposta, o botão vira "Interromper".
  await mensagem.fill("Uma resposta demorada");
  await userEvent.keyboard("{Enter}");
  await expect.element(page.getByText(/Esta resposta vai demorar/)).toBeVisible();
  await interromper.click();
  await expect.element(page.getByText("Resposta interrompida.")).toBeVisible();
  await expect.element(enviarNaConversa).toBeVisible();
});

it("a escolha da IA só oferece as IAs instaladas e com login", async () => {
  await page.viewport(1440, 900);
  await using _app = await montarApp(soClaude);
  const ia = page.getByRole("form", { name: "O que você precisa hoje?" }).getByRole("combobox", { name: /^IA: / });
  await expect.element(ia).toHaveTextContent("Claude");
  // O botão do modelo aparece quando a detecção termina: a lista das IAs já está filtrada.
  await expect.element(page.getByRole("button", { name: /^Modelo:/ })).toBeVisible();
  await ia.click();
  const opcoes = page.getByRole("listbox");
  await expect.element(opcoes.getByRole("option", { name: "Claude" })).toBeVisible();
  await expect.element(opcoes.getByRole("option", { name: "ChatGPT" })).not.toBeInTheDocument();
  await expect.element(opcoes.getByRole("option", { name: "Gemini" })).not.toBeInTheDocument();
});
