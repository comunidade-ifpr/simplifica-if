import type { AtualizacaoAppDesktop, JanelaDesktop, PonteDesktop } from "@simplifica-if/contratos-app/ponte";
import type { ServidorTeste } from "../vite.config.ts";

const JANELA_PADRAO: JanelaDesktop = {
  plataforma: "darwin",
  continuidade: "completa",
  abrirJanela: async () => {},
  telaCheia: async () => false,
  aoMudarTelaCheia: () => () => {},
  temaDoApp: async () => {},
  aoAtalhoDoMenu: () => () => {},
  avisar: async () => {},
  selo: async () => {},
  aoAbrirRota: () => () => {},
  antesDeSair: () => () => {},
};

const ATUALIZACAO_PADRAO: AtualizacaoAppDesktop = {
  estado: async () => ({ fase: "desligada" }),
  aoMudar: () => () => {},
  procurar: async () => {},
  reiniciar: async () => {},
};

/** Os métodos do núcleo, sem efeito. */
const PADRAO: Partial<PonteDesktop> = {
  conexao: () => Promise.reject(new Error("sem servidor")),
  abrirExterno: async () => {},
  escolherAnexo: async () => null,
  anexarSoltos: async (arquivos) => arquivos.map(() => null),
  abrirArquivoTarefa: async () => {},
  mostrarArquivoTarefa: async () => {},
  pastaParaLixeira: async () => {},
  reiniciarServidor: async () => {},
  registrarErro: async () => {},
  janela: JANELA_PADRAO,
  atualizacaoApp: ATUALIZACAO_PADRAO,
};

/**
 * Uma `PonteDesktop` completa para testes, com os métodos pedidos sobrescritos. Os métodos que um módulo
 * junta à ponte (`apps/desktop/src/modulos/<nome>/preload.ts`) e o teste não passa respondem `null`, como
 * o diálogo cancelado: este apoio do núcleo não os conhece pelo nome.
 */
export function ponteTeste(parcial: Partial<PonteDesktop> = {}): PonteDesktop {
  const ponte: Partial<PonteDesktop> = { ...PADRAO, ...parcial };
  return new Proxy(ponte, {
    get: (alvo, chave) => (chave in alvo ? Reflect.get(alvo, chave) : async () => null),
  }) as PonteDesktop;
}

/**
 * A ponte do desktop ligada ao servidor de teste (`conexao`), já em `window.simplifica` (que a preparação
 * apaga depois de cada teste); `parcial` sobrescreve o resto, como os métodos de um módulo. Devolve a ponte.
 */
export function ponteDoServidor(servidor: ServidorTeste, parcial: Partial<PonteDesktop> = {}): PonteDesktop {
  const ponte = ponteTeste({
    conexao: async () => ({ urlServidor: servidor.urlServidor, token: servidor.token }),
    ...parcial,
  });
  window.simplifica = ponte;
  return ponte;
}
