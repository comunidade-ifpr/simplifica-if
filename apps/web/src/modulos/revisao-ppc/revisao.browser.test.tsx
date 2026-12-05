/**
 * Peças da tela "Revisar um PPC" no Chromium, sem servidor: a linha da pendência (a mensagem inteira
 * só aberta, o trecho do PPC com o rótulo, "Ver no PPC" e "Copiar trecho"), a faixa da IA pausada ("Ver andamento",
 * bloco a bloco, e "Encerrar conferência por aqui") e "Conversas desta revisão".
 */
import type {
  BlocoRevisaoIa,
  EstadoRevisaoIa,
  ListaPendencias,
  PendenciaViva,
} from "@simplifica-if/contratos-app/modulos/revisao-ppc";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import "../../index.css";
import type { Api } from "../../conexao/api.ts";
import { type ContextoApp, ProvedorApp } from "../../contexto.tsx";
import { ControleAtividades } from "../../atividades/ControleAtividades.ts";
import { GerenteConversas } from "../../conversa/GerenteConversas.ts";
import { ControleContinuidade } from "../../continuidade/ControleContinuidade.ts";
import { ControlePainel, SEM_ORIGENS } from "../../painel/ControlePainel.ts";
import { ControleJanelaCompacta } from "../../janela-compacta.ts";
import { ControleRevisao, estadoIaInicial, estadoInicialRevisao, type EstadoRevisao } from "./ControleRevisao.ts";
import { FaixaIa } from "./FaixaIa.tsx";
import { ConversasDaRevisao } from "./ConversasDaRevisao.tsx";
import { FICHA_PPC } from "./conversa.ts";
import { RecargaConversas } from "../../trabalhos/RecargaConversas.ts";
import { LinhaPendencia } from "./LinhaPendencia.tsx";

const montados: Array<() => void> = [];
afterEach(() => {
  for (const desmontar of montados.splice(0)) desmontar();
});

const listaMinima: ListaPendencias = {
  id: "lista-1",
  arquivoOriginal: "/a/PPC.docx",
  sha256: "abc123456789",
  revisao: null,
  arquivoAcompanhado: null,
  conversas: [],
  criadaEm: "2026-11-22T10:00:00Z",
  atualizadaEm: "2026-11-22T10:00:00Z",
  provider: "claude",
  uso: { entrada: 0, saida: 0, cacheLeitura: 0, cacheEscrita: 0, custoUsd: 0 },
  resultado: {
    arquivoOriginal: "/a/PPC.docx",
    arquivoComentado: "/a/PPC - revisão prévia (Simplifica IF).docx",
    dataBase: "2026-11-22",
    curso: { cnct: null, forma: null, origem: "documento" },
    totalCriterios: 3,
    conferidos: 0,
    conferidosIa: 0,
    paraConferirIa: 0,
    leituraIa: "nenhuma",
    criterios: [],
    foraDaRevisao: [],
  },
  pendencias: [],
};

/** A API sem servidor: a faixa pede os modelos da IA (`providers.detectar`), e sem eles mostra o id do modelo. */
const semServidor = {
  chamar: () => Promise.reject(new Error("sem servidor no teste")),
  estado: { obter: () => ({ fase: "sem-servidor" }), observar: () => () => {} },
} as unknown as Api;

function montar(
  elemento: React.ReactNode,
  revisao: ControleRevisao,
  api: Api = semServidor,
  painel = new ControlePainel(),
  conversas = new GerenteConversas(api),
) {
  const contexto: ContextoApp = {
    api,
    conversas,
    recargaConversas: new RecargaConversas(),
    // As atividades sem servidor: a faixa e a lista não as leem.
    atividades: new ControleAtividades(semServidor),
    painel,
    continuidade: new ControleContinuidade(api, painel, [], { ligada: false }),
    janela: new ControleJanelaCompacta(undefined),
    pedidoDoLink: () => undefined,
    origens: SEM_ORIGENS,
    trabalhosDosModulos: async () => [],
    revisao,
  };
  const conteiner = document.createElement("div");
  conteiner.style.cssText = "width:900px";
  document.body.append(conteiner);
  const raiz = createRoot(conteiner);
  raiz.render(<ProvedorApp valor={contexto}>{elemento}</ProvedorApp>);
  montados.push(() => {
    raiz.unmount();
    conteiner.remove();
  });
  return conteiner;
}

const TITULO = "Cita a Resolução CNE/CP nº 1/2021, revogada pela Resolução CNE/CP nº 2/2026, com vigência a confirmar.";
const EXPLICACAO =
  `${TITULO} `.repeat(3) +
  "\nRegras de transição: o PPC elaborado antes da vigência pode manter a citação até a próxima revisão.";

const viva: PendenciaViva = {
  chave: "CT-SUP-12:abc",
  pendencia: {
    ficha: "CT-SUP-12",
    tituloFicha: "Referências com vigência normativa atualizada",
    tema: "Referências",
    ordemTema: 9,
    estado: "a_conferir",
    titulo: TITULO,
    explicacao: EXPLICACAO,
    faltas: ["a norma que a substituiu", "a data da vigência"],
    naoVisto: [],
    oQueFazer: "Substitua a norma revogada pela vigente.",
    trecho: "Resolução CNE/CP nº 1, de 5 de janeiro de 2021",
    secao: "7 REFERÊNCIAS",
    fontes: [],
    tambemEm: [],
    noDocumento: "no-trecho",
    origem: "codigo",
    dependeDoCurso: false,
  },
  situacao: "aberta",
  resolvidaPor: null,
  historico: [],
  sugestao: null,
  aceitaIa: true,
  julgadaPor: null,
  julgadaModelo: null,
};

it("a linha recolhida mostra só o título, em até duas linhas; aberta, a explicação com as quebras, o que falta em lista e o trecho com 'Copiar trecho'", async () => {
  const abertos: string[] = [];
  const revisao = new ControleRevisao({} as Api, {
    inicial: { ...estadoInicialRevisao(), fase: "resultado", listaId: listaMinima.id, lista: listaMinima },
  });
  const conteiner = montar(
    <ul>
      <li data-chave={viva.chave}>
        <LinhaPendencia
          id="pendencia-teste"
          viva={viva}
          aoAbrirLink={(link) => abertos.push(link)}
          linkNoPpc="ifpr://revisao-ppc/lista-1/20261122#p-CT-SUP-12:abc"
        />
      </li>
    </ul>,
    revisao,
  );
  const titulo = () => [...conteiner.querySelectorAll("span")].find((s) => s.textContent === TITULO)!;
  const explicacao = () => conteiner.querySelector<HTMLElement>("[data-explicacao]")!;
  await expect.poll(() => titulo()?.className).toContain("line-clamp-2");
  await expect.element(page.getByText("Trecho no PPC")).not.toBeVisible();

  await page.getByRole("button", { name: /Cita a Resolução/ }).click();
  await expect.poll(() => titulo().className).not.toContain("line-clamp-2");
  expect(explicacao().textContent).toBe(EXPLICACAO);
  expect(explicacao().className).toContain("whitespace-pre-line");
  // A explicação cabe na tela: nada cortado com reticências.
  expect(explicacao().scrollHeight).toBeLessThanOrEqual(explicacao().clientHeight + 1);
  // O que falta, um item por linha.
  await expect.element(page.getByText("O que falta")).toBeVisible();
  expect([...conteiner.querySelectorAll("li li")].map((li) => li.textContent)).toEqual([
    "a norma que a substituiu",
    "a data da vigência",
  ]);
  await expect.element(page.getByText("Trecho no PPC")).toBeVisible();
  await expect.element(page.getByText("Resolução CNE/CP nº 1, de 5 de janeiro de 2021")).toBeVisible();

  let copiado = "";
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText: (texto: string) => ((copiado = texto), Promise.resolve()) },
  });
  await page.getByRole("button", { name: "Copiar trecho" }).click();
  await expect.element(page.getByRole("button", { name: "Trecho copiado" })).toBeVisible();
  expect(copiado).toBe(viva.pendencia.trecho);

  // "Ver no PPC" abre o documento inteiro no painel, no trecho da pendência.
  await page.getByRole("button", { name: "Ver no PPC" }).click();
  expect(abertos).toEqual(["ifpr://revisao-ppc/lista-1/20261122#p-CT-SUP-12:abc"]);
});

it("o painel de uma ação por pendência explica a ação, sem estimativa de tempo nem de custo", async () => {
  // A Api vazia: o painel não pede estimativa ao servidor.
  const revisao = new ControleRevisao({} as Api, {
    inicial: { ...estadoInicialRevisao(), fase: "resultado", listaId: listaMinima.id, lista: listaMinima },
  });
  montar(
    <LinhaPendencia
      id="pendencia-sugerir"
      viva={{ ...viva, pendencia: { ...viva.pendencia, origem: "ia" } }}
      aoAbrirLink={() => undefined}
      linkNoPpc="ifpr://revisao-ppc/lista-1/20261122#p-CT-SUP-12:abc"
    />,
    revisao,
  );
  await page.getByRole("button", { name: /Cita a Resolução/ }).click();
  await page.getByRole("button", { name: "Sugerir texto" }).click();
  const painel = page.getByRole("group", { name: /uma redação para este ponto/ });
  await expect.element(painel).toBeVisible();
  await expect.element(painel.getByText(/A IA usa só o trecho do PPC/)).toBeVisible();
  expect(painel.element().textContent).not.toMatch(/Cerca de|segundos|US\$/);
});

it("o que a IA não recebeu fica numa nota discreta, fora de 'O que falta'", async () => {
  const revisao = new ControleRevisao({} as Api, {
    inicial: { ...estadoInicialRevisao(), fase: "resultado", listaId: listaMinima.id, lista: listaMinima },
  });
  const naoViu: PendenciaViva = {
    ...viva,
    chave: "CT-CURR-05:def",
    pendencia: {
      ...viva.pendencia,
      ficha: "CT-CURR-05",
      titulo: "Ementas do 2º semestre a conferir",
      explicacao: null,
      faltas: [],
      naoVisto: ["as ementas dos componentes do 2º semestre", "a matriz"],
      origem: "ia",
    },
  };
  montar(
    <LinhaPendencia
      id="pendencia-nao-viu"
      viva={naoViu}
      aoAbrirLink={() => undefined}
      linkNoPpc="ifpr://revisao-ppc/lista-1/20261122#p-CT-CURR-05:def"
    />,
    revisao,
  );
  await page.getByRole("button", { name: /Ementas do 2º semestre/ }).click();
  const nota = page.getByText("A revisão não viu: as ementas dos componentes do 2º semestre; a matriz.");
  await expect.element(nota).toBeVisible();
  expect(nota.element().className).toContain("text-muted-foreground");
  await expect.element(page.getByText("O que falta")).not.toBeInTheDocument();
});

it("a pendência sobre a seção inteira mostra a seção, com 'Ver no PPC' e sem citação nem 'Copiar trecho'", async () => {
  const revisao = new ControleRevisao({} as Api, {
    inicial: { ...estadoInicialRevisao(), fase: "resultado", listaId: listaMinima.id, lista: listaMinima },
  });
  const links: string[] = [];
  const naSecao: PendenciaViva = {
    ...viva,
    chave: "CT-CURR-05:ghi",
    pendencia: {
      ...viva.pendencia,
      ficha: "CT-CURR-05",
      titulo: "As ementas de vários componentes repetem o mesmo texto genérico",
      explicacao: null,
      faltas: [],
      trecho: null,
      secao: "5.7 EMENTÁRIO",
      noDocumento: "na-secao",
      origem: "ia",
    },
  };
  montar(
    <LinhaPendencia
      id="pendencia-na-secao"
      viva={naSecao}
      aoAbrirLink={(link) => links.push(link)}
      linkNoPpc="ifpr://revisao-ppc/lista-1/20261122#p-CT-CURR-05:ghi"
    />,
    revisao,
  );
  await page.getByRole("button", { name: /repetem o mesmo texto genérico/ }).click();
  await expect.element(page.getByText("Seção no PPC:")).toBeVisible();
  await expect.element(page.getByText("Trecho no PPC")).not.toBeInTheDocument();
  await expect.element(page.getByRole("button", { name: "Copiar trecho" })).not.toBeInTheDocument();
  expect(document.querySelector("[data-secao-no-ppc]")!.textContent).toContain("5.7 EMENTÁRIO");
  await page.getByRole("button", { name: "Ver no PPC" }).click();
  expect(links).toEqual(["ifpr://revisao-ppc/lista-1/20261122#p-CT-CURR-05:ghi"]);
});

const bloco = (
  id: string,
  ordemTema: number,
  tema: string,
  estado: BlocoRevisaoIa["estado"],
  extra: Partial<BlocoRevisaoIa> = {},
): BlocoRevisaoIa => ({
  id,
  tipo: "focal",
  tema,
  ordemTema,
  fichas: 1,
  titulosFichas: [`Critério de ${tema}`],
  estado,
  etapa: null,
  iniciadoEm: null,
  ultimaAtividadeEm: null,
  naoConferidas: 0,
  pendenciasEncontradas: 0,
  segundos: null,
  ...extra,
});

const pausada = {
  id: "revisao-1",
  lista: "lista-1",
  arquivoOriginal: "/a/PPC.docx",
  provider: "claude",
  modelo: "claude-sonnet-5-5",
  modo: "rapido",
  situacao: "pausada",
  motivo: "O Claude demorou demais para responder sobre o tema “Matriz” (j-02).",
  limite: false,
  blocoPausado: "j-02",
  blocos: [
    bloco("s-01-1", 1, "Identificação", "pronto", { segundos: 30, pendenciasEncontradas: 1 }),
    bloco("j-02", 2, "Matriz", "pendente"),
    bloco("j-03", 3, "Estágio", "pendente"),
  ],
  estimativa: {
    provider: "claude",
    blocos: 3,
    fichas: 3,
    tokensEntrada: 1,
    tokensSaida: 1,
    minutos: 1,
    custoUsd: null,
    percentualJanela: 1,
    limiteDoPlano: "do limite de 5 horas",
  },
  uso: { entrada: 1000, saida: 200, cacheLeitura: 0, cacheEscrita: 0, custoUsd: 0 },
  resultado: null,
  criadaEm: "2026-11-22T10:00:00Z",
  atualizadaEm: "2026-11-22T10:05:00Z",
} satisfies EstadoRevisaoIa;

const estadoComIa = (estadoIa: EstadoRevisaoIa): EstadoRevisao => ({
  ...estadoInicialRevisao(),
  fase: "resultado",
  listaId: listaMinima.id,
  lista: listaMinima,
  ia: {
    ...estadoIaInicial(),
    providerEscolhido: estadoIa.provider,
    usaveis: ["claude"],
    modo: estadoIa.modo,
    estado: estadoIa,
  },
});

it("a faixa pausada: 'Ver andamento' abre o painel por tema, e 'Encerrar conferência por aqui' encerra", async () => {
  let encerrou = 0;
  const clienteFake = {
    "revisaoPpc.apagarIa": () => {
      encerrou += 1;
      return Promise.resolve(null);
    },
    "revisaoPpc.lista": () => Promise.resolve(listaMinima),
    "revisaoPpc.prepararIa": () => Promise.resolve({ ...pausada, situacao: "preparada" as const }),
    "providers.detectar": () => Promise.reject(new Error("sem detecção no teste")),
  };
  const apiFake = {
    chamar: (fn: (cliente: typeof clienteFake) => Promise<unknown>) => fn(clienteFake),
  } as unknown as Api;
  const revisao = new ControleRevisao(apiFake, { inicial: estadoComIa(pausada) });
  montar(<FaixaIa faltam={2} />, revisao, apiFake);

  await expect.element(page.getByText("Conferência pausada — 1 de 3 temas")).toBeVisible();
  // Quieta: o painel só abre a pedido.
  expect(page.getByRole("list", { name: "Andamento por tema" }).query()).toBeNull();
  await page.getByRole("button", { name: "Ver andamento" }).click();
  const painel = page.getByRole("list", { name: "Andamento por tema" });
  await expect.element(painel).toBeVisible();
  await expect.element(painel.getByText("1 ponto encontrado", { exact: false })).toBeVisible();
  await expect.element(painel.getByText("30 s", { exact: false })).toBeVisible();
  await expect.element(painel.getByText("A conferência parou neste tema", { exact: false })).toBeVisible();
  await expect.element(painel.getByText(pausada.motivo)).toBeVisible();
  // Sem o nome do modelo (a detecção falhou), o rodapé não mostra o identificador técnico.
  await expect.element(page.getByText(/^Uso: .+ tokens de entrada/)).toBeVisible();
  expect(document.body.textContent).not.toMatch(/claude-sonnet/);

  await page.getByRole("button", { name: "Encerrar conferência por aqui" }).click();
  await expect.poll(() => encerrou).toBe(1);
});

it("sem tema lido, a faixa pausada não oferece encerrar", async () => {
  const semProntos = { ...pausada, blocos: pausada.blocos.map((b) => ({ ...b, estado: "pendente" as const })) };
  const revisao = new ControleRevisao({} as Api, { inicial: estadoComIa(semProntos) });
  montar(<FaixaIa faltam={3} />, revisao);
  await expect.element(page.getByRole("button", { name: "Retomar" })).toBeVisible();
  expect(page.getByRole("button", { name: "Encerrar conferência por aqui" }).query()).toBeNull();
});

it("'Conversas desta revisão': sem conversas, botão direto 'Conversar' abre uma nova no painel", async () => {
  const listaVazia: ListaPendencias = { ...listaMinima, pendencias: [viva], conversas: [] };
  const revisao = new ControleRevisao({} as Api, {
    inicial: { ...estadoInicialRevisao(), fase: "resultado", listaId: listaVazia.id, lista: listaVazia },
  });
  const painel = new ControlePainel();
  montar(<ConversasDaRevisao />, revisao, semServidor, painel, new GerenteConversas(semServidor));
  await page.getByRole("button", { name: "Conversar" }).click();
  expect(painel.obter()).toMatchObject({ aberto: true, aba: "conversar" });
  expect(painel.obter().conversa.id).toBeUndefined();
  expect(painel.obter().conversa.fichas.map((f) => f.chave)).toEqual([FICHA_PPC]);
});

it("'Conversas desta revisão': com conversas, popover com cada uma pelo título (e pela pendência) e a nova", async () => {
  const lista: ListaPendencias = {
    ...listaMinima,
    pendencias: [viva],
    conversas: [
      { conversa: "c1", pasta: "/p/a", pendencia: viva.chave, titulo: "Norma revogada" },
      { conversa: "c2", pasta: "/p/b", pendencia: null, titulo: "" },
    ],
  };
  const revisao = new ControleRevisao({} as Api, {
    inicial: { ...estadoInicialRevisao(), fase: "resultado", listaId: lista.id, lista },
  });
  const painel = new ControlePainel();
  const conversas = new GerenteConversas(semServidor);
  montar(<ConversasDaRevisao />, revisao, semServidor, painel, conversas);
  const gatilho = page.getByRole("button", { name: "Conversas desta revisão (2)" });
  await gatilho.click();
  const popover = page.getByRole("dialog", { name: "Conversas desta revisão" });
  await expect.element(popover.getByRole("button", { name: /^Norma revogada/ })).toBeVisible();
  await expect.element(popover.getByText(`Pendência: ${TITULO}`)).toBeInTheDocument();
  await expect.element(popover.getByRole("button", { name: "Conversa sobre a revisão" })).toBeVisible();

  await popover.getByRole("button", { name: /^Norma revogada/ }).click();
  expect(painel.obter()).toMatchObject({ aberto: true, aba: "conversar" });
  expect(painel.obter().conversa).toMatchObject({ id: "c1", origem: { chave: `revisao-ppc:lista-1#${viva.chave}` } });
  await expect.element(popover).not.toBeInTheDocument();

  await gatilho.click();
  await popover.getByRole("button", { name: "Conversa sobre a revisão" }).click();
  expect(painel.obter().conversa).toMatchObject({ id: "c2", origem: { chave: "revisao-ppc:lista-1~c2" } });

  await gatilho.click();
  await popover.getByRole("button", { name: "Nova conversa sobre esta revisão" }).click();
  expect(painel.obter().conversa.id).toBeUndefined();
  expect(painel.obter().conversa.fichas.map((f) => f.chave)).toEqual([FICHA_PPC]);

  // A conversa apagada (aqui ou em outra janela, quando esta fica sabendo) sai da lista na hora.
  conversas.apagada("c1");
  await page.getByRole("button", { name: "Conversas desta revisão (1)" }).click();
  await expect.element(popover.getByRole("button", { name: /^Norma revogada/ })).not.toBeInTheDocument();
  await expect.element(popover.getByRole("button", { name: "Conversa sobre a revisão" })).toBeVisible();
});
