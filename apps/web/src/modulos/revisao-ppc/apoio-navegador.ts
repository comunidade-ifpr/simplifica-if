/**
 * Apoio dos testes de navegador da revisão de PPC (os `*.browser.test.tsx` desta pasta): a ponte com o PPC
 * sintético do servidor de teste, a revisão prévia pelo botão "Escolher o PPC", a coluna ao lado do Word (a
 * janela compacta), as conversas que o servidor abre ao lado de uma revisão, como outra janela faria, e a
 * revisão na lista "Seus trabalhos".
 */
import type { ListaPendencias } from "@simplifica-if/contratos-app/modulos/revisao-ppc";
import type { JanelaDesktop, PonteDesktop } from "@simplifica-if/contratos-app/ponte";
import { expect, vi } from "vite-plus/test";
import { type Locator, page } from "vite-plus/test/browser";
import type { ServidorTeste } from "../../../vite.config.ts";
import { aguardar, listaDeTrabalhos, montarApp } from "../../../test/navegador.tsx";
import { ponteDoServidor, ponteTeste } from "../../../test/ponte.ts";
import type { Api } from "../../conexao/api.ts";
import type { ContextoApp } from "../../contexto.tsx";
import type { ControleRevisao } from "./ControleRevisao.ts";

/** A ponte do desktop ligada ao servidor de teste, com o diálogo do arquivo devolvendo o PPC sintético dele. */
export const ponteDaRevisao = (servidor: ServidorTeste, parcial: Partial<PonteDesktop> = {}): PonteDesktop =>
  ponteDoServidor(servidor, { escolherDocx: async () => servidor.ppc, ...parcial });

/**
 * "Escolher o PPC" na entrada da revisão; devolve a lista de pendências quando a revisão prévia termina. Pelo
 * estado, e não pelo nome do arquivo na tela, que também aparece nas revisões recentes.
 */
export async function escolherOPpc(revisao: ControleRevisao): Promise<ListaPendencias> {
  await page.getByRole("button", { name: "Escolher o PPC" }).click();
  return aguardar(() => {
    const { fase, lista } = revisao.obter();
    expect(fase).toBe("resultado");
    expect(lista).toBeDefined();
    return lista!;
  });
}

/**
 * A ponte com a janela compacta simulada, que guarda os pedidos de ligar, desligar e do alfinete. `liga` diz se
 * o desktop liga o modo (falso: a janela que não saiu da tela cheia a tempo).
 */
export function ponteComJanela(
  servidor: ServidorTeste,
  {
    plataforma = "darwin",
    abrirDocumento = async () => {},
    liga = true,
  }: {
    readonly plataforma?: "darwin" | "win32";
    readonly abrirDocumento?: (caminho: string) => Promise<void>;
    readonly liga?: boolean;
  } = {},
) {
  const compacta = vi.fn(async (ligar: boolean) => ligar && liga);
  const naFrente = vi.fn(async (_sempre: boolean) => {});
  const janela: JanelaDesktop = { ...ponteTeste().janela, plataforma, compacta, naFrente };
  ponteDaRevisao(servidor, { abrirDocumento, janela });
  return { compacta, naFrente };
}

/** A revisão do PPC de teste na tela inteira, a 1280 × 900. */
export async function montarComRevisao(servidor: ServidorTeste) {
  await page.viewport(1280, 900);
  const app = await montarApp(servidor, "/revisao-ppc");
  try {
    await escolherOPpc(app.contexto.revisao);
  } catch (erro) {
    await app[Symbol.asyncDispose]();
    throw erro;
  }
  return app;
}

/** "Corrigir no Word": o modo liga, e a janela vira a coluna (o desktop encolhe a janela; aqui, a página). */
export async function paraAColuna({ roteador }: Pick<Awaited<ReturnType<typeof montarApp>>, "roteador">) {
  await page.getByRole("button", { name: "Corrigir no Word" }).click();
  await expect.poll(() => roteador.state.location.search).toMatchObject({ compacto: 1 });
  await page.viewport(380, 760);
}

/** Espera o turno da conversa terminar no servidor. */
export async function respondida(api: Api, conversa: string): Promise<void> {
  await aguardar(async () => {
    const resumo = (await api.chamar((c) => c["conversa.listar"]({}))).find((c) => c.id === conversa);
    expect(resumo?.turnos).toBeGreaterThan(0);
    expect(resumo?.estado).not.toBe("respondendo");
  });
}

/** Uma conversa ao lado da revisão `lista`, aberta pelo servidor (como outra janela faria), já respondida. */
export async function conversaPeloServidor(api: Api, lista: string, texto: string): Promise<string> {
  const { conversa } = await api.chamar((c) =>
    c["revisaoPpc.conversarSobre"]({ lista, provider: "claude", ppc: false, docx: false }),
  );
  await api.chamar((c) => c["conversa.enviar"]({ sessao: conversa, texto }));
  await respondida(api, conversa);
  return conversa;
}

/**
 * `conversaPeloServidor`, com a resposta vista (sem a "resposta pronta", que pede atenção e mostra as conversas
 * da revisão recolhida), também nesta janela. A "resposta pronta" chega e sai pelo acompanhamento das
 * atividades, que corre à parte das chamadas: depois de `conversa.marcarVista` responder, ela ainda pode
 * chegar e abrir as conversas por um instante. Por isso espera a janela vê-la sair. Só com as atividades do
 * servidor (não as simuladas de um teste).
 */
export async function conversaVista(
  { api, atividades }: Pick<ContextoApp, "api" | "atividades">,
  lista: string,
  texto: string,
): Promise<string> {
  const { conversa } = await api.chamar((c) =>
    c["revisaoPpc.conversarSobre"]({ lista, provider: "claude", ppc: false, docx: false }),
  );
  const id = `conversa:${conversa}`;
  // O servidor publica a "resposta pronta" no fim do turno, antes de `marcarVista` poder tirá-la.
  let chegouPronta = false;
  const parar = atividades.observar(() => {
    chegouPronta ||= atividades.obter().atividades.some((a) => a.id === id && a.situacao === "pronta");
  });
  try {
    await api.chamar((c) => c["conversa.enviar"]({ sessao: conversa, texto }));
    await respondida(api, conversa);
    await api.chamar((c) => c["conversa.marcarVista"]({ sessao: conversa }));
    await expect
      .poll(() => chegouPronta && atividades.obter().atividades.every((a) => a.id !== id), {
        message: "a resposta pronta chegou e saiu das atividades desta janela",
      })
      .toBe(true);
  } finally {
    parar();
  }
  return conversa;
}

/**
 * Apaga as revisões dos testes anteriores (o servidor é um só no arquivo): o PPC de teste dá a todas o mesmo
 * título, e o item de cada teste se acha por ele. As conversas delas ficam, no primeiro nível. Pelas listas, e
 * não pelos resumos, que alguns testes fazem falhar.
 */
export async function semRevisoes(api: Api): Promise<void> {
  for (const { id } of await api.chamar((c) => c["revisaoPpc.listas"]({})))
    await api.chamar((c) => c["revisaoPpc.apagarLista"]({ lista: id }));
}

/** O item da revisão de `titulo` na lista (o que tem o link dela; os das conversas não começam pelo título). */
export const itemDaRevisao = (titulo: string): Locator =>
  listaDeTrabalhos()
    .getByRole("listitem")
    .filter({ has: page.getByRole("link", { name: new RegExp(`^${titulo}`) }) });

/** O link da revisão no item (o primeiro dele; os das conversas vêm depois). */
export const linkDaRevisao = (item: Locator): Locator => item.getByRole("link").first();

/** Espera o item ser o da revisão `lista`. */
export async function daRevisao(item: Locator, lista: string): Promise<void> {
  await expect.element(linkDaRevisao(item)).toHaveAttribute("href", `/revisao-ppc?id=${lista}`);
}
