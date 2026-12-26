/**
 * A IA da tarefa de exemplo das boas-vindas (M1.8), pelo que a tela já detectou. A do passo 1 começa numa IA
 * pré-selecionada, que a pessoa pode nem ter: pular o passo não é escolhê-la.
 */
import type { EstadoProvider, Provider } from "@simplifica-if/contratos-app";
import { iaParaAtualizar, iaPronta, PROVIDERS } from "../providers.ts";

export type IaDoExemplo =
  /** Uma IA que teria a preferência ainda não respondeu. */
  | { readonly fase: "conferindo" }
  | { readonly fase: "pronta"; readonly provider: Provider }
  /** Nenhuma serve; `paraAtualizar` é a que só falta atualizar no computador. */
  | { readonly fase: "falta"; readonly paraAtualizar: Provider | undefined };

/**
 * A selecionada e, sem ela pronta, a primeira pronta na ordem de `PROVIDERS`. Espera as que vêm antes: senão, a
 * IA do botão dependeria de qual responde primeiro.
 */
export function iaDoExemplo(entrada: {
  readonly selecionada: Provider;
  /** A pessoa clicou na IA ou em "Continuar" no passo 1: a escolha vale mesmo com a IA desligada no app. */
  readonly escolheu: boolean;
  /** A última detecção de cada IA. */
  readonly estados: ReadonlyMap<Provider, EstadoProvider>;
  /** As que a tela ainda está detectando. */
  readonly pendentes: ReadonlySet<Provider>;
  /** As que a pessoa deixou de usar no app. */
  readonly desligadas: ReadonlyArray<Provider>;
}): IaDoExemplo {
  const { selecionada, escolheu, estados, pendentes, desligadas } = entrada;
  const candidatas = [selecionada, ...PROVIDERS.filter((provider) => provider !== selecionada)].filter(
    (provider) => !desligadas.includes(provider) || (escolheu && provider === selecionada),
  );
  for (const provider of candidatas) {
    const estado = estados.get(provider);
    if (estado !== undefined && iaPronta(estado)) return { fase: "pronta", provider };
    if (pendentes.has(provider)) return { fase: "conferindo" };
  }
  const detectadas = candidatas.flatMap((provider) => estados.get(provider) ?? []);
  return { fase: "falta", paraAtualizar: iaParaAtualizar(detectadas)?.provider };
}
