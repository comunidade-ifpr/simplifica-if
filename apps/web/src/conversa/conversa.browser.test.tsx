/**
 * A conversa livre no Chromium, com o app conectado ao `apps/server` de teste e os drivers de demonstração
 * (`test/drivers-demonstracao.ts`): a caixa do Início abre uma conversa numa pasta nova; a aprovação, o link
 * `ifpr://` no painel de leitura, interromper, o limite da assinatura e reabrir pela lista; a busca web com
 * rótulos em português; "Isto está errado" (M1.12) do 👎 ao relato publicado, salvo e copiado; e o menu de
 * contexto da lista "Seus trabalhos" (arquivar e apagar a conversa aberta).
 */
import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import {
  capturar,
  iniciarServidorTeste,
  listaDeTrabalhos,
  montarApp,
  painelAoLado,
  semIngles,
} from "../../test/navegador.tsx";
import { ponteDoServidor } from "../../test/ponte.ts";
import { marcarCodigo } from "../conexao/erros.ts";

const [servidor, comCuradoria] = await Promise.all([
  iniciarServidorTeste(),
  // Com o repositório da curadoria na política, "Isto está errado" publica no GitHub.
  iniciarServidorTeste({ curadoria: "exemplo/simplifica-if" }),
]);

const caixaDoInicio = () => page.getByRole("textbox", { name: "O que você precisa hoje?" });
const mensagens = () => page.getByRole("log", { name: "Mensagens" });

it("a caixa do Início abre uma conversa numa pasta nova", async () => {
  await page.viewport(1280, 900);
  await using _app = await montarApp(servidor);
  await caixaDoInicio().fill("Quais normas tratam do estágio?");
  await userEvent.keyboard("{Enter}");
  await expect.element(mensagens().getByText("Quais normas tratam do estágio?")).toBeVisible();
  // Sem tarefa de skill, nada de etapas; a pasta existe, vazia, com o nome do pedido.
  await expect.element(mensagens().getByRole("region", { name: /^Etapas/ })).not.toBeInTheDocument();
  await page.getByRole("button", { name: "Pasta", exact: true }).click();
  await expect.element(page.getByText("Documentos › Simplifica IF › Quais normas tratam do estágio")).toBeVisible();
  await expect.element(page.getByText("A pasta está vazia.")).toBeVisible();
});

it("aprovação, link ifpr:// no painel, interromper, o limite da assinatura e reabrir pela lista", async () => {
  await page.viewport(1100, 760);
  await using _app = await montarApp(servidor, "/");

  // Com "escrev", o provider de demonstração pede aprovação.
  await caixaDoInicio().fill("Pode escrever um resumo da DCN?");
  await page.getByRole("button", { name: "Enviar" }).click();
  const mensagem = page.getByRole("textbox", { name: "Mensagem" });
  await expect.element(mensagem).toBeVisible();
  await expect.element(mensagens().getByText("Pode escrever um resumo da DCN?")).toBeVisible();
  await expect.element(page.getByText("A IA pede permissão: Alterar arquivos")).toBeVisible();
  // A conversa livre: no cabeçalho, a pergunta, sem tarefa.
  await expect
    .poll(() => document.querySelector("[data-cabecalho-conversa]")?.textContent)
    .toMatch(/^Pode escrever um resumo da DCN\? · Claude/);
  // A caixa da conversa em curso convida a continuar, não repete a pergunta do Início.
  await expect.element(mensagem).toHaveAttribute("placeholder", "Responder…");
  // As chamadas de ferramenta ficam recolhidas em "Detalhes técnicos".
  await page.getByText("Detalhes técnicos · 1 consulta").click();
  await expect.element(page.getByText("Buscar norma")).toBeVisible();
  await page.getByRole("button", { name: "Permitir" }).click();
  await expect.element(page.getByText("Permitido.")).toBeVisible();
  // Respondido, o pedido sai do âmbar e passa ao passado.
  await expect.element(page.getByText("A IA pediu permissão: Alterar arquivos")).toBeVisible();
  expect(document.querySelector("[data-aprovacao]")?.className).not.toMatch(/warning/);

  // O link ifpr:// da resposta abre o painel de leitura, com o texto lido da base.
  const citacao = page.getByRole("button", { name: "Res. CNE/CP nº 1/2021" });
  await citacao.click();
  const painel = painelAoLado();
  // O painel diz o nome da norma, não o link.
  await expect.element(painel.getByRole("heading", { level: 2, name: "Resolução CNE/CP nº 1/2021" })).toBeVisible();
  await expect.element(painel.getByRole("article", { name: "Norma" })).toBeVisible();
  expect(painel.element().textContent).not.toMatch(/ifpr:\/\//);
  semIngles();
  // O painel fecha pelo botão do cabeçalho do app.
  await page.getByRole("banner").getByRole("button", { name: "Painel ao lado" }).click();
  await expect.element(painel).not.toBeInTheDocument();

  // Uma resposta que não termina: "Interromper" encerra o turno.
  await mensagem.fill("Uma resposta demorada");
  await page.getByRole("button", { name: "Enviar" }).click();
  await expect.element(page.getByText(/Esta resposta vai demorar/)).toBeVisible();
  await page.getByRole("button", { name: "Interromper" }).click();
  await expect.element(page.getByText("Resposta interrompida.")).toBeVisible();
  await expect.element(page.getByRole("button", { name: "Enviar" })).toBeVisible();

  // O erro do provider (M1.14): a cota vira o cartão do limite da assinatura, com o que fazer; o original em
  // inglês só nos detalhes.
  await mensagem.fill("Chegou ao limite de uso?");
  await page.getByRole("button", { name: "Enviar" }).click();
  await expect.element(page.getByText("O Claude chegou ao limite da sua assinatura")).toBeVisible();
  expect(document.body.innerText).not.toMatch(/usage limit/);
  semIngles();
  await page.getByText("Detalhes técnicos", { exact: true }).last().click();
  await expect.element(page.getByText(/You've hit your usage limit/)).toBeVisible();
  semIngles();

  await page
    .getByRole("navigation", { name: "Lugares do app" })
    .getByRole("link", { name: "Início", exact: true })
    .click();
  await expect.element(caixaDoInicio()).toBeVisible();

  // A conversa ficou gravada: a lista "Seus trabalhos" (por cima, na janela estreita) a reabre, com o histórico.
  await page.viewport(1000, 800);
  await page.getByRole("banner").getByRole("button", { name: "Seus trabalhos" }).click();
  await listaDeTrabalhos()
    .getByRole("link", { name: /Pode escrever um resumo da DCN\?/ })
    .click();
  await expect.element(mensagens().getByText("Pode escrever um resumo da DCN?")).toBeVisible();
  await expect.element(mensagens().getByText("Resposta interrompida.")).toBeVisible();
});

it("busca web: rótulos em português, consulta e domínio no lugar do resumo bruto e link externo marcado", async () => {
  await page.viewport(1100, 760);
  await using _app = await montarApp(servidor);
  await caixaDoInicio().fill("Confira em fonte externa a Lei 7.498/1986");
  await userEvent.keyboard("{Enter}");
  const linkExterno = mensagens().getByRole("link", { name: "Lei nº 7.498/1986" });
  await expect.element(linkExterno).toHaveAttribute("data-fonte-externa");
  await expect.element(linkExterno).toHaveAttribute("title", "Abrir no navegador: www.planalto.gov.br");
  await expect.element(linkExterno).toBeVisible();
  // Abre o bloco recolhido de consultas para conferir os rótulos e o detalhe web.
  await mensagens().getByText("3 consultas", { exact: false }).click();
  await expect.element(mensagens().getByText("Pesquisar na internet")).toBeVisible();
  await expect.element(mensagens().getByText("Lei 7498 1986 exercicio profissional enfermagem")).toBeVisible();
  await expect.element(mensagens().getByText("Ler página na internet")).toBeVisible();
  await expect.element(mensagens().getByText("www.planalto.gov.br/ccivil_03/leis/l7498.htm")).toBeVisible();
  // O resumo bruto em inglês da página não aparece na tela.
  expect(mensagens().element().textContent).not.toContain("Fetched page content");
  semIngles();
});

it("“Isto está errado” (M1.12): do 👎 ao relato revisado, publicado no GitHub, salvo e copiado", async () => {
  const abrirExterno = vi.fn(async (_url: string) => {});
  ponteDoServidor(comCuradoria, { abrirExterno });
  // O relato é registrado no servidor antes de a página do GitHub abrir: a ordem das chamadas dos dois.
  const envio = vi.spyOn(WebSocket.prototype, "send");
  const copiar = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue(undefined);
  await page.viewport(1280, 900);
  await using _app = await montarApp(comCuradoria);

  await caixaDoInicio().fill("O estágio é obrigatório? Pergunte a @coordenacao, como na issue #4.");
  await page.getByRole("button", { name: "Enviar" }).click();

  await expect.element(mensagens().getByRole("button", { name: "Res. CNE/CP nº 1/2021" })).toBeVisible();
  await mensagens().getByRole("button", { name: "Isto está errado" }).click();
  const relato = mensagens().getByRole("region", { name: "Relatar um erro nesta resposta" });
  const previa = relato.getByRole("region", { name: "Prévia do relato" });
  const textoDaPrevia = () => previa.element().querySelector("pre")?.textContent ?? "";
  // A pergunta, com a menção e a referência entre crases; as versões; o rótulo da issue.
  await expect
    .element(previa.getByText(/> O estágio é obrigatório\? Pergunte a `@coordenacao`, como na issue `#4`\./))
    .toBeVisible();
  await expect.element(previa.getByText(/- IA: Claude \(Claude Code\) \(versão 2\.1\.326\)/)).toBeVisible();
  await expect.element(previa.getByText("relato-do-app", { exact: true })).toBeVisible();
  // Perto do botão, o texto fixo: a issue é pública.
  const publica = relato.getByRole("alert", { name: "O relato fica público" });
  await expect.element(publica.getByText("No GitHub, o relato fica público.")).toBeVisible();
  await expect.element(publica.getByText(/Não ponha nome de estudante nem de\s+servidor/)).toBeVisible();
  // Nenhum aviso de dado pessoal: o app não confere (o aviso de uso basta).
  await relato.getByLabelText("O que está errado?").fill("A norma citada não trata disso. CPF 529.982.247-25");
  await expect.element(relato.getByText(/dado pessoal/)).not.toBeInTheDocument();
  await relato.getByLabelText("O que está errado?").fill("A norma citada não trata do estágio obrigatório.");

  // Retirar o primeiro trecho da resposta, a fonte (da lista e do texto) e as versões.
  await relato.getByRole("checkbox", { name: "Incluir o trecho 1 da resposta da IA" }).click();
  await relato.getByRole("checkbox", { name: "Incluir a fonte ifpr://norma/br/cne-cp/res/2021/1" }).click();
  await relato.getByRole("checkbox", { name: "Incluir as versões do app, da base, da tarefa e da IA" }).click();
  await expect.element(previa.getByText(/_\[trecho retirado por quem enviou\]_/)).toBeVisible();
  await expect.poll(textoDaPrevia).toContain("_[fonte retirada por quem enviou]_");
  await expect.poll(textoDaPrevia).not.toMatch(/Vou consultar a base|## Versões|ifpr:\/\/norma/);
  semIngles();
  await capturar("06-relato");

  // "Abrir no GitHub": registrado antes, depois a página issues/new com o relato da prévia.
  await relato.getByRole("button", { name: "Abrir no GitHub" }).click();
  await expect.element(relato.getByText(/Abrimos a página do GitHub no navegador/)).toBeVisible();
  // Um registro só, antes da página.
  const registros = envio.mock.invocationCallOrder.filter((_, i) =>
    String(envio.mock.calls[i]![0]).includes("relato.registrar"),
  );
  expect(registros).toHaveLength(1);
  expect(abrirExterno).toHaveBeenCalledOnce();
  expect(registros[0]).toBeLessThan(abrirExterno.mock.invocationCallOrder[0]!);
  const url = new URL(abrirExterno.mock.calls[0]![0]);
  expect(`${url.origin}${url.pathname}`).toBe("https://github.com/exemplo/simplifica-if/issues/new");
  expect(url.searchParams.get("title")).toBe("Isto está errado: A norma citada não trata do estágio obrigatório.");
  expect(url.searchParams.get("labels")).toBe("relato-do-app");
  expect(`# ${url.searchParams.get("title")}\n\n${url.searchParams.get("body")}`).toBe(textoDaPrevia());
  // O relato enviado marca o 👎.
  await expect
    .element(mensagens().getByRole("button", { name: "Resposta não ajudou" }))
    .toHaveAttribute("aria-pressed", "true");

  // Salvar (fora da pasta da tarefa) e copiar.
  await relato.getByRole("button", { name: "Salvar o relato" }).click();
  await expect
    .element(relato.getByText(/^Relato salvo em Documentos › Simplifica IF › Relatos de erro: .*\.md\. Ele fica fora/))
    .toBeVisible();
  await relato.getByRole("button", { name: "Copiar o relato" }).click();
  await expect.element(relato.getByText(/^Relato copiado\./)).toBeVisible();
  expect(copiar).toHaveBeenCalledWith(textoDaPrevia());
});

it("menu de contexto na lista: arquivar e apagar a conversa aberta (com o Início como destino)", async () => {
  await page.viewport(1280, 860);
  await using app = await montarApp(servidor);
  for (const pedido of ["Primeira para arquivar", "Segunda para apagar"]) {
    await page.getByRole("link", { name: "Início", exact: true }).click();
    await caixaDoInicio().fill(pedido);
    await userEvent.keyboard("{Enter}");
    await expect.element(mensagens().getByText(pedido)).toBeVisible();
  }
  const barra = listaDeTrabalhos();
  expect(barra.getByRole("button", { name: "Selecionar" }).query()).toBeNull();

  // Botão direito na primeira conversa: Arquivar a leva para Arquivados.
  await userEvent.click(barra.getByRole("link", { name: /Primeira para arquivar/ }), { button: "right" });
  await page.getByRole("menuitem", { name: "Arquivar" }).click();
  await expect.element(barra.getByRole("link", { name: /Primeira para arquivar/ })).not.toBeInTheDocument();
  await expect.element(barra.getByRole("button", { name: /Arquivados\s*1/ })).toBeVisible();
  semIngles();

  // Botão direito na segunda conversa (aberta na tela): Apagar abre o diálogo e leva ao Início.
  await userEvent.click(barra.getByRole("link", { name: /Segunda para apagar/ }), { button: "right" });
  await page.getByRole("menuitem", { name: "Apagar…" }).click();
  const dialogo = page.getByRole("alertdialog", { name: /^Apagar a conversa/ });
  await expect.element(dialogo).toBeVisible();
  semIngles();
  // A falha fica na confirmação, sem o atalho para o Diagnóstico, que abriria a janela por baixo dela.
  vi.spyOn(app.contexto.api, "chamar").mockRejectedValueOnce(marcarCodigo(new Error("falhou"), "ABCD1234"));
  await dialogo.getByRole("button", { name: "Apagar a conversa" }).click();
  await dialogo.getByText("Detalhes técnicos").click();
  await expect.element(dialogo.getByText("ABCD1234")).toBeVisible();
  expect(dialogo.getByRole("button", { name: "Gerar diagnóstico" }).query()).toBeNull();
  await dialogo.getByRole("button", { name: "Apagar a conversa" }).click();
  await expect.element(caixaDoInicio()).toBeVisible();
  expect(app.roteador.state.location.pathname).toBe("/");
  await expect.element(barra.getByRole("link", { name: /Segunda para apagar/ })).not.toBeInTheDocument();
});
