/**
 * As tarefas no Chromium, com o app conectado ao `apps/server` de teste e os drivers de demonstração: o Modo
 * Servidor do cartão à conversa (o formulário da tarefa, as etapas, os detalhes técnicos, a avaliação, a pasta
 * com o Desfazer e apagar a conversa); a página da tarefa de link, de módulo e de conversa; e os cartões do
 * catálogo em janela estreita, com o cabeçalho do desktop. O fluxo de "Revisar um PPC" fica com o módulo
 * (`modulos/revisao-ppc/fluxo.browser.test.tsx`).
 */
import { expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import {
  aguardar,
  capturar,
  editarArquivoDeTarefa,
  iniciarServidorTeste,
  listaDeTrabalhos,
  montarApp,
  montarAppComOrigem,
  painelAoLado,
  semIngles,
} from "../../test/navegador.tsx";
import { ponteDoServidor, ponteTeste } from "../../test/ponte.ts";

const [servidor, comTarefas] = await Promise.all([
  iniciarServidorTeste(),
  // No lugar do catálogo do checkout, que não tem tarefa de link, as tarefas de teste.
  iniciarServidorTeste({ tarefasDeTeste: true }),
]);

const trilho = () => page.getByRole("navigation", { name: "Lugares do app" });
const caixaDoInicio = () => page.getByRole("textbox", { name: "O que você precisa hoje?" });

it("Modo Servidor: do cartão à conversa com etapas, avaliação, pasta da tarefa, Desfazer e apagar", async () => {
  const abrirArquivoTarefa = vi.fn(async (_caminho: string) => {});
  const mostrarArquivoTarefa = vi.fn(async (_caminho: string) => {});
  const escolherAnexo = vi.fn(async (_extensoes?: ReadonlyArray<string>) => servidor.parecer);
  const pastaParaLixeira = vi.fn(async (_caminho: string) => {});
  ponteDoServidor(servidor, { escolherAnexo, abrirArquivoTarefa, mostrarArquivoTarefa, pastaParaLixeira });
  await page.viewport(1280, 860);
  await using app = await montarApp(servidor);

  // Outra conversa, com a pasta dela, para trocar de conversa com o Desfazer aberto; criada por fora da
  // moldura, que então recarrega a lista.
  const { api, recargaConversas } = app.contexto;
  const outra = "Uma conversa sem tarefa";
  const daOutra = new RegExp(outra);
  const { pasta: pastaDaOutra } = await api.chamar((c) => c["pasta.criar"]({ titulo: outra }));
  const { sessao } = await api.chamar((c) =>
    c["conversa.iniciar"]({ provider: "claude", pastaTrabalho: pastaDaOutra }),
  );
  await api.chamar((c) => c["conversa.enviar"]({ sessao, texto: outra }));
  recargaConversas.pedir();

  // Início: a caixa de pedido, os pedidos de exemplo e as tarefas prontas; a data da base fica em Configurações.
  await expect.element(caixaDoInicio()).toBeVisible();
  await expect.element(page.getByText("Por exemplo:")).toBeVisible();
  await expect.element(page.getByRole("region", { name: "Ou comece por uma tarefa pronta" })).toBeVisible();
  expect(page.getByText(/^Base de /).query()).toBeNull();
  semIngles();
  await capturar("01-inicio");

  // Tarefas: os cartões (a tarefa de módulo e a de conversa).
  await trilho().getByRole("link", { name: "Tarefas", exact: true }).click();
  await expect.element(page.getByRole("link", { name: /^Revisar um PPC/ })).toBeVisible();
  const cartao = page.getByRole("link", { name: /^Conferir a fundamentação normativa/ });
  await expect.element(cartao).toBeVisible();
  // O botão provisório de antes não existe mais: só o cartão.
  expect(document.querySelectorAll("a[href$='/revisao-ppc']").length).toBe(1);

  // A tarefa: o formulário das entradas do manifesto, a frase do tempo e o pedido editável.
  await cartao.click();
  await expect.element(page.getByRole("heading", { name: "Conferir a fundamentação normativa" })).toBeVisible();
  await expect.element(page.getByText("Leva cerca de 10 minutos.")).toBeVisible();
  // Quem mantém a tarefa, do manifesto, sem o usuário do GitHub.
  await expect.element(page.getByText(/^(Escrita e mantida|Mantida) por$/)).toBeVisible();
  await expect.element(page.getByRole("button", { name: "Gustavo Rahal" })).toBeVisible();
  const comecar = page.getByRole("button", { name: "Começar" });
  await expect.element(comecar).toBeDisabled();
  await expect.element(page.getByText("Falta: Documento a conferir.")).toBeVisible();
  await page.getByRole("button", { name: "Escolher arquivo…" }).click();
  // A skill não limita o formato: o diálogo oferece todos os documentos que o app aceita.
  await expect.poll(() => escolherAnexo).toHaveBeenCalledWith(undefined);
  await expect.element(page.getByText(/^Aceita /)).not.toBeInTheDocument();
  const pedido = page.getByLabelText("O pedido que vai para a IA");
  await expect
    .element(pedido)
    .toHaveValue("Confira a fundamentação normativa do documento parecer.md, que está na pasta da tarefa.");
  await pedido.fill("Conferir a fundamentação normativa do parecer.md, com atenção ao estágio.");
  semIngles();
  await capturar("02-tarefa");
  await comecar.click();

  // A conversa: o pedido como a pessoa o escreveu (sem a indicação da skill, que só vai à IA).
  const mensagens = page.getByRole("log", { name: "Mensagens" });
  await expect
    .element(mensagens.getByText(/^Conferir a fundamentação normativa do parecer\.md, com atenção ao estágio\.$/))
    .toBeVisible();
  // O servidor avisa a IA do anexo, com o nome que ele ganhou na pasta, e a conversa o mostra abaixo.
  await expect.element(mensagens.getByRole("button", { name: "Abrir parecer.md" })).toBeVisible();
  await expect.element(mensagens.getByText("A IA foi avisada.")).toBeVisible();
  expect(mensagens.element().textContent).not.toMatch(/Siga a skill|verificar-fundamentacao-normativa/);
  await expect.element(mensagens.getByText("A IA pede permissão: Alterar arquivos")).toBeVisible();
  expect((mensagens.element() as HTMLElement).innerText).not.toMatch(/\bWrite\b/);
  await page.getByRole("button", { name: "Permitir" }).click();

  // O cabeçalho nomeia a conversa como a lista: o pedido que a pessoa editou fica no título, e a tarefa ao
  // lado. O cartão de etapas não repete a tarefa.
  await expect
    .poll(() => document.querySelector("[data-cabecalho-conversa]")?.textContent)
    .toMatch(
      /^Conferir a fundamentação normativa do parecer\.md, com atenção ao estágio\. · Conferir a fundamentação normativa · /,
    );

  // As etapas: todas feitas no fim; as chamadas, recolhidas.
  const etapas = page.getByRole("region", { name: "Etapas da tarefa" });
  await expect.element(etapas.getByText("Ler a fonte de cada alegação")).toBeVisible();
  expect(etapas.element().textContent).not.toMatch(/Andamento informado/);
  await expect.element(mensagens.getByRole("button", { name: "Res. CNE/CP nº 1/2021" })).toBeVisible();
  await expect.element(etapas.getByText("(feita)").nth(3)).toBeInTheDocument();
  expect(etapas.element().textContent).not.toMatch(/Conferir a fundamentação normativa/);
  // As chamadas da ferramenta `etapa` não contam nem aparecem: um bloco só de detalhes técnicos na resposta,
  // com a única consulta.
  const detalhes = mensagens.getByText(/^Detalhes técnicos · 1 consulta$/);
  await expect.element(detalhes).toBeVisible();
  expect(document.querySelectorAll("[data-detalhes-tecnicos]").length).toBe(1);
  await detalhes.click();
  await expect.element(mensagens.getByText("Buscar norma")).toBeVisible();
  expect((mensagens.element() as HTMLElement).innerText).not.toMatch(/Etapa da tarefa|Etapa registrada/);
  await detalhes.click();

  // Avaliação: 👍 gravado; "Isto está errado" abre o relato. Sem o repositório da curadoria na política
  // (como na fábrica, até ele abrir), só salvar ou copiar; fechar não muda a avaliação.
  const util = mensagens.getByRole("button", { name: "Resposta útil" });
  await util.click();
  await expect.element(util).toHaveAttribute("aria-pressed", "true");
  await mensagens.getByRole("button", { name: "Isto está errado" }).click();
  const relato = mensagens.getByRole("region", { name: "Relatar um erro nesta resposta" });
  await expect.element(relato.getByText(/envio direto para a equipe da base ainda não está disponível/)).toBeVisible();
  // Diz para onde mandar o relato: o e-mail da Ajuda.
  await expect.element(relato.getByText(/mande por e-mail para .+@ifpr\.edu\.br/)).toBeVisible();
  await expect.element(relato.getByRole("button", { name: "Abrir no GitHub" })).not.toBeInTheDocument();
  await expect.element(relato.getByRole("button", { name: "Salvar o relato" })).toBeVisible();
  await expect.element(relato.getByText("No GitHub, o relato fica público.")).not.toBeInTheDocument();
  semIngles();
  await relato.getByRole("button", { name: "Fechar" }).click();
  await expect.element(relato).not.toBeInTheDocument();
  await expect.element(util).toHaveAttribute("aria-pressed", "true");
  semIngles();
  await capturar("03-conversa-etapas");

  // A pasta da tarefa: o que entrou, o que a IA gravou, Abrir e Mostrar na pasta.
  // Ela abre na aba Pasta do painel do app.
  const abaPasta = page.getByRole("button", { name: "Pasta", exact: true });
  const pasta = page.getByRole("tabpanel", { name: "Pasta" });
  /** Fecha e reabre a aba Pasta, que relê a pasta (depois de um arquivo mudar fora da conversa). */
  const reabrirPasta = async () => {
    await abaPasta.click();
    await expect.element(pasta).not.toBeInTheDocument();
    await abaPasta.click();
  };
  await abaPasta.click();
  const trouxe = pasta.getByRole("region", { name: "Você trouxe" });
  await expect.element(trouxe.getByText("parecer.md")).toBeVisible();
  const mudados = pasta.getByRole("region", { name: "Criados ou mudados na conversa" });
  await expect.element(mudados.getByText("relatorio.md")).toBeVisible();
  await pasta.getByRole("button", { name: "Abrir relatorio.md" }).click();
  await expect
    .poll(() => abrirArquivoTarefa)
    .toHaveBeenCalledWith(expect.stringMatching(/Simplifica IF\/Conferir a fundamentação normativa\/relatorio\.md$/));
  // Um arquivo que não é documento só tem "Mostrar na pasta".
  await editarArquivoDeTarefa(
    `${servidor.pastaTrabalhos}/Conferir a fundamentação normativa/rodar.command`,
    "echo oi\n",
  );
  await reabrirPasta();
  await expect.element(pasta.getByRole("button", { name: "Mostrar rodar.command na pasta" })).toBeVisible();
  await expect.element(pasta.getByRole("button", { name: "Abrir rodar.command" })).not.toBeInTheDocument();
  await pasta.getByRole("button", { name: "Mostrar relatorio.md na pasta" }).click();
  await expect.poll(() => mostrarArquivoTarefa).toHaveBeenCalledTimes(1);
  await capturar("04-pasta");

  // A confirmação do Desfazer é da conversa em que abriu: trocar de conversa com ela aberta a tira, para
  // ninguém desfazer a pasta da outra conversa.
  const desfazer = pasta.getByRole("button", { name: "Desfazer o que a IA fez nesta pasta" });
  await desfazer.click();
  const confirmacao = pasta.getByRole("group", { name: "Desfazer o que a IA fez nesta pasta?" });
  await expect.element(confirmacao).toBeVisible();
  // Com o painel aberto, a lista "Seus trabalhos" recolheu: o botão ◧ do cabeçalho a abre por cima.
  const conversas = listaDeTrabalhos();
  const abrirTrabalhos = () => page.getByRole("banner").getByRole("button", { name: "Seus trabalhos" }).click();
  const daTarefa = /Conferir a fundamentação normativa do parecer/;
  await abrirTrabalhos();
  await conversas.getByRole("link", { name: daOutra }).click();
  await expect.element(mensagens.getByText(outra)).toBeVisible();
  await expect.element(pasta).toBeVisible();
  await expect.element(confirmacao).not.toBeInTheDocument();
  await expect.element(mudados.getByText("relatorio.md")).not.toBeInTheDocument();
  await abrirTrabalhos();
  await conversas.getByRole("link", { name: daTarefa }).click();
  await expect.element(mudados.getByText("relatorio.md")).toBeVisible();
  await expect.element(confirmacao).not.toBeInTheDocument();

  // Desfazer: pede confirmação e diz o que muda; cancelar não muda nada; confirmar tira o relatório.
  await desfazer.click();
  await expect.element(confirmacao.getByText("Saem: relatorio.md")).toBeVisible();
  await capturar("05-desfazer");
  await confirmacao.getByRole("button", { name: "Cancelar" }).click();
  await expect.element(mudados.getByText("relatorio.md")).toBeVisible();
  // A pessoa edita o relatório fora da conversa: a confirmação avisa e só o desfaz se ela marcar.
  await editarArquivoDeTarefa(abrirArquivoTarefa.mock.calls[0]![0], "# Relatório\n\nCom a minha revisão.\n");
  await reabrirPasta();
  await desfazer.click();
  await expect
    .element(confirmacao.getByText(/Este arquivo também foi mudado fora da conversa depois: relatorio\.md/))
    .toBeVisible();
  await expect.element(confirmacao.getByText("Saem: relatorio.md")).not.toBeInTheDocument();
  await confirmacao.getByRole("checkbox", { name: /Desfazer também esses arquivos/ }).click();
  await expect.element(confirmacao.getByText("Saem: relatorio.md")).toBeVisible();
  await pasta.getByRole("button", { name: "Desfazer", exact: true }).click();
  await expect.element(pasta.getByText("Pronto: a pasta voltou ao que era antes da mensagem.")).toBeVisible();
  // Sai o que a IA criou; o arquivo posto na pasta fora da conversa fica.
  await expect.element(mudados.getByText("relatorio.md")).not.toBeInTheDocument();
  await expect.element(mudados.getByText("rodar.command")).toBeVisible();
  await expect.element(trouxe.getByText("parecer.md")).toBeVisible();
  semIngles();

  // A avaliação ficou no servidor: reabrir a conversa pela lista (por cima, com o painel aberto) a mostra.
  await trilho().getByRole("link", { name: "Início", exact: true }).click();
  await expect.element(caixaDoInicio()).toBeVisible();
  await abrirTrabalhos();
  await conversas.getByRole("link", { name: daTarefa }).click();
  await expect.element(page.getByRole("button", { name: "Resposta útil" })).toHaveAttribute("aria-pressed", "true");

  // Apagar a conversa: o diálogo diz o que sai e o que fica; com a pasta marcada, ela vai à Lixeira pelo
  // desktop, e a conversa da tarefa volta ao Início, sem ela na lista.
  await page.getByRole("button", { name: "Mais ações da conversa", exact: true }).click();
  await page.getByRole("menuitem", { name: "Apagar a conversa…" }).click();
  const apagar = page.getByRole("alertdialog", {
    name: /^Apagar a conversa “Conferir a fundamentação normativa do parecer/,
  });
  await expect.element(apagar.getByText("As cópias que o app guardava para o Desfazer")).toBeVisible();
  await expect.element(apagar.getByText(/^A pasta da tarefa “/)).toBeVisible();
  await capturar("06-apagar-conversa");
  semIngles();
  await apagar.getByRole("checkbox", { name: /^Mandar também a pasta/ }).click();
  await apagar.getByRole("button", { name: "Apagar a conversa" }).click();
  await expect.element(caixaDoInicio()).toBeVisible();
  await expect.poll(() => pastaParaLixeira).toHaveBeenCalledTimes(1);
  expect(pastaParaLixeira.mock.calls[0]![0]).toMatch(/Conferir a fundamentação normativa/);
  // Em 1280 com o painel aberto, a lista fica recolhida; para conferir, ela abre por cima.
  await expect.element(painelAoLado()).toBeVisible();
  expect(document.querySelector("[data-lista-trabalhos]")).toBeNull();
  await abrirTrabalhos();
  await expect
    .poll(() => document.querySelector("[data-lista-trabalhos]")?.getAttribute("data-lista-trabalhos"))
    .toBe("por-cima");
  await expect.element(conversas.getByRole("link", { name: daOutra })).toBeVisible();
  await expect.element(conversas.getByRole("link", { name: daTarefa })).not.toBeInTheDocument();
});

it("Página da tarefa: link e módulo, o que a tarefa não faz e quem responde por ela; o formulário não passa de uma tarefa para outra", async () => {
  const abrirExterno = vi.fn(async (_url: string) => {});
  ponteDoServidor(comTarefas, { abrirExterno });
  await page.viewport(1100, 760);
  await using app = await montarApp(comTarefas, "/tarefa/calendario-de-teste");
  const irPara = (nome: string) => app.roteador.navigate({ to: "/tarefa/$nome", params: { nome } });
  const limites = () => document.querySelector("[data-limites]")?.textContent;
  const mantenedor = () => document.querySelector("[data-mantenedor]")?.textContent;

  // Link: aonde vai (com a porta), o aviso de login, os limites, a autoria e o mantenedor.
  await expect.element(page.getByRole("heading", { name: "Consultar o calendário de teste" })).toBeVisible();
  await expect
    .element(page.getByText("Abre no navegador: calendario.example.org:8443 (pede o seu login de lá)."))
    .toBeVisible();
  expect(limites()).toBe("O que esta tarefa não faz: Não altera o calendário.");
  expect(mantenedor()).toContain("Comissão de Teste");
  expect(mantenedor()).toContain("Pessoa de Teste");
  semIngles();
  // O botão abre pelo caminho de link externo do app, sem trocar a página.
  const abrir = page.getByRole("button", { name: "Abrir no navegador" });
  await abrir.click();
  await expect
    .poll(() => abrirExterno)
    .toHaveBeenCalledExactlyOnceWith("https://calendario.example.org:8443/letivo?ano=2026");
  expect(app.roteador.state.location.pathname).toBe("/tarefa/calendario-de-teste");
  // Se o link não abre, a página diz; na tentativa seguinte que abre, o aviso some.
  abrirExterno.mockRejectedValueOnce(new Error("sem navegador padrão"));
  await abrir.click();
  const aviso = page.getByText("Não foi possível abrir calendario.example.org:8443 no navegador. Tente de novo.");
  await expect.element(aviso).toBeVisible();
  await abrir.click();
  await expect.element(aviso).not.toBeInTheDocument();

  // Módulo: a duração, os limites e o botão que leva à tela do módulo.
  await irPara("revisar-de-teste");
  await expect.element(page.getByRole("heading", { name: "Revisar um PPC de teste" })).toBeVisible();
  await expect.element(page.getByText("Leva cerca de 20 minutos.")).toBeVisible();
  await expect.poll(limites).toBe("O que esta tarefa não faz: Não substitui a análise do colegiado.");
  expect(mantenedor()).toContain("Comissão de Teste");
  expect(mantenedor()).toContain("Pessoa de Teste");
  await expect.element(page.getByRole("button", { name: "Abrir no navegador" })).not.toBeInTheDocument();
  semIngles();

  // Conversa: sem `limites` nem `autoria` no manifesto, só o mantenedor.
  await irPara("ata-de-teste");
  await expect.element(page.getByRole("heading", { name: "Resumir uma ata de teste" })).toBeVisible();
  await expect.poll(mantenedor).toContain("Mantida por");
  expect(mantenedor()).toContain("Pessoa de Teste");
  expect(mantenedor()).not.toContain("Comissão de Teste");
  expect(limites()).toBeUndefined();
  const pedido = page.getByRole("textbox", { name: "O pedido que vai para a IA" });
  await page.getByRole("textbox", { name: "Ata", exact: true }).fill("a ata de março");
  await expect.element(pedido).toHaveValue("Resuma a ata a ata de março.");
  await pedido.fill("Um pedido editado à mão.");
  // A outra tarefa de conversa abre com o formulário dela, vazio: nada sobra da anterior.
  await irPara("oficio-de-teste");
  await expect.element(page.getByRole("heading", { name: "Redigir um ofício de teste" })).toBeVisible();
  await expect.element(pedido).toHaveValue("Redija um ofício sobre [assunto].");
  await expect.element(page.getByRole("textbox", { name: "Assunto", exact: true })).toHaveValue("");
  await expect.element(page.getByText("Falta: Assunto.")).toBeVisible();

  // De volta ao módulo, "Começar" abre a tela dele.
  await irPara("revisar-de-teste");
  await page.getByRole("link", { name: "Começar" }).click();
  await expect.poll(() => app.roteador.state.location.pathname).toBe("/revisao-ppc");

  // A tarefa que não está no catálogo; o link de volta leva ao Catálogo de tarefas.
  await irPara("nao-existe");
  await expect.element(page.getByText("Esta tarefa não existe mais no app.")).toBeVisible();
  await page.getByRole("main").getByRole("link", { name: "Catálogo de tarefas" }).click();
  await expect.poll(() => app.roteador.state.location.pathname).toBe("/tarefas");
  await expect.element(page.getByRole("heading", { level: 1, name: "Catálogo de tarefas" })).toBeVisible();
});

it("Cartão de tarefa: em janela estreita, o texto quebra, sem corte nem rolagem lateral", async () => {
  const cabecalho = page.getByRole("banner");
  /** Cada cartão inteiro dentro da janela, sem conteúdo transbordando, e a página sem rolagem lateral. */
  const conferir = async () => {
    await expect.element(page.getByRole("link", { name: /^Revisar um PPC/ }).first()).toBeVisible();
    await aguardar(() => {
      for (const elemento of document.querySelectorAll<HTMLElement>("[data-tarefa]")) {
        const caixa = elemento.getBoundingClientRect();
        expect(caixa.left).toBeGreaterThanOrEqual(0);
        expect(caixa.right).toBeLessThanOrEqual(document.documentElement.clientWidth);
        expect(elemento.scrollWidth).toBeLessThanOrEqual(elemento.clientWidth);
      }
    });
    for (const rolagem of document.querySelectorAll<HTMLElement>(".overflow-y-auto")) {
      expect(rolagem.scrollWidth).toBeLessThanOrEqual(rolagem.clientWidth);
    }
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(document.documentElement.clientWidth);
  };
  /** A ponte do desktop na plataforma pedida, ligada a `urlServidor`. */
  const desktop = (plataforma: string, urlServidor = servidor.urlServidor, token = servidor.token) => {
    window.simplifica = ponteTeste({
      conexao: async () => ({ urlServidor, token }),
      janela: { ...ponteTeste().janela, plataforma },
    });
  };

  await page.viewport(1100, 760);
  {
    await using _app = await montarApp(servidor, "/tarefas");
    await conferir();
    await capturar("cartao-revisar-ppc-largo");
    for (const largura of [800, 560, 360]) {
      await page.viewport(largura, 640);
      await conferir();
      await capturar(`cartao-revisar-ppc-${largura}`);
    }
  }
  // No desktop (o cabeçalho é a barra de título e não quebra linha), na largura mínima da janela: com os
  // semáforos à esquerda (macOS) e com os botões do sistema à direita (Windows e Linux). O cabeçalho mais
  // largo que a janela dava rolagem lateral à página inteira, que cortava os cartões.
  await page.viewport(800, 560);
  for (const plataforma of ["darwin", "win32"] as const) {
    desktop(plataforma);
    for (const rota of ["/", "/tarefas"] as const) {
      await using _app = await montarApp(servidor, rota);
      if (rota === "/tarefas") await conferir();
      else await expect.element(caixaDoInicio()).toBeVisible();
      expect(cabecalho.element().scrollWidth).toBeLessThanOrEqual(cabecalho.element().clientWidth);
      await capturar(`cartao-revisar-ppc-${plataforma}-800${rota === "/" ? "" : "-todas"}`);
    }
  }
  // Com a conexão caída, o cabeçalho ganha "Sem conexão…" e "Tentar agora": no Windows, com a folga dos
  // botões do sistema, ainda cabe na largura mínima.
  desktop("win32", "http://127.0.0.1:9", "x");
  await using _app = await montarAppComOrigem(
    { tipo: "navegador", credenciais: { urlServidor: "http://127.0.0.1:9", token: "x" } },
    "/",
    { atraso: () => 50 },
  );
  const tentar = page.getByRole("button", { name: "Tentar agora" });
  await expect.element(tentar).toBeVisible();
  // A frase vai para o leitor de tela (e para a dica); o botão fica inteiro, dentro do cabeçalho.
  const header = cabecalho.element();
  expect(header.querySelector('[role="status"][data-fase]')?.textContent).toMatch(/Sem conexão/);
  const botao = tentar.element().getBoundingClientRect();
  expect(tentar.element().scrollWidth).toBeLessThanOrEqual(tentar.element().clientWidth);
  expect(botao.right).toBeLessThanOrEqual(header.getBoundingClientRect().right);
  // Nenhum item do cabeçalho passa por cima do seguinte (o botão sobre a escolha de tema, por exemplo).
  const itens = [...header.children].map((item) => item.getBoundingClientRect());
  itens.slice(1).forEach((item, i) => expect(item.left).toBeGreaterThanOrEqual(itens[i]!.right));
  const painel = page.getByRole("button", { name: "Painel ao lado" }).element().getBoundingClientRect();
  expect(botao.right).toBeLessThanOrEqual(painel.left);
  expect(header.scrollWidth).toBeLessThanOrEqual(header.clientWidth);
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(document.documentElement.clientWidth);
  await capturar("cabecalho-win32-800-sem-conexao");
});
