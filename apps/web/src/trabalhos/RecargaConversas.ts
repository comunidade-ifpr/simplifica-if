/**
 * O pedido de recarregar as conversas gravadas e os trabalhos dos módulos que a moldura carrega
 * (`ConversasGravadas.tsx`), para quem os mudou por fora dela: um módulo que criou uma revisão, a apagou (e
 * com ela a origem das conversas, ou as próprias conversas, com a Lixeira) ou a refez com outro curso. Fica
 * no contexto do app; o módulo chama o núcleo, nunca o contrário.
 */
export class RecargaConversas {
  private readonly observadores = new Set<() => void>();

  /** As conversas mudaram no servidor: a moldura as carrega de novo. */
  readonly pedir = (): void => {
    for (const aviso of this.observadores) aviso();
  };

  readonly observar = (aviso: () => void): (() => void) => {
    this.observadores.add(aviso);
    return () => this.observadores.delete(aviso);
  };
}
