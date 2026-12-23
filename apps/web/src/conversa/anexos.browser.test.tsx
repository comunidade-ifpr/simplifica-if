/**
 * Os anexos na conversa, no Chromium, com o app conectado ao `apps/server` de teste: a miniatura na caixa
 * antes do envio, a imagem e o documento abaixo da mensagem, o visualizador (zoom, teclado, "Abrir"), a
 * conversa reaberta, o arquivo que saiu da pasta ou deixou de ser imagem, e colar imagem ou texto.
 */
import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import {
  apagarArquivoDeTarefa,
  capturar,
  editarArquivoDeTarefa,
  iniciarServidorTeste,
  montarApp,
  semIngles,
} from "../../test/navegador.tsx";
import { ponteDoServidor } from "../../test/ponte.ts";

const servidor = await iniciarServidorTeste();

const caixaDoInicio = () => page.getByRole("textbox", { name: "O que você precisa hoje?" });
const mensagens = () => page.getByRole("log", { name: "Mensagens" });
const escolhidos = () => page.getByRole("list", { name: "Arquivos anexados" });
const anexos = () => mensagens().getByRole("list", { name: "Anexos" });
const visualizador = () => page.getByRole("dialog", { name: "Captura.png" });

/** Uma imagem PNG de verdade, como a captura de tela que o sistema põe na área de transferência. */
async function imagemPng(): Promise<File> {
  const tela = new OffscreenCanvas(320, 200);
  const pincel = tela.getContext("2d")!;
  pincel.fillStyle = "#2f7d5b";
  pincel.fillRect(0, 0, 320, 200);
  return new File([await tela.convertToBlob({ type: "image/png" })], "image.png", { type: "image/png" });
}

/** Cola no campo; devolve se a caixa tomou o conteúdo (senão, o navegador cola o texto). */
function colar(campo: Element, dados: DataTransfer): boolean {
  const evento = new ClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData: dados });
  campo.dispatchEvent(evento);
  return evento.defaultPrevented;
}

it("miniatura antes do envio, anexos abaixo da mensagem, visualizador e a conversa reaberta", async () => {
  const escolherAnexo = vi.fn<() => Promise<string | null>>();
  escolherAnexo.mockResolvedValueOnce(servidor.imagem).mockResolvedValueOnce(servidor.parecer);
  const abrirArquivoTarefa = vi.fn(async (_caminho: string) => {});
  const mostrarArquivoTarefa = vi.fn(async (_caminho: string) => {});
  ponteDoServidor(servidor, { escolherAnexo, abrirArquivoTarefa, mostrarArquivoTarefa });
  await page.viewport(1100, 760);
  let rota: string;
  {
    await using app = await montarApp(servidor);
    const clipe = page.getByRole("button", { name: "Anexar arquivo", exact: true });
    await clipe.click();
    await expect.element(escolhidos().getByRole("img", { name: "Miniatura de Captura.png" })).toBeVisible();
    await clipe.click();
    await expect.element(escolhidos().getByText("parecer.md")).toBeVisible();
    semIngles();
    await capturar("anexos-caixa");
    await caixaDoInicio().fill("O que mostra a captura?");
    await userEvent.keyboard("{Enter}");

    await expect.element(anexos().getByRole("button", { name: "Ampliar Captura.png" })).toBeVisible();
    await expect.element(mensagens().getByText("A IA foi avisada.")).toBeVisible();
    // O documento: o formato e o tamanho; o clique abre no programa padrão, pelo caminho na pasta da tarefa.
    const documento = anexos().getByRole("button", { name: "Abrir parecer.md" });
    await expect.element(documento.getByText(/^MD · \d+ B$/)).toBeVisible();
    await expect.element(documento).toHaveAccessibleDescription(/^MD · \d+ B$/);
    await documento.click();
    expect(abrirArquivoTarefa).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(/Simplifica IF.+parecer\.md$/));
    semIngles();
    await capturar("anexos-conversa");

    // O visualizador, só com o teclado: Enter abre, Enter na imagem aproxima, 0 volta e Esc fecha.
    const miniatura = anexos().getByRole("button", { name: "Ampliar Captura.png" });
    (miniatura.element() as HTMLElement).focus();
    await userEvent.keyboard("{Enter}");
    const imagem = visualizador().getByRole("region", { name: "Captura.png, imagem ampliável" });
    await expect.element(imagem).toBeVisible();
    await capturar("anexos-visualizador");
    await expect.element(imagem).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    await expect.element(visualizador().getByText("Zoom de 200%")).toBeInTheDocument();
    await userEvent.keyboard("0");
    await expect.element(visualizador().getByText("Zoom de 100%")).toBeInTheDocument();
    semIngles();
    await visualizador().getByRole("button", { name: "Mostrar na pasta" }).click();
    expect(mostrarArquivoTarefa).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(/Captura\.png$/));
    abrirArquivoTarefa.mockRejectedValueOnce(new Error("sem programa"));
    await visualizador().getByRole("button", { name: "Abrir" }).click();
    await expect.element(visualizador().getByText(/^Não foi possível abrir Captura\.png/)).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await expect.element(visualizador()).not.toBeInTheDocument();
    await expect.element(miniatura).toHaveFocus();
    expect(app.roteador.state.location.pathname).toBe("/conversa");
    rota = app.roteador.state.location.href;
  }

  // Reaberta, a conversa mostra o que está na pasta agora.
  const naPasta = mostrarArquivoTarefa.mock.calls[0]![0];
  await editarArquivoDeTarefa(naPasta, "não é mais uma imagem");
  await apagarArquivoDeTarefa(naPasta.replace("Captura.png", "parecer.md"));
  await using _app = await montarApp(servidor, rota);
  await expect.element(anexos().getByText("Não é PNG nem JPEG válido")).toBeVisible();
  await expect.element(anexos().getByText("Não está mais na pasta")).toBeVisible();
  await expect.element(anexos().getByRole("button", { name: "Abrir parecer.md" })).not.toBeInTheDocument();
  semIngles();
  await capturar("anexos-ausentes");
});

it("colar uma imagem a anexa; colar texto, também o do Word com a imagem dele, continua igual", async () => {
  ponteDoServidor(servidor);
  await page.viewport(1100, 760);
  await using _app = await montarApp(servidor);
  await expect.element(caixaDoInicio()).toBeVisible();
  const campo = caixaDoInicio().element();
  const png = await imagemPng();

  const texto = new DataTransfer();
  texto.setData("text/plain", "Quais normas?");
  expect(colar(campo, texto)).toBe(false);
  const doWord = new DataTransfer();
  doWord.setData("text/plain", "Quais normas?");
  doWord.items.add(png);
  expect(colar(campo, doWord)).toBe(false);

  // O arquivo copiado no Finder traz o próprio nome como texto, e é anexo.
  const copiado = new DataTransfer();
  copiado.setData("text/plain", "image.png");
  copiado.items.add(png);
  expect(colar(campo, copiado)).toBe(true);
  await escolhidos().getByRole("button", { name: "Tirar Imagem colada" }).click();

  const captura = new DataTransfer();
  captura.items.add(png);
  captura.items.add(new File(["GIF89a"], "animada.gif", { type: "image/gif" }));
  expect(colar(campo, captura)).toBe(true);
  await expect.element(escolhidos().getByRole("img", { name: "Miniatura de Imagem colada" })).toBeVisible();
  // O texto e o conteúdo do Word não viraram anexo: só a captura entrou.
  expect(escolhidos().getByRole("listitem").elements()).toHaveLength(1);
  await expect.element(page.getByText(/^Não entrou: animada\.gif\./)).toBeVisible();
  semIngles();

  // Tirada e colada de novo, vai com o pedido.
  await escolhidos().getByRole("button", { name: "Tirar Imagem colada" }).click();
  await expect.element(escolhidos()).not.toBeInTheDocument();
  const denovo = new DataTransfer();
  denovo.items.add(png);
  colar(campo, denovo);
  await expect.element(escolhidos().getByRole("img", { name: "Miniatura de Imagem colada" })).toBeVisible();
  await caixaDoInicio().fill("O que mostra a imagem?");
  await userEvent.keyboard("{Enter}");
  await expect.element(anexos().getByRole("button", { name: "Ampliar Imagem colada.png" })).toBeVisible();
});

it("Enter logo depois de colar espera a imagem; a falha ao ler o que foi solto ou colado aparece", async () => {
  // A ponte demora a responder que a captura de tela não tem caminho, e o Enter vem antes.
  let responder = (_caminhos: ReadonlyArray<string | null>) => {};
  const resposta = new Promise<ReadonlyArray<string | null>>((resolve) => {
    responder = resolve;
  });
  const anexarSoltos = vi.fn<(arquivos: ReadonlyArray<File>) => Promise<ReadonlyArray<string | null>>>();
  anexarSoltos.mockReturnValueOnce(resposta).mockRejectedValue(new Error("pedido recusado"));
  ponteDoServidor(servidor, { anexarSoltos });
  await page.viewport(1100, 760);
  await using _app = await montarApp(servidor);
  await caixaDoInicio().fill("O que mostra esta imagem?");
  const png = await imagemPng();
  const dados = new DataTransfer();
  dados.items.add(png);
  expect(colar(caixaDoInicio().element(), dados)).toBe(true);
  await userEvent.keyboard("{Enter}");
  responder([null]);
  await expect.element(anexos().getByRole("button", { name: "Ampliar Imagem colada.png" })).toBeVisible();

  // Com a ponte falhando, a imagem entra pelos bytes; o documento, que depende dela, é recusado com aviso.
  const mensagem = page.getByRole("textbox", { name: "Mensagem" });
  const comDocumento = new DataTransfer();
  comDocumento.items.add(png);
  comDocumento.items.add(png);
  comDocumento.items.add(new File(["# Ata"], "ata.md", { type: "text/markdown" }));
  expect(colar(mensagem.element(), comDocumento)).toBe(true);
  await expect
    .element(page.getByText("Não entrou: ata.md. Não foi possível ler agora.", { exact: false }))
    .toBeVisible();
  // As duas se distinguem pelo nome.
  await escolhidos().getByRole("button", { name: "Tirar Imagem colada 2" }).click();
  expect(escolhidos().getByRole("listitem").elements()).toHaveLength(1);
  semIngles();
});

it("a miniatura que falhou numa conversa não fica na outra, de anexo com o mesmo nome", async () => {
  ponteDoServidor(servidor);
  await page.viewport(1100, 760);
  await using app = await montarApp(servidor);
  const conversaCom = async (pedido: string, imagem: File) => {
    await app.roteador.navigate({ to: "/" });
    await caixaDoInicio().fill(pedido);
    const dados = new DataTransfer();
    dados.items.add(imagem);
    colar(caixaDoInicio().element(), dados);
    await userEvent.keyboard("{Enter}");
    await expect.element(mensagens().getByText(pedido)).toBeVisible();
    await expect.element(anexos()).toBeVisible();
    return String(app.roteador.state.location.search.id);
  };
  const png = await imagemPng();
  // Só a assinatura: o servidor a aceita como PNG, e o navegador não a decodifica.
  const truncada = new File([await png.slice(0, 8).arrayBuffer()], "image.png", { type: "image/png" });
  const boa = await conversaCom("Descreva a imagem boa", png);
  const ruim = await conversaCom("Descreva a imagem truncada", truncada);
  await expect.element(anexos().getByText("Não é PNG nem JPEG válido")).toBeVisible();
  // As duas já carregadas, como a que fica na aba Conversar do painel: a troca não desmonta a vista.
  for (const id of [boa, ruim]) app.contexto.conversas.pegar(id);
  await app.roteador.navigate({ to: "/conversa", search: { id: boa } });
  await expect.element(anexos().getByRole("button", { name: "Ampliar Imagem colada.png" })).toBeVisible();
  await app.roteador.navigate({ to: "/conversa", search: { id: ruim } });
  await expect.element(anexos().getByText("Não é PNG nem JPEG válido")).toBeVisible();
  await app.roteador.navigate({ to: "/conversa", search: { id: boa } });
  await expect.element(anexos().getByRole("button", { name: "Ampliar Imagem colada.png" })).toBeVisible();
});
