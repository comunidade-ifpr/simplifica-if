/**
 * Uma instância do leitor: o painel do app, a página do Explorar. Com mais de um documento na janela
 * (a mesma norma na tela e no painel), cada leitor fala só com o seu:
 *
 * - os pedidos ao `Documento` (ir a um item do índice, `irPara`; montar todos os blocos para buscar,
 *   `montarTudo`; o link `#…` cujo alvo está num bloco ainda não montado, `irParaAncora`) vão só a quem
 *   ouve a instância, não pela janela;
 * - os `id` dos dispositivos e seções levam o prefixo da instância (`painel-art28`), e quem procura um
 *   deles procura dentro da raiz do leitor (`data-leitor`), com o prefixo.
 *
 * Sem provedor, vale a instância padrão, sem prefixo: um leitor só, como numa página.
 */
import { createContext, use } from "react";
import type { Destino } from "./sumario.ts";

/** O atributo da raiz de um leitor: as buscas por `id` ficam dentro dela. */
export const ATRIBUTO_RAIZ = "data-leitor";

export class InstanciaLeitor {
  private readonly ouvintesIrPara = new Set<(destino: Destino) => void>();
  private readonly ouvintesMontarTudo = new Set<() => void>();
  private readonly ouvintesIrParaAncora = new Set<(origem: Element, id: string) => void>();
  /** O que vai antes de cada `id` do texto. */
  readonly prefixo: string;

  constructor(prefixo: string) {
    this.prefixo = prefixo;
  }

  /** O `id` do elemento no texto desta instância. */
  readonly id = (id: string): string => `${this.prefixo}${id}`;

  /** Pede ao `Documento` o bloco do destino e a rolagem até ele (o índice da norma). */
  readonly irPara = (destino: Destino): void => {
    for (const fazer of this.ouvintesIrPara) fazer(destino);
  };

  /** Pede ao `Documento` todos os blocos (só de um tratador de evento: o `Documento` usa `flushSync`). */
  readonly montarTudo = (): void => {
    for (const fazer of this.ouvintesMontarTudo) fazer();
  };

  /**
   * Pede ao `Documento` em que `origem` está o bloco da âncora `id`, ainda não montado, e a rolagem suave
   * até ela (o link `#…` do texto). A âncora que não está no documento não faz nada.
   */
  readonly irParaAncora = (origem: Element, id: string): void => {
    for (const fazer of this.ouvintesIrParaAncora) fazer(origem, id);
  };

  readonly aoIrPara = (fazer: (destino: Destino) => void): (() => void) => {
    this.ouvintesIrPara.add(fazer);
    return () => this.ouvintesIrPara.delete(fazer);
  };

  readonly aoMontarTudo = (fazer: () => void): (() => void) => {
    this.ouvintesMontarTudo.add(fazer);
    return () => this.ouvintesMontarTudo.delete(fazer);
  };

  readonly aoIrParaAncora = (fazer: (origem: Element, id: string) => void): (() => void) => {
    this.ouvintesIrParaAncora.add(fazer);
    return () => this.ouvintesIrParaAncora.delete(fazer);
  };

  /**
   * O elemento de `id` no texto do leitor em que `origem` está (a raiz `data-leitor`, ou o documento
   * inteiro fora de uma): primeiro com o prefixo desta instância, depois como veio.
   */
  readonly elemento = (origem: Element | null, id: string): HTMLElement | null => {
    const raiz: ParentNode = origem?.closest(`[${ATRIBUTO_RAIZ}]`) ?? document;
    for (const candidato of [this.id(id), id]) {
      const achado = raiz.querySelector(`[id="${CSS.escape(candidato)}"]`);
      if (achado instanceof HTMLElement) return achado;
    }
    return null;
  };
}

const PADRAO = new InstanciaLeitor("");

export const ContextoInstancia = createContext<InstanciaLeitor>(PADRAO);

export const useInstanciaLeitor = (): InstanciaLeitor => use(ContextoInstancia);
