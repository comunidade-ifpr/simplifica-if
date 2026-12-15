/**
 * A ficha do curso no Chromium, com o app inteiro conectado ao `apps/server` de verdade (banco de fixture
 * com a regência, `inserirRegencia`): "Normas que regem este curso" antes das citadas, das federais às do
 * IFPR, com o que o PPC cita de cada uma sem tom de cobrança, a condição em texto simples e o porquê
 * recolhido; e "Outras normas que o PPC cita", recolhida, com a contagem e sem repetir as de cima. Tudo pelo
 * teclado, sem inglês nem jargão (nem "regência", "antecessora" ou "alcance").
 *
 * Com `VITE_CAPTURAS` e `VITE_CAPTURAS_BANCO` (um `kb.sqlite` da base real, caminho absoluto), grava também
 * a ficha de três cursos da base: no tema claro, no escuro e na janela compacta (380 px).
 */
import { expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { capturar, iniciarServidorTeste, montarApp, semIngles } from "../../test/navegador.tsx";

const servidor = await iniciarServidorTeste({ regencia: true });

const ENFERMAGEM = "ifpr://curso/curitiba/tecnico-em-enfermagem";

/** As palavras internas da curadoria, que a tela não usa (fora do texto da base). */
const JARGAO_DA_REGENCIA = /reg[eê]ncia|antecessora|alcance/i;

it("ficha do curso: as normas que regem o curso, antes das outras citadas, recolhidas", async () => {
  await page.viewport(1280, 900);
  await using app = await montarApp(servidor, "/explorar");
  await app.roteador.navigate({ to: "/explorar/ver", search: { link: ENFERMAGEM } });
  const curso = page.getByRole("article", { name: "Curso" });
  await expect.element(curso.getByRole("heading", { level: 2, name: "Técnico em Enfermagem" })).toBeVisible();

  const regem = curso.getByRole("region", { name: "Normas que regem este curso" });
  await expect.element(regem).toBeVisible();
  await expect.element(regem.getByText(/Uma norma pode valer para o curso sem que o PPC a cite\.$/)).toBeVisible();
  // das federais às do IFPR
  const subtitulos = regem
    .getByRole("heading", { level: 4 })
    .elements()
    .map((h) => h.textContent);
  expect(subtitulos).toEqual(["Federais", "Do IFPR"]);
  const federais = regem.getByRole("listitem").filter({ hasText: "Resolução CNE/CP nº 2/2026" });
  // o PPC cita só a anterior, com o link para ela e a situação
  await expect
    .element(federais.getByText("O PPC cita só a anterior: Resolução CNE/CP nº 1/2021 (revogada)."))
    .toBeVisible();
  await expect.element(federais.getByRole("button", { name: "Resolução CNE/CP nº 1/2021" })).toBeVisible();
  const odp = regem.getByRole("listitem").filter({ hasText: "Resolução CONSUP/IFPR nº 190/2024" });
  await expect
    .element(odp.getByText("O PPC cita só a anterior: Resolução CONSUP/IFPR nº 54/2011 (revogada)."))
    .toBeVisible();
  // a condição em texto simples, e o "não cita" sem cobrança
  const extensao = regem.getByRole("listitem").filter({ hasText: "Instrução Normativa Reitoria/IFPR nº 1/2021" });
  await expect
    .element(extensao.getByText("Vale se o PPC incluir atividades de extensão no currículo obrigatório."))
    .toBeVisible();
  await expect.element(extensao.getByText("O PPC não cita.")).toBeVisible();

  // o porquê, recolhido: abre pelo teclado e mostra o trecho, o link para o dispositivo e a nota
  const porque = odp.getByText("Por que vale para este curso");
  await expect
    .element(odp.getByText("Alcança também os técnicos a distância, por decisão do mantenedor."))
    .not.toBeVisible();
  (porque.element() as HTMLElement).focus();
  await userEvent.keyboard("{Enter}");
  await expect
    .element(odp.getByText("Alcança também os técnicos a distância, por decisão do mantenedor."))
    .toBeVisible();
  await expect.element(odp.getByRole("button", { name: "Ver na norma" })).toBeVisible();
  await userEvent.keyboard("{Enter}");

  // antes das citadas; as outras citadas recolhidas, com a contagem, sem as de cima
  const outras = curso.getByRole("region", { name: "Outras normas que o PPC cita" });
  const posicao = (elemento: Element) => elemento.getBoundingClientRect().top;
  expect(posicao(regem.element())).toBeLessThan(posicao(outras.element()));
  const resumo = outras.getByText("Outras normas que o PPC cita (1)");
  await expect.element(resumo).toBeVisible();
  expect(outras.getByRole("button", { name: "Lei nº 11.788/2008" }).elements()).toEqual([]);
  (resumo.element() as HTMLElement).focus();
  await userEvent.keyboard("{Enter}");
  await expect.element(outras.getByRole("button", { name: "Lei nº 11.788/2008" })).toBeVisible();
  await expect.element(outras.getByText("· Em vigor · 2 citações")).toBeVisible();
  expect(outras.getByRole("button", { name: "Resolução CNE/CP nº 1/2021" }).elements()).toEqual([]);

  // sem as palavras internas da curadoria fora do texto da base, sem inglês nem jargão
  const telaSemConteudo = [...regem.element().querySelectorAll("*")]
    .filter((e) => e.children.length === 0 && e.closest("[data-conteudo]") === null)
    .map((e) => e.textContent ?? "")
    .join(" ");
  expect(telaSemConteudo).not.toMatch(JARGAO_DA_REGENCIA);
  semIngles();
});

const capturas = import.meta.env.VITE_CAPTURAS as string | undefined;
const bancoReal = import.meta.env.VITE_CAPTURAS_BANCO as string | undefined;

it.skipIf(!capturas || !bancoReal)("capturas da ficha do curso com a base real", async () => {
  const real = await iniciarServidorTeste({ banco: bancoReal! });
  /** Abre a ficha, espera a seção nova e grava a tela; com `abertos`, abre antes os recolhidos da seção. */
  const gravar = async (curso: string, nome: string, largura: number, escuro = false, abertos = false) => {
    await page.viewport(largura, largura < 600 ? 900 : 1100);
    await using app = await montarApp(real, "/explorar");
    document.documentElement.classList.toggle("dark", escuro);
    await app.roteador.navigate({ to: "/explorar/ver", search: { link: `ifpr://curso/${curso}` } });
    const ficha = page.getByRole("article", { name: "Curso" });
    const regem = ficha.getByRole("region", { name: "Normas que regem este curso" });
    await expect.element(regem).toBeVisible();
    if (abertos) for (const detalhe of regem.element().querySelectorAll("details")) detalhe.open = true;
    // o índice do Explorar chega depois e muda a altura do que vem antes: rola até a seção parar no alto
    let anterior = Number.NaN;
    await expect
      .poll(() => {
        regem.element().scrollIntoView({ block: "start" });
        const topo = regem.element().getBoundingClientRect().top;
        const parou = topo === anterior && topo < window.innerHeight * 0.6;
        anterior = topo;
        return parou;
      })
      .toBe(true);
    await Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined)));
    await capturar(nome);
    document.documentElement.classList.remove("dark");
  };
  await gravar("irati/tecnico-em-informatica", "ficha-irati-tecnico-em-informatica-claro", 1280);
  await gravar("irati/tecnico-em-informatica", "ficha-irati-tecnico-em-informatica-escuro", 1280, true);
  await gravar("irati/tecnico-em-informatica", "ficha-irati-tecnico-em-informatica-380", 380);
  await gravar("curitiba/tecnologia-em-gestao-publica", "ficha-curitiba-tecnologia-em-gestao-publica-claro", 1280);
  await gravar("arapongas/programacao-web", "ficha-arapongas-programacao-web-claro", 1280);
  await gravar("arapongas/programacao-web", "ficha-arapongas-programacao-web-porque-claro", 1280, false, true);
});
