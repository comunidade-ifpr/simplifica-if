/**
 * As camadas por cima da tela (`docs/plans/multitarefa.md` e `navegacao.md`): um diálogo aberto (a paleta
 * ⌘K, a confirmação de apagar, um popover) toma o teclado e o clique, e um menu aberto fica num portal, fora
 * da árvore de quem o abriu. Um critério só para a moldura, o painel e a lista "Seus trabalhos" por cima:
 * com um diálogo aberto, os atalhos da moldura não agem e o clique fora não fecha nada; o clique dentro de um
 * menu não é clique fora.
 *
 * O `AlertDialog` do Base UI não põe `aria-modal`, e o fundo e o `Viewport` dele não descendem do
 * `[role=alertdialog]`: por isso se procura o diálogo no documento, e não a partir do alvo do clique.
 */

const DIALOGO = '[role="dialog"], [role="alertdialog"], [aria-modal="true"]';

/** Há um diálogo aberto por cima da tela. */
export const haDialogoAberto = (): boolean => document.querySelector(DIALOGO) !== null;

/** O alvo está numa camada de portal: um menu ou um diálogo. */
export const emCamada = (alvo: Element): boolean => alvo.closest(`[role="menu"], ${DIALOGO}`) !== null;

/** Há um menu aberto (o Esc é dele). */
export const haMenuAberto = (): boolean => document.querySelector('[role="menu"]') !== null;
