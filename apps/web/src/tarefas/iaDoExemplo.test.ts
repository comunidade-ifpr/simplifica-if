import type { EstadoProvider, Provider } from "@simplifica-if/contratos-app";
import { describe, expect, it } from "vite-plus/test";
import { iaDoExemplo } from "./iaDoExemplo.ts";

const ia = (provider: Provider, estado: "pronta" | "antiga" | "ausente"): EstadoProvider => ({
  provider,
  instalado: estado === "pronta",
  autenticado: estado === "pronta",
  ...(estado === "antiga" ? { versao: "2.1.30", versaoMinima: "2.1.326" } : {}),
  podeInstalar: false,
  podeEntrar: false,
});

const mapa = (...estados: ReadonlyArray<EstadoProvider>) => new Map(estados.map((estado) => [estado.provider, estado]));
const nenhuma: ReadonlySet<Provider> = new Set();
const base = { selecionada: "claude", escolheu: false, pendentes: nenhuma, desligadas: [] } as const;

describe("iaDoExemplo", () => {
  it("vai com a selecionada assim que ela está pronta, sem esperar as outras", () => {
    const pendentes = new Set<Provider>(["codex", "antigravity"]);
    expect(iaDoExemplo({ ...base, pendentes, estados: mapa(ia("claude", "pronta")) })).toEqual({
      fase: "pronta",
      provider: "claude",
    });
  });

  it("não troca de IA conforme a ordem das respostas: espera as que têm preferência, e só elas", () => {
    const codex = ia("codex", "pronta");
    expect(iaDoExemplo({ ...base, pendentes: new Set(["claude", "antigravity"]), estados: mapa(codex) })).toEqual({
      fase: "conferindo",
    });
    // O Gemini, que viria depois do ChatGPT, não segura o botão.
    expect(
      iaDoExemplo({ ...base, pendentes: new Set(["antigravity"]), estados: mapa(ia("claude", "ausente"), codex) }),
    ).toEqual({ fase: "pronta", provider: "codex" });
  });

  it("a IA cuja detecção falhou conta como não pronta", () => {
    expect(iaDoExemplo({ ...base, estados: mapa(ia("antigravity", "pronta")) })).toEqual({
      fase: "pronta",
      provider: "antigravity",
    });
    expect(iaDoExemplo({ ...base, estados: mapa() })).toEqual({ fase: "falta", paraAtualizar: undefined });
  });

  it("a desligada no app só vale se a pessoa a escolheu no passo 1", () => {
    const estados = mapa(ia("claude", "pronta"), ia("codex", "pronta"));
    const desligadas = ["claude"] as const;
    expect(iaDoExemplo({ ...base, estados, desligadas })).toEqual({ fase: "pronta", provider: "codex" });
    expect(iaDoExemplo({ ...base, estados, desligadas, escolheu: true })).toEqual({
      fase: "pronta",
      provider: "claude",
    });
  });

  it("sem nenhuma pronta, diz a que só falta atualizar, menos a desligada", () => {
    const estados = mapa(ia("claude", "antiga"), ia("codex", "ausente"));
    expect(iaDoExemplo({ ...base, estados })).toEqual({ fase: "falta", paraAtualizar: "claude" });
    expect(iaDoExemplo({ ...base, estados, desligadas: ["claude"] })).toEqual({
      fase: "falta",
      paraAtualizar: undefined,
    });
  });
});
