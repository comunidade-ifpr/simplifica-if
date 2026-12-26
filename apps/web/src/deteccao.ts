/**
 * A detecção de uma IA (`providers.detectar`), compartilhada pelas telas: cada chamada abre o processo
 * do provider, então as que coincidem viram uma só, e o último resultado fica guardado para quem só
 * precisa dos modelos. Quem mostra as IAs ouve cada resultado (`aoDetectar`), venha de onde vier: o login
 * que termina em Configurações › Sua IA, com a janela já fechada, vale na tela de trás.
 */
import type { EstadoProvider, Provider } from "@simplifica-if/contratos-app";
import type { Api } from "./conexao/api.ts";
import { PROVIDERS } from "./providers.ts";

interface Guardada {
  readonly promessa: Promise<EstadoProvider>;
  terminou: boolean;
}

/** Recebe o resultado de cada detecção; sem estado, a que falhou. */
export type OuvinteDeteccao = (provider: Provider, estado: EstadoProvider | undefined) => void;

const guardadas = new WeakMap<Api, Map<Provider, Guardada>>();
const ouvintes = new WeakMap<Api, Set<OuvinteDeteccao>>();

/** Ouve o resultado de toda detecção que terminar; a função devolvida para de ouvir. */
export function aoDetectar(api: Api, ouvinte: OuvinteDeteccao): () => void {
  const daApi = ouvintes.get(api) ?? new Set<OuvinteDeteccao>();
  ouvintes.set(api, daApi);
  daApi.add(ouvinte);
  return () => void daApi.delete(ouvinte);
}

/**
 * O estado da IA. Uma detecção em andamento é sempre reaproveitada; a que já terminou, só com
 * `guardada` (o botão do modelo): sem isso, detecta de novo, e o resultado novo substitui o guardado.
 * A que falha não fica guardada.
 */
export function detectarIa(
  api: Api,
  provider: Provider,
  opcoes: { readonly guardada?: boolean } = {},
): Promise<EstadoProvider> {
  const daApi = guardadas.get(api) ?? new Map<Provider, Guardada>();
  guardadas.set(api, daApi);
  const anterior = daApi.get(provider);
  if (anterior !== undefined && (!anterior.terminou || opcoes.guardada === true)) return anterior.promessa;
  const nova: Guardada = {
    promessa: api.chamar((cliente) => cliente["providers.detectar"]({ provider })),
    terminou: false,
  };
  daApi.set(provider, nova);
  const avisar: OuvinteDeteccao = (...resultado) => ouvintes.get(api)?.forEach((ouvinte) => ouvinte(...resultado));
  nova.promessa.then(
    (estado) => {
      nova.terminou = true;
      avisar(provider, estado);
    },
    () => {
      if (daApi.get(provider) === nova) daApi.delete(provider);
      avisar(provider, undefined);
    },
  );
  return nova.promessa;
}

/** Uma detecção nova de cada IA, na ordem de `PROVIDERS`. A que falha fica de fora: conta como não pronta. */
export async function detectarIas(api: Api): Promise<ReadonlyArray<EstadoProvider>> {
  const achadas = await Promise.allSettled(PROVIDERS.map((provider) => detectarIa(api, provider)));
  return achadas.flatMap((achada) => (achada.status === "fulfilled" ? [achada.value] : []));
}
