/**
 * As revisões de PPC na lista "Seus trabalhos" (`docs/plans/navegacao.md`, etapa 4) no Chromium, com o
 * `apps/server` de verdade e os drivers de demonstração, nos estados que a lista mostra: o andamento da
 * leitura com IA escrito na linha; a conversa pedindo atenção, que mostra as conversas da revisão, e o foco
 * que estava numa conversa recolhida, que vai ao "N conversas", com a lista por cima aberta; a primeira carga
 * das revisões que falha, com as conversas no primeiro nível, e a recarga que falha, com as revisões de antes;
 * a lista só com revisões, sem conversas; e a revisão arquivada, desarquivada e apagada pelo botão direito. O
 * item da revisão e as conversas dela estão em `trabalhos.browser.test.tsx`.
 *
 * As atividades da leitura com IA (e o pedido de atenção de uma conversa), a falha de `revisaoPpc.resumos` e
 * a lista de conversas vazia são simuladas (`falsas`); o resto do app fala com o servidor. As conversas que o
 * servidor abre (como outra janela faria) entram na lista pelo `recargaConversas.pedir()`, como entrariam
 * quando a janela volta ao foco.
 */
import type { Atividade, EventoAtividades } from "@simplifica-if/contratos-app";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { iniciarServidorTeste, listaDeTrabalhos, montarApp, semIngles } from "../../../test/navegador.tsx";
import type { Api } from "../../conexao/api.ts";
import {
  conversaPeloServidor,
  conversaVista,
  daRevisao,
  itemDaRevisao,
  linkDaRevisao,
  ponteDaRevisao,
  semRevisoes,
} from "./apoio-navegador.ts";

const falsas = vi.hoisted(() => ({
  /** Quem acompanha as atividades, que recebe as do teste no lugar das do servidor. */
  atividades: undefined as Set<(evento: EventoAtividades) => void> | undefined,
  /** `revisaoPpc.resumos` falha. */
  resumosFalham: false,
  /** `conversa.listar` devolve a lista vazia. */
  semConversas: false,
}));

vi.mock("../../conexao/api.ts", async (original) => {
  const modulo = await original<typeof import("../../conexao/api.ts")>();
  const Efeito = await import("effect/Effect");
  const trocar = <C extends object>(cliente: C): C =>
    new Proxy(cliente, {
      get: (alvo, nome, receptor) => {
        if (nome === "revisaoPpc.resumos" && falsas.resumosFalham)
          return () => Efeito.die("os resumos falharam no teste");
        if (nome === "conversa.listar" && falsas.semConversas) return () => Efeito.succeed([]);
        return Reflect.get(alvo, nome, receptor);
      },
    });
  return {
    ...modulo,
    criarApi: async (...argumentos: Parameters<typeof modulo.criarApi>) => {
      const api = await modulo.criarApi(...argumentos);
      const chamar = ((chamada) => api.chamar((cliente) => chamada(trocar(cliente)))) as Api["chamar"];
      // O fluxo das atividades, com as do teste: um cliente de mentira diz se o fluxo é o delas.
      const ehDasAtividades = Symbol("atividades.acompanhar");
      const acompanhar = ((fluxo, aoItem) => {
        const ouvintes = falsas.atividades;
        const sondado: unknown = fluxo(
          new Proxy({} as Parameters<typeof fluxo>[0], {
            get: (_, nome) => () => (nome === "atividades.acompanhar" ? ehDasAtividades : undefined),
          }),
        );
        if (sondado !== ehDasAtividades || ouvintes === undefined)
          return api.acompanhar((cliente) => fluxo(trocar(cliente)), aoItem);
        const ouvinte = aoItem as (evento: EventoAtividades) => void;
        ouvintes.add(ouvinte);
        return { fim: new Promise<never>(() => {}), cancelar: () => ouvintes.delete(ouvinte) };
      }) as Api["acompanhar"];
      return { ...api, chamar, acompanhar };
    },
  };
});

const servidor = await iniciarServidorTeste({ atrasoLogin: 120 });

afterEach(() => {
  falsas.atividades = undefined;
  falsas.resumosFalham = false;
  falsas.semConversas = false;
});

/** O app com a lista ao lado, sem as revisões dos testes anteriores. */
async function montar(rota = "/") {
  ponteDaRevisao(servidor);
  await page.viewport(1920, 1000);
  const app = await montarApp(servidor, rota);
  try {
    await semRevisoes(app.contexto.api);
  } catch (erro) {
    await app[Symbol.asyncDispose]();
    throw erro;
  }
  return app;
}

it("o andamento da leitura com IA escrito na linha; a conversa que pede atenção mostra as conversas da revisão, e o foco que estava nela vai ao “1 conversa” quando ela recolhe", async () => {
  const ouvintes = new Set<(evento: EventoAtividades) => void>();
  falsas.atividades = ouvintes;
  const avisar = (evento: EventoAtividades) => {
    for (const ouvinte of ouvintes) ouvinte(evento);
  };
  await using app = await montar("/explorar");
  const { api, revisao } = app.contexto;
  await expect.poll(() => ouvintes.size).toBe(1);
  avisar({ _tag: "Retrato", atividades: [] });
  const lista = (await revisao.revisar(servidor.ppc))!;
  revisao.sair();
  // As atividades do servidor não chegam a esta janela: a resposta pronta não abre as conversas. Vista, para não
  // chegar pronta aos testes seguintes.
  const conversa = await conversaPeloServidor(api, lista, "Sobre a leitura?");
  await api.chamar((c) => c["conversa.marcarVista"]({ sessao: conversa }));
  app.contexto.recargaConversas.pedir();
  const item = itemDaRevisao("PPC de teste");
  await daRevisao(item, lista);
  const botao = item.getByRole("button", { name: "1 conversa" });
  await expect.element(botao).toHaveAttribute("aria-expanded", "false");

  const leitura: Atividade = {
    id: "revisao-ppc:leitura-de-teste",
    titulo: "Revisão de “PPC de teste”",
    rota: `/revisao-ppc?id=${lista}`,
    situacao: "andamento",
    detalhe: "IA: 7 de 12 partes",
    desde: "2026-11-30T12:00:00.000Z",
    provider: "claude",
  };
  avisar({ _tag: "Mudou", atividade: leitura });
  await expect.element(linkDaRevisao(item).getByText("IA: 7 de 12 partes")).toBeVisible();
  const { detalhe: _andamento, ...semDetalhe } = leitura;
  avisar({ _tag: "Mudou", atividade: { ...semDetalhe, situacao: "limite" } });
  await expect.element(linkDaRevisao(item).getByText("No limite da assinatura")).toBeVisible();
  avisar({ _tag: "Saiu", id: leitura.id });
  await expect.element(linkDaRevisao(item).getByText("No limite da assinatura")).not.toBeInTheDocument();

  // A conversa da revisão pede permissão: as conversas aparecem, com o estado, e recolhem quando ela para.
  const pedido: Atividade = {
    id: `conversa:${conversa}`,
    titulo: "Conversa “Sobre a leitura?”",
    rota: `/conversa?id=${conversa}`,
    situacao: "permissao",
    desde: "2026-11-30T12:00:00.000Z",
  };
  avisar({ _tag: "Mudou", atividade: pedido });
  const filhas = item.getByRole("list", { name: "Conversas de PPC de teste" });
  await expect.element(filhas.getByText("Pede permissão")).toBeVisible();
  await expect.element(botao).toHaveAttribute("aria-expanded", "true");
  // Fechadas à mão, o pedido de atenção ainda as mostra.
  await botao.click();
  await expect.element(botao).toHaveAttribute("aria-expanded", "true");
  avisar({ _tag: "Saiu", id: pedido.id });
  await expect.element(filhas).not.toBeInTheDocument();
  semIngles();

  // Na lista por cima (a janela estreita), o foco numa conversa que recolhe vai ao "1 conversa", e a lista fica.
  const modoDaLista = () => document.querySelector("[data-lista-trabalhos]")?.getAttribute("data-lista-trabalhos");
  await page.viewport(1000, 800);
  await expect.poll(modoDaLista).toBeUndefined();
  await page.getByRole("banner").getByRole("button", { name: "Seus trabalhos" }).click();
  await expect.poll(modoDaLista).toBe("por-cima");
  avisar({ _tag: "Mudou", atividade: pedido });
  const daLeitura = filhas.getByRole("link", { name: /Sobre a leitura\?/ });
  await expect.element(daLeitura).toBeVisible();
  (daLeitura.element() as HTMLElement).focus();
  avisar({ _tag: "Saiu", id: pedido.id });
  await expect.element(filhas).not.toBeInTheDocument();
  await expect.element(botao).toHaveFocus();
  expect(modoDaLista()).toBe("por-cima");
});

it("se a primeira carga das revisões falha, a lista mostra as conversas no primeiro nível, sem quebrar", async () => {
  falsas.resumosFalham = true;
  await using app = await montar();
  const { revisao } = app.contexto;
  const lista = (await revisao.revisar(servidor.ppc))!;
  revisao.sair();
  await conversaVista(app.contexto, lista, "Sobre a carga que falhou?");
  app.contexto.recargaConversas.pedir();
  const solta = listaDeTrabalhos().getByRole("link", { name: /Sobre a carga que falhou\?/ });
  await expect.element(solta).toBeVisible();
  expect(solta.element().closest("section > ul > li")).toBe(solta.element().closest("li"));
  expect(listaDeTrabalhos().element().querySelector("[data-trabalho]")).toBeNull();
});

it("a recarga que falha deixa as revisões da carga anterior, com as conversas novas sob elas", async () => {
  await using app = await montar();
  const { revisao } = app.contexto;
  const lista = (await revisao.revisar(servidor.ppc))!;
  revisao.sair();
  await conversaVista(app.contexto, lista, "Antes da falha?");
  app.contexto.recargaConversas.pedir();
  const item = itemDaRevisao("PPC de teste");
  await daRevisao(item, lista);
  await expect.element(item.getByRole("button", { name: "1 conversa" })).toBeVisible();

  // A recarga seguinte falha nas revisões: as conversas chegam, e a revisão de antes continua com elas.
  falsas.resumosFalham = true;
  await conversaVista(app.contexto, lista, "Durante a falha?");
  app.contexto.recargaConversas.pedir();
  await expect.element(item.getByRole("button", { name: "2 conversas" })).toHaveAttribute("aria-expanded", "false");
  expect(
    listaDeTrabalhos()
      .getByRole("link", { name: /Durante a falha\?/ })
      .query(),
  ).toBeNull();
});

it("a lista só com revisões, sem conversas", async () => {
  falsas.semConversas = true;
  await using app = await montar();
  const { revisao } = app.contexto;
  const lista = (await revisao.revisar(servidor.ppc))!;
  revisao.sair();
  const item = itemDaRevisao("PPC de teste");
  await daRevisao(item, lista);
  await expect.element(listaDeTrabalhos().getByText("Nada por aqui ainda.")).not.toBeInTheDocument();
  expect(item.getByRole("button", { name: /conversa/ }).query()).toBeNull();
  expect(listaDeTrabalhos().getByRole("button", { name: "Selecionar" }).query()).toBeNull();
  semIngles();
});

it("botão direito na revisão: arquiva junto com as conversas filhas, desarquiva e apaga pela barra lateral", async () => {
  await using app = await montar();
  const { revisao } = app.contexto;
  const { roteador } = app;
  const lista = (await revisao.revisar(servidor.ppc))!;
  revisao.sair();
  await conversaVista(app.contexto, lista, "Filha que acompanha o arquivamento?");
  app.contexto.recargaConversas.pedir();
  const item = itemDaRevisao("PPC de teste");
  await daRevisao(item, lista);
  await expect.element(item.getByRole("button", { name: "1 conversa" })).toBeVisible();

  // Arquivar pelo botão direito leva a revisão e a filha para Arquivados (sem vazar a filha na lista ativa).
  await userEvent.click(linkDaRevisao(item), { button: "right" });
  await page.getByRole("menuitem", { name: "Arquivar" }).click();
  await expect.element(item).not.toBeInTheDocument();
  const rodape = listaDeTrabalhos().getByRole("button", { name: /Arquivados/ });
  await expect.element(rodape).toBeVisible();
  expect(
    listaDeTrabalhos()
      .getByRole("link", { name: /Filha que acompanha o arquivamento\?/ })
      .query(),
  ).toBeNull();
  semIngles();

  // Em Arquivados, a revisão aparece com a filha sob ela; desarquivar traz as duas de volta.
  await rodape.click();
  const arquivados = listaDeTrabalhos().getByRole("heading", { name: "Arquivados" });
  await expect.element(arquivados).toBeVisible();
  const itemArquivado = itemDaRevisao("PPC de teste");
  await expect.element(itemArquivado.getByRole("button", { name: "1 conversa" })).toBeVisible();
  await userEvent.click(linkDaRevisao(itemArquivado), { button: "right" });
  await page.getByRole("menuitem", { name: "Desarquivar" }).click();
  await expect.element(arquivados).not.toBeInTheDocument();
  await expect.element(item).toBeVisible();

  // Apagar uma revisão que NÃO está na tela não muda a rota atual.
  await roteador.navigate({ to: "/explorar" });
  const segundaLista = (await revisao.revisar(servidor.ppc))!;
  revisao.sair();
  // A mais nova vem primeiro.
  const segunda = itemDaRevisao("PPC de teste").first();
  await daRevisao(segunda, segundaLista);
  await userEvent.click(linkDaRevisao(segunda), { button: "right" });
  await page.getByRole("menuitem", { name: "Apagar…" }).click();
  const dialogo = page.getByRole("alertdialog", { name: /^Apagar a revisão/ });
  await dialogo.getByRole("button", { name: "Apagar a revisão" }).click();
  await expect.element(dialogo).not.toBeInTheDocument();
  await expect.element(item).toHaveLength(1);
  expect(roteador.state.location.pathname).toBe("/explorar");

  // Apagar a revisão aberta pelo botão direito na barra lateral: confirma, apaga e volta ao Início.
  await linkDaRevisao(item).click();
  await expect.poll(() => roteador.state.location.pathname).toBe("/revisao-ppc");
  await userEvent.click(linkDaRevisao(item), { button: "right" });
  await page.getByRole("menuitem", { name: "Apagar…" }).click();
  await dialogo.getByRole("button", { name: "Apagar a revisão" }).click();
  await expect.element(dialogo).not.toBeInTheDocument();
  await expect.element(item).not.toBeInTheDocument();
  await expect.poll(() => roteador.state.location.pathname).toBe("/");
  semIngles();
});
