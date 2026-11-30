/**
 * "+ Novo pedido" (`docs/plans/navegacao.md`, decisão 9) leva ao Início com o foco na caixa de pedido,
 * também quando a pessoa já está nele. O pedido vai no estado do histórico da navegação, e não na URL: não
 * aparece no endereço nem na continuidade (que grava só a rota). Cada pedido leva um token novo, para que o
 * segundo, já no Início, seja outra navegação e tome o foco de novo, também depois de a janela recarregar
 * (um contador recomeçaria e repetiria o do histórico). Já no Início, a navegação troca a entrada do
 * histórico, sem empilhar outra.
 */

/** O estado do histórico da navegação de "+ Novo pedido". */
export function estadoNovoPedido(): { readonly novoPedido: string } {
  const sorteio = crypto.getRandomValues(new Uint32Array(4));
  return { novoPedido: Array.from(sorteio, (n) => n.toString(36)).join("-") };
}

/** O token do pedido no estado do histórico, se a navegação veio de "+ Novo pedido". */
export function tokenDoNovoPedido(estado: unknown): string | undefined {
  const token = (estado as { readonly novoPedido?: unknown } | undefined)?.novoPedido;
  return typeof token === "string" ? token : undefined;
}
