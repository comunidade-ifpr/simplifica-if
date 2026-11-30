/**
 * A regra de largura da moldura (`docs/plans/navegacao.md`, decisão 8): a área de trabalho (a tela da
 * rota) não fica abaixo de `MINIMO_TELA` px. A área medida é a da linha à direita do trilho, onde ficam a
 * lista "Seus trabalhos", a tela e o painel do app. Quando falta espaço, nesta ordem:
 *
 * 1. a lista recolhe;
 * 2. o painel na largura padrão (a pessoa não escolheu outra) encolhe, até `PAINEL_ENCOLHIDO`, para
 *    continuar coluna;
 * 3. o painel vem por cima da tela (salvo preso ao lado), e a lista fica recolhida enquanto ele está aberto,
 *    para não sobrar uma faixa estreita da tela entre os dois.
 *
 * A largura escolhida à mão não encolhe. As larguras são as guardadas (ou as padrão), e não as medidas: o
 * arrasto de uma alça não muda a decisão no meio do gesto. Funções puras.
 */

/** A largura mínima da tela da rota com o que fica ao lado dela (a lista e o painel em coluna). */
export const MINIMO_TELA = 760;

/** A largura padrão da lista "Seus trabalhos", antes de a pessoa ajustar. */
export const LARGURA_LISTA = 256;

/** O menor tamanho a que o painel na largura padrão encolhe para continuar coluna (26rem). */
export const PAINEL_ENCOLHIDO = 416;

/** A largura padrão do painel numa janela de `janela` px: a classe `w-[min(40rem,38vw)]`, entre 20rem e 75%. */
export function larguraPadraoDoPainel(janela: number): number {
  return Math.round(Math.min(Math.max(Math.min(640, janela * 0.38), 320), Math.max(320, janela * 0.75)));
}

export interface Medidas {
  /** A linha à direita do trilho, inteira. */
  readonly area: number;
  /** A lista (a guardada ou a padrão). */
  readonly lista: number;
  /** O painel do app aberto (a largura guardada ou a padrão); 0 fechado. */
  readonly painel: number;
  /** A largura do painel é a que a pessoa escolheu: não encolhe. */
  readonly painelEscolhido: boolean;
}

export interface Colunas {
  /** A lista cabe ao lado da tela (com o painel, se ele fica em coluna). */
  readonly listaCabe: boolean;
  /** A lista fica ao lado: cabe e a pessoa não a recolheu. */
  readonly listaAoLado: boolean;
  /** Nem encolhido o painel cabe em coluna: ele vem por cima, salvo preso. */
  readonly painelEstreito: boolean;
  /** A largura do painel encolhido em coluna; sem ela, a dele. */
  readonly larguraPainel: number | undefined;
}

export function decidirColunas(
  medidas: Medidas,
  escolha: { readonly preso: boolean; readonly listaRecolhida: boolean },
): Colunas {
  const { area, lista, painel } = medidas;
  const aberto = painel > 0;
  let painelEstreito = false;
  let larguraPainel: number | undefined;
  let painelEmColuna = aberto;
  if (aberto && area - painel < MINIMO_TELA) {
    if (!medidas.painelEscolhido && area - PAINEL_ENCOLHIDO >= MINIMO_TELA) larguraPainel = area - MINIMO_TELA;
    else {
      painelEstreito = true;
      painelEmColuna = escolha.preso;
    }
  }
  const ocupado = painelEmColuna ? (larguraPainel ?? painel) : 0;
  const listaCabe = (!aberto || painelEmColuna) && area - lista - ocupado >= MINIMO_TELA;
  return { listaCabe, listaAoLado: listaCabe && !escolha.listaRecolhida, painelEstreito, larguraPainel };
}
