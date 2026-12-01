/**
 * A mesma revisão em duas janelas do desktop ("Várias janelas", `docs/plans/multitarefa.md`): cada janela tem
 * a sua conexão com o `apps/server` de verdade, e o servidor não muda. Uma janela (a tela) e outra conexão (o
 * `ControleRevisao` de uma segunda janela) acompanham a revisão no Word; o "Feito" de uma chega à outra pelo
 * `revisaoPpc.acompanharLista`, nos dois sentidos. A revisão apagada numa janela sai da outra, que avisa.
 */
import { expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { conectar, iniciarServidorTeste, montarApp, semIngles } from "../../../test/navegador.tsx";
import { escolherOPpc, ponteDaRevisao } from "./apoio-navegador.ts";

const servidor = await iniciarServidorTeste({ atrasoLogin: 120 });

/** A revisão do PPC de teste acompanhada no Word, de volta à tela inteira; devolve o app e o id da revisão. */
async function montarAcompanhando() {
  ponteDaRevisao(servidor, { abrirDocumento: async () => {} });
  await page.viewport(1280, 900);
  const app = await montarApp(servidor, "/revisao-ppc");
  try {
    const { id } = await escolherOPpc(app.contexto.revisao);
    await page.getByRole("button", { name: "Corrigir no Word" }).click();
    await page.getByRole("button", { name: "Voltar ao app inteiro" }).click();
    await expect.element(page.getByRole("region", { name: "Acompanhamento no Word" })).toBeVisible();
    return { app, id };
  } catch (erro) {
    await app[Symbol.asyncDispose]();
    throw erro;
  }
}

it("duas janelas na mesma revisão acompanhada: o Feito de uma aparece na outra", async () => {
  const { app, id } = await montarAcompanhando();
  await using _app = app;
  expect(app.contexto.revisao.obter().lista?.arquivoAcompanhado).not.toBeNull();

  // A segunda janela: outra conexão, que abre a mesma revisão (e a acompanha, porque ela está no Word).
  {
    await using segunda = await conectar(servidor);
    const revisao = segunda.contexto.revisao;
    await revisao.abrir(id);
    const resolvidasNaSegunda = () =>
      revisao
        .obter()
        .lista?.pendencias.filter((p) => p.situacao === "resolvida")
        .map((p) => p.chave) ?? [];
    await expect.poll(() => revisao.obter().lista?.id).toBe(id);
    expect(resolvidasNaSegunda()).toEqual([]);

    // A primeira marca Feito; a segunda vê.
    await page.getByRole("button", { name: /O AEE aparece como componente/ }).click();
    await page.getByRole("button", { name: "Feito", exact: true }).click();
    await expect.element(page.getByText(/^1 de \d+ feitas?$/).first()).toBeInTheDocument();
    await expect.poll(resolvidasNaSegunda).toHaveLength(1);

    // A segunda desfaz; a tela da primeira volta a zero.
    await revisao.marcar(resolvidasNaSegunda()[0]!, "aberta");
    await expect.element(page.getByText(/^0 de \d+ feitas?$/).first()).toBeInTheDocument();
    expect(app.contexto.revisao.obter().lista?.pendencias.every((p) => p.situacao === "aberta")).toBe(true);
  }
});

it("a revisão apagada em outra janela: esta sai dela, com o aviso, e o PPC sai do painel", async () => {
  const { app, id: lista } = await montarAcompanhando();
  await using _app = app;
  await page.getByRole("button", { name: "Ver PPC" }).click();
  await expect.element(page.getByRole("article", { name: "PPC em revisão" })).toBeVisible();

  {
    await using segunda = await conectar(servidor);
    await segunda.api.chamar((c) => c["revisaoPpc.apagarLista"]({ lista }));
  }
  await expect.element(page.getByText("Esta revisão foi apagada.")).toBeVisible();
  await expect.element(page.getByRole("button", { name: "Escolher o PPC" })).toBeVisible();
  const { painel } = app.contexto;
  expect(painel.obter().historico.links.some((link) => link.startsWith(`ifpr://revisao-ppc/${lista}/`))).toBe(false);
  await expect.element(page.getByRole("article", { name: "PPC em revisão" })).not.toBeInTheDocument();
  semIngles();
});
