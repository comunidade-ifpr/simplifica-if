// @effect-diagnostics nodeBuiltinImport:off globalDate:off -- teste do processo principal, sem runtime Effect
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import type { EstadoAtualizacaoApp } from "@simplifica-if/contratos-app/ponte";
import { describe, expect, test, vi } from "vite-plus/test";
import {
  type Atualizador,
  canalGravado,
  criarAtualizacaoApp,
  ESPERA_INSTALAR_MS,
  ESPERA_PRIMEIRA_MS,
  feedDoApp,
  INTERVALO_MS,
} from "../src/atualizacaoApp.ts";

/** O controlador com um atualizador falso, que acha a `0.2.1`, e o relógio à mão. */
function montar(sobrescrito: Partial<Atualizador> = {}) {
  const passos: Array<string> = [];
  const estados: Array<EstadoAtualizacaoApp> = [];
  const agendados: Array<{ readonly acao: () => void; readonly ms: number }> = [];
  const controle = { feed: "https://exemplo.org/canal-beta/", falhar: (_erro: unknown) => {} };
  const atualizador: Atualizador = {
    procurar: async (feed) => {
      passos.push(`procurar ${feed}`);
      return "0.2.1";
    },
    baixar: async (aoAvancar) => {
      passos.push("baixar");
      for (const valor of [0.2, 40.1, 40.9, 100]) aoAvancar(valor);
    },
    baixada: () => true,
    preparar: async () => void passos.push("preparar"),
    instalar: (aoFalhar) => {
      passos.push("instalar");
      controle.falhar = aoFalhar;
    },
    ...sobrescrito,
  };
  const app = criarAtualizacaoApp({
    atualizador,
    feed: () => controle.feed,
    aoMudar: (estado) => estados.push(estado),
    encerrar: async () => void passos.push("encerrar"),
    retomar: async () => void passos.push("retomar"),
    registrar: () => {},
    agora: () => new Date("2026-12-26T12:00:00Z"),
    adiar: (acao, ms) => {
      const item = { acao, ms };
      agendados.push(item);
      return () => {
        const i = agendados.indexOf(item);
        if (i >= 0) agendados.splice(i, 1);
      };
    },
  });
  return { app, passos, estados, agendados, controle };
}

describe("a atualização do app", () => {
  test("procura sozinha depois de abrir, baixa e fica pronta, sem instalar nada", async () => {
    const { app, passos, estados, agendados } = montar();
    app.iniciar();
    expect(agendados.map((a) => a.ms)).toEqual([ESPERA_PRIMEIRA_MS]);
    agendados[0]!.acao();
    await app.procurar();
    expect(estados).toEqual([
      { fase: "procurando" },
      { fase: "baixando", versao: "0.2.1", percentual: 0 },
      { fase: "baixando", versao: "0.2.1", percentual: 40 },
      { fase: "baixando", versao: "0.2.1", percentual: 100 },
      { fase: "pronta", versao: "0.2.1", falha: null },
    ]);
    expect(passos).toEqual(["procurar https://exemplo.org/canal-beta/", "baixar"]);
    expect(agendados.map((a) => a.ms)).toEqual([INTERVALO_MS]);
    // Pronta, a procura seguinte não baixa de novo, e o ciclo continua.
    agendados.pop()!.acao();
    await app.procurar();
    expect(passos).toHaveLength(2);
    expect(agendados.map((a) => a.ms)).toEqual([INTERVALO_MS]);
  });

  test("sem versão nova, fica em dia; uma falha não rejeita, e a próxima procura fica agendada", async () => {
    const emDia = montar({ procurar: async () => undefined });
    await emDia.app.procurar();
    expect(emDia.app.estado()).toEqual({ fase: "em-dia", conferidaEm: "2026-12-26T12:00:00.000Z" });

    const semRede = montar({ procurar: () => Promise.reject(new Error("net::ERR_INTERNET_DISCONNECTED")) });
    await semRede.app.procurar();
    expect(semRede.app.estado()).toEqual({ fase: "erro", detalhe: "net::ERR_INTERNET_DISCONNECTED" });
    expect(semRede.agendados.map((a) => a.ms)).toEqual([INTERVALO_MS]);
  });

  test("o canal trocado durante o download descarta a versão e procura no canal novo", async () => {
    const m = montar({
      procurar: async (feed) => (feed.includes("beta") ? "0.3.0" : undefined),
      baixar: async () => {
        m.controle.feed = "https://exemplo.org/canal-estavel/";
      },
    });
    await m.app.procurar();
    expect(m.app.estado().fase).toBe("em-dia");
  });

  test("o canal trocado com uma versão pronta procura de novo", async () => {
    const m = montar();
    await m.app.procurar();
    m.controle.feed = "https://exemplo.org/canal-estavel/";
    await m.app.procurar();
    expect(m.passos).toContain("procurar https://exemplo.org/canal-estavel/");
    // Trocado antes do clique, por outra janela: não instala a do canal antigo.
    m.controle.feed = "https://exemplo.org/canal-beta/";
    await m.app.reiniciar();
    expect(m.passos).not.toContain("instalar");
  });

  test("reiniciar prepara com o servidor de pé, encerra e só então instala; o segundo clique não repete", async () => {
    const { app, passos } = montar();
    await app.procurar();
    await Promise.all([app.reiniciar(), app.reiniciar()]);
    expect(passos.slice(2)).toEqual(["preparar", "encerrar", "instalar"]);
    expect(app.estado()).toEqual({ fase: "reiniciando", versao: "0.2.1" });
  });

  test("uma atualização que não passa na conferência não derruba o servidor", async () => {
    const { app, passos } = montar({ preparar: () => Promise.reject(new Error("assinatura diferente")) });
    await app.procurar();
    await app.reiniciar();
    expect(passos).not.toContain("encerrar");
    expect(app.estado()).toEqual({ fase: "pronta", versao: "0.2.1", falha: "assinatura diferente" });
  });

  test("a instalação que não começa religa o servidor uma vez só, e dá para tentar de novo", async () => {
    const { app, passos, agendados, controle } = montar();
    await app.procurar();
    await app.reiniciar();
    const prazo = agendados.find((a) => a.ms === ESPERA_INSTALAR_MS)!;
    controle.falhar(new Error("sem permissão"));
    prazo.acao();
    // Até o servidor voltar, um novo clique não encontra o que instalar.
    expect(app.estado().fase).toBe("reiniciando");
    await vi.waitFor(() => expect(app.estado().fase).toBe("pronta"));
    expect(passos.filter((p) => p === "retomar")).toHaveLength(1);
    expect(app.estado()).toEqual({ fase: "pronta", versao: "0.2.1", falha: "sem permissão" });
    await app.reiniciar();
    expect(app.estado().fase).toBe("reiniciando");
  });

  test("a versão que não instalou não impede a procura de achar a que a corrige", async () => {
    const versoes = ["0.2.1", "0.2.2"];
    const { app } = montar({
      procurar: async () => versoes.shift(),
      preparar: () => Promise.reject(new Error("assinatura diferente")),
    });
    await app.procurar();
    await app.reiniciar();
    await app.procurar();
    expect(app.estado()).toEqual({ fase: "pronta", versao: "0.2.2", falha: null });
  });

  test("sem rede, a que não instalou continua oferecida, e a procura segue agendada", async () => {
    let rede = true;
    const { app, agendados, controle } = montar({
      procurar: () => (rede ? Promise.resolve("0.2.1") : Promise.reject(new Error("net::ERR_INTERNET_DISCONNECTED"))),
      preparar: async () => {
        // O horário vence durante o "Reiniciando…".
        agendados.find((a) => a.ms === INTERVALO_MS)!.acao();
        agendados.length = 0;
        throw new Error("assinatura diferente");
      },
    });
    await app.procurar();
    await app.reiniciar();
    expect(agendados.map((a) => a.ms)).toEqual([INTERVALO_MS]);
    rede = false;
    await app.procurar();
    expect(app.estado()).toEqual({ fase: "pronta", versao: "0.2.1", falha: "assinatura diferente" });
    // Trocado o canal no meio da procura, a do canal antigo não volta.
    const procura = app.procurar();
    controle.feed = "https://exemplo.org/canal-estavel/";
    await procura;
    expect(app.estado().fase).toBe("erro");
  });

  test("o arquivo que sumiu do disco é baixado de novo à vista, sem fechar o app", async () => {
    let noDisco = false;
    const { app, passos, estados } = montar({ baixada: () => noDisco });
    await app.procurar();
    estados.length = 0;
    await app.reiniciar();
    expect(estados.map((e) => e.fase)).not.toContain("reiniciando");
    expect(estados.map((e) => e.fase)).toContain("baixando");
    expect(app.estado()).toEqual({ fase: "pronta", versao: "0.2.1", falha: null });
    expect(passos).not.toContain("encerrar");
    noDisco = true;
    await app.reiniciar();
    expect(passos).toContain("instalar");
  });

  test("sem atualizador (desenvolvimento, sem feed), fica desligada e não agenda nada", async () => {
    const agendados: Array<number> = [];
    const app = criarAtualizacaoApp({
      atualizador: undefined,
      feed: () => "",
      aoMudar: () => {},
      encerrar: async () => {},
      retomar: async () => {},
      registrar: () => {},
      agora: () => new Date("2026-12-26T12:00:00Z"),
      adiar: (_acao, ms) => {
        agendados.push(ms);
        return () => {};
      },
    });
    app.iniciar();
    app.aoAcordar();
    await app.procurar();
    expect(app.estado()).toEqual({ fase: "desligada" });
    expect(agendados).toEqual([]);
  });
});

test("o feed do app: https, ou http só nesta máquina", () => {
  expect(feedDoApp("https://exemplo.org/canal-{canal}/", "estavel")).toBe("https://exemplo.org/canal-estavel/");
  expect(feedDoApp("http://127.0.0.1:8080/canal-{canal}", "beta")).toBe("http://127.0.0.1:8080/canal-beta/");
  for (const recusado of [null, undefined, "", "/tmp/feed", "http://exemplo.org/", "file:///tmp/feed/"])
    expect(feedDoApp(recusado, "beta"), String(recusado)).toBeUndefined();
});

test("o canal vem do que o servidor gravou; ausente, ilegível ou desconhecido, o padrão", () => {
  const pasta = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "simplifica-canal-"));
  try {
    const gravar = (texto: string) => NodeFS.writeFileSync(NodePath.join(pasta, "atualizacao.json"), texto);
    expect(canalGravado(undefined, "beta")).toBe("beta");
    expect(canalGravado(pasta, "beta")).toBe("beta");
    gravar('{"canal":"estavel"}');
    expect(canalGravado(pasta, "beta")).toBe("estavel");
    for (const ruim of ["{", "null", '{"canal":"../x"}']) {
      gravar(ruim);
      expect(canalGravado(pasta, "beta"), ruim).toBe("beta");
    }
  } finally {
    NodeFS.rmSync(pasta, { recursive: true, force: true });
  }
});
