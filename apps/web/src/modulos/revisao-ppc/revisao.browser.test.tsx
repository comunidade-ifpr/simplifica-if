/**
 * Peças da tela "Revisar um PPC" no Chromium, sem servidor: a linha da pendência (local e transversal com
 * múltiplas evidências), `NavTemas` + `SeletorTema` com separação de Cruzamentos, `LeitorRevisao` com âncoras
 * sob demanda e barra de pontas, a faixa da IA pausada e "Conversas desta revisão".
 */
import type {
  BlocoRevisaoIa,
  DocumentoRevisado,
  EstadoRevisaoIa,
  ListaPendencias,
  PendenciaViva,
} from "@simplifica-if/contratos-app/modulos/revisao-ppc";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import "../../index.css";
import { ControleAtividades } from "../../atividades/ControleAtividades.ts";
import type { Api } from "../../conexao/api.ts";
import { type ContextoApp, ProvedorApp } from "../../contexto.tsx";
import { ControleContinuidade } from "../../continuidade/ControleContinuidade.ts";
import { GerenteConversas } from "../../conversa/GerenteConversas.ts";
import { ContextoMemoria, MemoriaLeitor } from "../../leitor/carga.ts";
import { ControlePainel, SEM_ORIGENS } from "../../painel/ControlePainel.ts";
import { RecargaConversas } from "../../trabalhos/RecargaConversas.ts";
import { ControleRevisao, estadoIaInicial, estadoInicialRevisao, type EstadoRevisao } from "./ControleRevisao.ts";
import { ConversasDaRevisao } from "./ConversasDaRevisao.tsx";
import { FICHA_PPC } from "./conversa.ts";
import { FaixaIa } from "./FaixaIa.tsx";
import { linksDaRevisao } from "./LeitorRevisao.tsx";
import { LinhaPendencia } from "./LinhaPendencia.tsx";
import { ORDEM_CRUZAMENTOS, TITULO_CRUZAMENTOS, type TemaNavegacao } from "./lista.ts";
import { NavTemas, SeletorTema } from "./NavTemas.tsx";

const montados: Array<() => void> = [];
afterEach(() => {
  for (const desmontar of montados.splice(0)) desmontar();
});

const listaMinima: ListaPendencias = {
  id: "lista-1",
  arquivoOriginal: "/a/PPC.docx",
  sha256: "abc123456789",
  revisao: null,
  conversas: [],
  criadaEm: "2026-11-22T10:00:00Z",
  atualizadaEm: "2026-11-22T10:00:00Z",
  provider: "claude",
  uso: { entrada: 0, saida: 0, cacheLeitura: 0, cacheEscrita: 0, custoUsd: 0 },
  resultado: {
    arquivoOriginal: "/a/PPC.docx",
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
    atividades: new ControleAtividades(semServidor),
    painel,
    continuidade: new ControleContinuidade(api, painel, [], { ligada: false }),
    pedidoDoLink: () => undefined,
    origens: SEM_ORIGENS,
    trabalhosDosModulos: async () => [],
    revisao,
  };
  const conteiner = document.createElement("div");
  conteiner.style.cssText = "width:900px";
  document.body.append(conteiner);
  const raiz = createRoot(conteiner);
  raiz.render(
    <ContextoMemoria value={new MemoriaLeitor()}>
      <ProvedorApp valor={contexto}>{elemento}</ProvedorApp>
    </ContextoMemoria>,
  );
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
  chave: "referencias-vigencia-atualizada:abc",
  pendencia: {
    ficha: "referencias-vigencia-atualizada",
    tituloFicha: "Referências com vigência normativa atualizada",
    escopo: "local",
    tema: "Base legal e referências",
    ordemTema: 11,
    estado: "a_conferir",
    titulo: TITULO,
    explicacao: EXPLICACAO,
    faltas: ["a norma que a substituiu", "a data da vigência"],
    naoVisto: [],
    oQueFazer: "Substitua a norma revogada pela vigente.",
    evidencias: [{ secao: "7 REFERÊNCIAS", trecho: "Resolução CNE/CP nº 1, de 5 de janeiro de 2021" }],
    secaoAlvo: null,
    fontes: [],
    tambemEm: [],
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

const vivaTransversal: PendenciaViva = {
  chave: "cruzamento-carga-horaria:xyz",
  pendencia: {
    ficha: "cruzamento-carga-horaria",
    tituloFicha: "Fechamento aritmético entre carga horária e matriz",
    escopo: "transversal",
    tema: TITULO_CRUZAMENTOS,
    ordemTema: ORDEM_CRUZAMENTOS,
    estado: "nao_atende",
    titulo: "Carga horária total diverge entre identificação e matriz curricular.",
    explicacao: "A identificação declara 1200h, mas a matriz soma 1600h.",
    faltas: [],
    naoVisto: [],
    oQueFazer: "Alinhe a carga horária nas duas seções do PPC.",
    evidencias: [
      { secao: "1.1 Dados gerais", trecho: "Carga horária total do curso: 1200 horas.", papel: "Na identificação" },
      { secao: "5.4 Matriz curricular", trecho: "Total geral da matriz: 1600 horas.", papel: "Na matriz" },
    ],
    secaoAlvo: null,
    fontes: [],
    tambemEm: [],
    origem: "ia",
    dependeDoCurso: false,
  },
  situacao: "aberta",
  resolvidaPor: null,
  historico: [],
  sugestao: null,
  aceitaIa: true,
  julgadaPor: "claude",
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
          linkPpc="ifpr://revisao-ppc/lista-1/20261122"
        />
      </li>
    </ul>,
    revisao,
  );
  const titulo = () => [...conteiner.querySelectorAll("span")].find((s) => s.textContent === TITULO)!;
  const explicacao = () => conteiner.querySelector<HTMLElement>("[data-explicacao]")!;
  await expect.poll(() => titulo()?.className).toContain("line-clamp-2");
  await expect.element(page.getByText("Trecho no PPC")).not.toBeVisible();

  await page.getByRole("button", { name: /^Conferir Cita a Resolução/ }).click();
  await expect.poll(() => titulo().className).not.toContain("line-clamp-2");
  expect(explicacao().textContent).toBe(EXPLICACAO);
  expect(explicacao().className).toContain("whitespace-pre-line");
  expect(explicacao().scrollHeight).toBeLessThanOrEqual(explicacao().clientHeight + 1);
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
  expect(copiado).toBe(viva.pendencia.evidencias[0]!.trecho);

  await page.getByRole("button", { name: "Ver no PPC", exact: true }).click();
  expect(abertos).toEqual(["ifpr://revisao-ppc/lista-1/20261122#p-referencias-vigencia-atualizada:abc"]);
});

it("pendência transversal com múltiplas evidências mostra seções cruzadas, Pontos comparados com âncoras ~0/~1 e sem Sugerir texto único", async () => {
  const abertos: string[] = [];
  const revisao = new ControleRevisao({} as Api, {
    inicial: { ...estadoInicialRevisao(), fase: "resultado", listaId: listaMinima.id, lista: listaMinima },
  });
  montar(
    <ul>
      <li data-chave={vivaTransversal.chave}>
        <LinhaPendencia
          id="pendencia-transversal"
          viva={vivaTransversal}
          aoAbrirLink={(link) => abertos.push(link)}
          linkPpc="ifpr://revisao-ppc/lista-1/20261122"
        />
      </li>
    </ul>,
    revisao,
  );
  await expect.element(page.getByText("1.1 Dados gerais ↔ 5.4 Matriz curricular")).toBeVisible();
  await expect.element(page.getByText("Cruzamento", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: /^Corrigir Carga horária total diverge/ }).click();
  await expect.element(page.getByText("Pontos comparados no PPC")).toBeVisible();
  await expect.element(page.getByText("Na identificação")).toBeVisible();
  await expect.element(page.getByText("Carga horária total do curso: 1200 horas.")).toBeVisible();
  await expect.element(page.getByText("Na matriz")).toBeVisible();
  await expect.element(page.getByText("Total geral da matriz: 1600 horas.")).toBeVisible();
  // Com 2+ seções distintas, não oferece "Sugerir texto" único; mantém "Conversar sobre esta pendência".
  await expect.element(page.getByRole("button", { name: /Sugerir texto/ })).not.toBeInTheDocument();
  await expect.element(page.getByRole("button", { name: "Conversar sobre esta pendência" })).toBeVisible();

  const botoesVer = page.getByRole("button", { name: "Ver no PPC", exact: true });
  await botoesVer.nth(0).click();
  await botoesVer.nth(1).click();
  expect(abertos).toEqual([
    "ifpr://revisao-ppc/lista-1/20261122#p-cruzamento-carga-horaria:xyz~0",
    "ifpr://revisao-ppc/lista-1/20261122#p-cruzamento-carga-horaria:xyz~1",
  ]);
});

it("NavTemas e SeletorTema separam visualmente Por seção do PPC de Cruzamentos", async () => {
  const temas: ReadonlyArray<TemaNavegacao> = [
    { ordem: 1, tema: "Identificação e oferta", transversal: false, abertas: 2, gravidade: "corrigir", naoLido: false },
    {
      ordem: 5,
      tema: "Organização curricular e matriz",
      transversal: false,
      abertas: 0,
      gravidade: null,
      naoLido: false,
    },
    {
      ordem: ORDEM_CRUZAMENTOS,
      tema: TITULO_CRUZAMENTOS,
      transversal: true,
      abertas: 1,
      gravidade: "corrigir",
      naoLido: false,
    },
  ];
  const escolhidos: Array<number | null> = [];
  const revisao = new ControleRevisao({} as Api, { inicial: estadoInicialRevisao() });
  montar(
    <div>
      <NavTemas
        temas={temas}
        tema={null}
        aoEscolher={(t) => escolhidos.push(t)}
        feitas="1 de 3 feitas"
        contagemFeitas={1}
        contagemTotal={3}
        sobre={null}
      />
      <SeletorTema temas={temas} tema={null} aoEscolher={(t) => escolhidos.push(t)} />
    </div>,
    revisao,
  );
  const nav = page.getByRole("navigation", { name: "Temas" });
  await expect.element(nav.getByText("Por seção do PPC")).toBeVisible();
  await expect.element(nav.getByText("Cruzamentos", { exact: true })).toBeVisible();
  await nav.getByRole("button", { name: /Cruzamentos entre seções/ }).click();
  expect(escolhidos).toEqual([ORDEM_CRUZAMENTOS]);

  // SeletorTema (< 960 px) também separa os dois grupos.
  await page.getByRole("combobox", { name: "Tema" }).click();
  await expect.element(page.getByText("Por seção do PPC").nth(1)).toBeVisible();
  await expect.element(page.getByRole("option", { name: /Cruzamentos entre seções \(1\)/ })).toBeVisible();
  await page.getByRole("option", { name: /Cruzamentos entre seções \(1\)/ }).click();
  expect(escolhidos).toEqual([ORDEM_CRUZAMENTOS, ORDEM_CRUZAMENTOS]);
});

it("LeitorRevisao exibe transversais sob demanda com etiquetas (1/2)/(2/2) e barra de pontas no topo", async () => {
  const doc: DocumentoRevisado = {
    titulo: "PPC Radiologia.docx",
    markdown: [
      "## 1.1 Dados gerais",
      "",
      "Carga horária total do curso: 1200 horas.",
      "",
      "## 5.4 Matriz curricular",
      "",
      "Total geral da matriz: 1600 horas.",
      "",
      "## 7 REFERÊNCIAS",
      "",
      "Resolução CNE/CP nº 1, de 5 de janeiro de 2021",
    ].join("\n"),
    ancoras: [
      {
        id: "secao-1",
        rotulo: "1.1 Dados gerais",
        tipo: "identificacao",
        pai: null,
        linha_inicio: 1,
        linha_fim: 4,
        revogado: false,
      },
      {
        id: "p-cruzamento-carga-horaria:xyz~0",
        rotulo: "Fechamento aritmético",
        tipo: "pendencia",
        pai: null,
        linha_inicio: 3,
        linha_fim: 3,
        revogado: false,
      },
      {
        id: "secao-2",
        rotulo: "5.4 Matriz curricular",
        tipo: "matriz_curricular",
        pai: null,
        linha_inicio: 5,
        linha_fim: 8,
        revogado: false,
      },
      {
        id: "p-cruzamento-carga-horaria:xyz~1",
        rotulo: "Fechamento aritmético",
        tipo: "pendencia",
        pai: null,
        linha_inicio: 7,
        linha_fim: 7,
        revogado: false,
      },
      {
        id: "secao-3",
        rotulo: "7 REFERÊNCIAS",
        tipo: "referencias",
        pai: null,
        linha_inicio: 9,
        linha_fim: 11,
        revogado: false,
      },
      {
        id: "p-referencias-vigencia-atualizada:abc",
        rotulo: "Referências",
        tipo: "pendencia",
        pai: null,
        linha_inicio: 11,
        linha_fim: 11,
        revogado: false,
      },
    ],
    marcacoes: [
      {
        id: "p-cruzamento-carga-horaria:xyz~0",
        chave: vivaTransversal.chave,
        texto: "Carga horária total do curso: 1200 horas.",
        escopo: "transversal",
        secao: "1.1 Dados gerais",
        indice: 0,
        total: 2,
      },
      {
        id: "p-cruzamento-carga-horaria:xyz~1",
        chave: vivaTransversal.chave,
        texto: "Total geral da matriz: 1600 horas.",
        escopo: "transversal",
        secao: "5.4 Matriz curricular",
        indice: 1,
        total: 2,
      },
      {
        id: "p-referencias-vigencia-atualizada:abc",
        chave: viva.chave,
        texto: "Resolução CNE/CP nº 1, de 5 de janeiro de 2021",
        escopo: "local",
        secao: "7 REFERÊNCIAS",
        indice: 0,
        total: 1,
      },
    ],
    extracao: {
      quadro: {
        secoes: [
          {
            titulo: "1.1 Dados gerais",
            tipo: "identificacao",
            valor: "Carga horária total do curso: 1200 horas.",
            linhaInicio: 1,
            cortadoParaIa: false,
          },
        ],
        fatos: [
          {
            fato: "carga_horaria_total_h",
            valor: "1200",
            unidade: "horas",
            linha: 3,
            trechoFonte: "Carga horária total do curso: 1200 horas.",
            regra: "quadro",
            alternativas: [],
          },
        ],
        cortadoParaIa: false,
      },
      matriz: {
        origem: "matriz_curricular",
        linhaInicio: 5,
        linhas: [
          ["Componente Curricular", "CH"],
          ["Algoritmos", "80"],
          ["Total", "80"],
        ],
        componentes: ["Algoritmos"],
        cortadaParaIa: false,
        estruturada: null,
      },
      representacaoGrafica: null,
      ementario: {
        linhaInicio: null,
        esperados: 2,
        separados: 2,
        abaixoDaCoberturaMinima: false,
        bibliografiaAgrupada: null,
        componentes: [
          {
            nome: "Algoritmos",
            linha: 5,
            ementa: ["Lógica de programação."],
            basicas: ["FORBELLONE, A. Lógica. Pearson, 2005."],
            complementares: ["MANZANO, J. Algoritmos. Érica, 2012."],
            separado: true,
            foraDoTeto: false,
          },
          {
            nome: "Banco de Dados",
            linha: 9,
            ementa: [],
            basicas: [],
            complementares: [],
            separado: true,
            foraDoTeto: false,
          },
        ],
      },
      normas: { normas: [], naoResolvidas: [] },
      secoes: { classificadas: [], esperadas: [] },
    },
  };

  const api = {
    chamar: (fn: (cliente: { "revisaoPpc.documento": () => Promise<DocumentoRevisado> }) => Promise<unknown>) =>
      fn({ "revisaoPpc.documento": () => Promise.resolve(doc) }),
    estado: { obter: () => ({ fase: "conectada" }), observar: () => () => {} },
  } as unknown as Api;

  const listaComAmbas: ListaPendencias = { ...listaMinima, pendencias: [viva, vivaTransversal] };
  const revisao = new ControleRevisao(api, {
    inicial: { ...estadoInicialRevisao(), fase: "resultado", listaId: listaComAmbas.id, lista: listaComAmbas },
  });
  const saltos: string[] = [];
  const Leitor = linksDaRevisao.Leitor;
  montar(<Leitor caminho="lista-1/v1" fragmento={null} aoAbrirLink={(link) => saltos.push(link)} />, revisao, api);

  // Sem transversal aberta nem no fragmento: só a local aparece marcada; barra transversal não aparece.
  await expect.element(page.getByRole("button", { name: /referencias-vigencia-atualizada · Conferir/ })).toBeVisible();
  expect(page.getByRole("region", { name: "Pontos comparados no PPC" }).query()).toBeNull();
  expect(page.getByRole("button", { name: /cruzamento-carga-horaria \(1\/2\)/ }).query()).toBeNull();

  // Ao abrir a transversal na lista: acendem as duas pontas com (1/2) e (2/2) e surge a barra de salto.
  revisao.alternarPendencia(vivaTransversal.chave);
  const barra = page.getByRole("region", { name: "Pontos comparados no PPC" });
  await expect.element(barra).toBeVisible();
  await expect.element(page.getByRole("button", { name: /cruzamento-carga-horaria \(1\/2\)/ })).toBeVisible();
  await expect.element(page.getByRole("button", { name: /cruzamento-carga-horaria \(2\/2\)/ })).toBeVisible();

  await barra.getByRole("button", { name: /Ir para ponto 2 de 2/ }).click();
  expect(saltos).toEqual(["ifpr://revisao-ppc/lista-1/v1#p-cruzamento-carga-horaria:xyz~1"]);
});

it("LeitorRevisao alterna para 'Dados extraídos', filtra alertas do ementário e salta para a linha no texto", async () => {
  const doc: DocumentoRevisado = {
    titulo: "PPC Informática.docx",
    markdown: [
      "## 1.1 Dados gerais",
      "",
      "Carga horária total: 1200 horas.",
      "",
      "## 5.6 Matriz curricular",
      "",
      "| Componente Curricular | CH |",
      "| --- | --- |",
      "| Algoritmos | 80 |",
      "",
      "## 5.7 Ementário",
      "",
      "Componente curricular: Algoritmos",
      "Ementa: Lógica de programação.",
    ].join("\n"),
    ancoras: [
      {
        id: "secao-1",
        rotulo: "1.1 Dados gerais",
        tipo: "identificacao",
        pai: null,
        linha_inicio: 1,
        linha_fim: 4,
        revogado: false,
      },
    ],
    marcacoes: [],
    extracao: {
      quadro: {
        secoes: [
          {
            titulo: "1.1 Dados gerais",
            tipo: "identificacao",
            valor: "Carga horária total: 1200 horas.",
            linhaInicio: 1,
            cortadoParaIa: false,
          },
        ],
        fatos: [
          {
            fato: "carga_horaria_total_h",
            valor: "1200",
            unidade: "horas",
            linha: 3,
            trechoFonte: "Carga horária total: 1200 horas.",
            regra: "quadro",
            alternativas: [{ valor: "1600", linha: 7 }],
          },
        ],
        cortadoParaIa: false,
      },
      matriz: {
        origem: "matriz_curricular",
        linhaInicio: 5,
        linhas: [
          ["Componente Curricular", "CH"],
          ["Algoritmos", "80"],
        ],
        componentes: ["Algoritmos"],
        cortadaParaIa: false,
        estruturada: {
          formato: "periodos",
          minutosHoraAula: 50,
          semanasAnoLetivo: 40,
          periodos: [
            {
              nome: "1º Semestre",
              componentes: [
                {
                  nome: "Algoritmos",
                  aulasSemanais: 4,
                  chHoraAula: 80,
                  chHoraRelogio: 67,
                  chTotal: null,
                  chFtp: null,
                  chFgb: null,
                  chNp: null,
                  chTeorica: 40,
                  chPratica: 40,
                },
              ],
              subtotaisDeclarados: { ch_total_hora_aula: 100 },
              subtotaisCalculados: { ch_total_hora_aula: 80 },
            },
          ],
          linhasModelo: [],
          totaisDeclarados: { ch_total_hora_aula: 100 },
          totaisCalculados: { ch_total_hora_aula: 80 },
          divergencias: [{ escopo: "1º Semestre", campo: "ch_total_hora_aula", declarado: 100, calculado: 80 }],
        },
      },
      representacaoGrafica: {
        secao: "5.11 Representação gráfica",
        metodo: "bitmap",
        temBitmap: true,
        temDesenhosVetoriais: false,
        extensao: "png",
        tamanhoBytes: 68,
        textoAlternativo: "Fluxograma do curso",
        dataUrl:
          "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
        imagemOmitidaPorTamanho: false,
      },
      ementario: {
        linhaInicio: 11,
        esperados: 2,
        separados: 2,
        abaixoDaCoberturaMinima: false,
        bibliografiaAgrupada: null,
        componentes: [
          {
            nome: "Algoritmos",
            linha: 13,
            ementa: ["Lógica de programação."],
            basicas: ["FORBELLONE, A. Lógica. Pearson, 2005."],
            complementares: [],
            separado: true,
            foraDoTeto: false,
          },
          {
            nome: "Banco de Dados",
            linha: 14,
            ementa: [],
            basicas: [],
            complementares: [],
            separado: true,
            foraDoTeto: false,
          },
        ],
      },
      normas: {
        normas: [
          {
            id: "br/cne-cp/res/2021/1",
            titulo: "Resolução CNE/CP nº 1/2021",
            situacao: "revogada",
            origemBase: "base",
            ocorrencias: 2,
            primeiraLinha: 3,
            nasReferencias: false,
            segura: true,
            regra: "estrutural",
          },
          {
            id: "br/decreto/2004/5154",
            titulo: "Decreto nº 5.154/2004",
            situacao: "a confirmar",
            origemBase: "stub",
            ocorrencias: 1,
            primeiraLinha: 3,
            nasReferencias: true,
            segura: true,
            regra: "estrutural",
          },
          {
            id: "externo:cft/res/2021/146",
            titulo: "Resolução CFT nº 146/2021",
            situacao: "a confirmar",
            origemBase: "externo",
            ocorrencias: 1,
            primeiraLinha: 3,
            nasReferencias: true,
            segura: true,
            regra: "estrutural",
          },
        ],
        naoResolvidas: [{ trecho: "Resolução nº 99/2020", linha: 4, regra: "orgao-ausente" }],
      },
      secoes: {
        classificadas: [
          {
            titulo: "1.1 Dados gerais",
            tipo: "identificacao",
            rotuloTipo: "Identificação do curso",
            origem: "titulo",
            linhaInicio: 1,
            linhaFim: 4,
          },
          {
            titulo: "Anexo livre",
            tipo: "outros",
            rotuloTipo: "Outros",
            origem: "contexto",
            linhaInicio: 14,
            linhaFim: 14,
          },
        ],
        esperadas: [
          { tipo: "matriz_curricular", nome: "Matriz curricular", encontrada: true, linhaInicio: 5 },
          { tipo: "referencias", nome: "Referências", encontrada: false, linhaInicio: null },
        ],
      },
    },
  };
  const api = {
    chamar: (fn: (cliente: { "revisaoPpc.documento": () => Promise<DocumentoRevisado> }) => Promise<unknown>) =>
      fn({ "revisaoPpc.documento": () => Promise.resolve(doc) }),
    estado: { obter: () => ({ fase: "conectada" }), observar: () => () => {} },
  } as unknown as Api;
  const revisao = new ControleRevisao(api, {
    inicial: { ...estadoInicialRevisao(), fase: "resultado", listaId: listaMinima.id, lista: listaMinima },
  });
  const saltos: string[] = [];
  const Leitor = linksDaRevisao.Leitor;
  montar(
    <Leitor caminho="lista-1/v-ext" fragmento="extracao-ementario" aoAbrirLink={(link) => saltos.push(link)} />,
    revisao,
    api,
  );

  // Fragmento `#extracao-ementario` já abre direto na aba de dados extraídos, sem aviso de trecho não encontrado.
  await expect.element(page.getByText("Dados gerais e fatos identificados")).toBeVisible();
  expect(page.getByText("Trecho não encontrado no texto").query()).toBeNull();
  await expect.element(page.getByText("1200 h")).toBeVisible();
  await expect.element(page.getByRole("button", { name: "1600 (linha 7)" })).toBeVisible();
  await expect.element(page.getByText(/Divergência aritmética na matriz/)).toBeVisible();
  await expect.element(page.getByAltText("Fluxograma do curso")).toBeVisible();
  await expect.element(page.getByRole("button", { name: "Resolução CNE/CP nº 1/2021" })).toBeVisible();
  await expect.element(page.getByText("Mapa de seções classificadas")).toBeVisible();

  // Clicar numa norma da base abre o link `ifpr://norma/...`.
  await page.getByRole("button", { name: "Resolução CNE/CP nº 1/2021" }).click();
  expect(saltos.at(-1)).toBe("ifpr://norma/br/cne-cp/res/2021/1");

  // Filtra apenas componentes com alerta no ementário: Algoritmos (OK) some e Banco de Dados fica.
  await page.getByRole("radio", { name: /Só com alerta \(1\)/ }).click();
  await expect.element(page.getByRole("button", { name: "Banco de Dados" })).toBeVisible();
  expect(page.getByRole("button", { name: "Algoritmos" }).query()).toBeNull();

  // Expande Banco de Dados e salta para a linha no texto.
  await page.getByRole("button", { name: "Banco de Dados" }).click();
  await expect.element(page.getByText(/O código não reconheceu a ementa/)).toBeVisible();
  await page.getByRole("button", { name: "Ver na linha 14 do texto" }).click();
  expect(saltos.at(-1)).toBe("ifpr://revisao-ppc/lista-1/v-ext#linha-14");

  // Voltar manualmente para "Dados extraídos" e depois para "Texto do PPC" mantém o fragmento sincronizado.
  await page.getByRole("radio", { name: /Dados extraídos/ }).click();
  await page.getByRole("radio", { name: "Texto do PPC" }).click();
  expect(saltos.at(-1)).toBe("ifpr://revisao-ppc/lista-1/v-ext");
});

it("o painel de uma ação por pendência explica a ação, sem estimativa de tempo nem de custo", async () => {
  const revisao = new ControleRevisao({} as Api, {
    inicial: { ...estadoInicialRevisao(), fase: "resultado", listaId: listaMinima.id, lista: listaMinima },
  });
  montar(
    <LinhaPendencia
      id="pendencia-sugerir"
      viva={{ ...viva, pendencia: { ...viva.pendencia, origem: "ia" } }}
      aoAbrirLink={() => undefined}
      linkPpc="ifpr://revisao-ppc/lista-1/20261122"
    />,
    revisao,
  );
  await page.getByRole("button", { name: /^Conferir Cita a Resolução/ }).click();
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
    chave: "ementas-completas:def",
    pendencia: {
      ...viva.pendencia,
      ficha: "ementas-completas",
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
      linkPpc="ifpr://revisao-ppc/lista-1/20261122"
    />,
    revisao,
  );
  await page.getByRole("button", { name: /^Conferir Ementas do 2º semestre/ }).click();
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
    chave: "ementas-completas:ghi",
    pendencia: {
      ...viva.pendencia,
      ficha: "ementas-completas",
      titulo: "As ementas de vários componentes repetem o mesmo texto genérico",
      explicacao: null,
      faltas: [],
      evidencias: [],
      secaoAlvo: "5.7 EMENTÁRIO",
      origem: "ia",
    },
  };
  montar(
    <LinhaPendencia
      id="pendencia-na-secao"
      viva={naSecao}
      aoAbrirLink={(link) => links.push(link)}
      linkPpc="ifpr://revisao-ppc/lista-1/20261122"
    />,
    revisao,
  );
  await page
    .getByRole("button", { name: /^Conferir As ementas de vários componentes repetem o mesmo texto genérico/ })
    .click();
  await expect.element(page.getByText("Seção no PPC:")).toBeVisible();
  await expect.element(page.getByText("Trecho no PPC")).not.toBeInTheDocument();
  await expect.element(page.getByRole("button", { name: "Copiar trecho" })).not.toBeInTheDocument();
  expect(document.querySelector("[data-secao-no-ppc]")!.textContent).toContain("5.7 EMENTÁRIO");
  await page.getByRole("button", { name: "Ver no PPC", exact: true }).click();
  expect(links).toEqual(["ifpr://revisao-ppc/lista-1/20261122#p-ementas-completas:ghi"]);
});

const bloco = (
  id: string,
  ordemTema: number,
  tema: string,
  estado: BlocoRevisaoIa["estado"],
  extra: Partial<BlocoRevisaoIa> = {},
): BlocoRevisaoIa => ({
  id,
  tipo: "local",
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
  expect(page.getByRole("list", { name: "Andamento por tema" }).query()).toBeNull();
  await page.getByRole("button", { name: "Ver andamento" }).click();
  const painel = page.getByRole("list", { name: "Andamento por tema" });
  await expect.element(painel).toBeVisible();
  await expect.element(painel.getByText("1 ponto encontrado", { exact: false })).toBeVisible();
  await expect.element(painel.getByText("30 s", { exact: false })).toBeVisible();
  await expect.element(painel.getByText("A conferência parou neste tema", { exact: false })).toBeVisible();
  await expect.element(painel.getByText(pausada.motivo)).toBeVisible();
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

  conversas.apagada("c1");
  await page.getByRole("button", { name: "Conversas desta revisão (1)" }).click();
  await expect.element(popover.getByRole("button", { name: /^Norma revogada/ })).not.toBeInTheDocument();
  await expect.element(popover.getByRole("button", { name: "Conversa sobre a revisão" })).toBeVisible();
});
