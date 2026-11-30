/**
 * A conversa pedida na URL da revisão (`conversa=<id>`, a convenção do núcleo para abrir uma conversa na
 * origem dela, `conversa/origem.ts`: o clique na lista de conversas, o link da origem na tela cheia). Quando
 * a lista da revisão abre, a conversa abre no painel, na aba Conversar, como em "Conversas desta revisão", e
 * o parâmetro sai da URL (não reabre ao voltar nem ao recarregar). A que não está na lista em memória (outra
 * janela a criou, ou a revisão já aberta não releu a lista) faz reler a lista uma vez. A que continua fora
 * dela (a conversa antiga de uma continuação, apagada, de outra revisão) e a da revisão que não abre (apagada,
 * ou a origem desatualizada) abrem na tela cheia, `/conversa?id=…`, no lugar do pedido.
 */
import { useNavigate, useRouter } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { useApp } from "../../contexto.tsx";
import { useRevisao } from "./contexto.ts";
import { conversasVivas, pedidoDaConversa } from "./conversa.ts";

/**
 * Atende o pedido da URL. Chamado depois do efeito que abre a lista pela URL: lê o estado vivo, que a abertura
 * já passou a "carregando", e não decide pela fase de antes dela.
 */
export function useConversaPedida(id: string | undefined, conversa: string | undefined, compacto: 1 | undefined): void {
  const [estado, revisao] = useRevisao();
  const app = useApp();
  const navegar = useNavigate({ from: "/revisao-ppc" });
  const roteador = useRouter();
  // O pedido já em atendimento (a lista relendo, ou a URL ainda com o parâmetro): não se atende duas vezes.
  const atendendo = useRef<string | undefined>(undefined);

  useEffect(() => {
    if (conversa === undefined || id === undefined) {
      atendendo.current = undefined;
      return;
    }
    const chave = `${id}\n${conversa}`;
    if (atendendo.current === chave) return;
    const atual = revisao.obter();
    if (atual.fase === "carregando") return;
    // "Qual é o curso?" trocou a lista: a URL passa à nova, com o pedido, e ele vale lá.
    if (atual.fase === "resultado" && atual.lista !== undefined && atual.lista.id !== id) return;
    atendendo.current = chave;

    const aindaPedida = () => {
      const { pathname, search } = roteador.state.location;
      const busca = search as Record<string, unknown>;
      return pathname === "/revisao-ppc" && busca.id === id && busca.conversa === conversa;
    };
    const tirar = () =>
      void navegar({ search: { id, ...(compacto === undefined ? {} : { compacto }) }, replace: true });
    const naTelaCheia = () => void navegar({ to: "/conversa", search: { id: conversa }, replace: true });
    const abrirNoPainel = (): boolean => {
      const lista = revisao.obter().lista;
      if (lista === undefined || lista.id !== id) return false;
      const ligada = conversasVivas(lista, app.conversas).find((c) => c.conversa === conversa);
      const pedido = ligada === undefined ? undefined : pedidoDaConversa(app, ligada);
      if (pedido === undefined) return false;
      app.painel.conversar(pedido);
      return true;
    };

    if (atual.fase !== "resultado" || atual.lista === undefined) return naTelaCheia();
    if (abrirNoPainel()) return tirar();
    void app.api
      .chamar((cliente) => cliente["revisaoPpc.lista"]({ lista: id }))
      .then(
        (relida) => {
          if (!aindaPedida()) return;
          if (revisao.obter().lista?.id === id) revisao.abrirLista(relida);
          if (abrirNoPainel()) tirar();
          else naTelaCheia();
        },
        () => {
          if (aindaPedida()) naTelaCheia();
        },
      );
    // `estado.fase` e `estado.lista` são só gatilhos (a lista terminou de abrir, ou falhou): o corpo lê o
    // estado vivo, pelo motivo acima.
    // oxlint-disable-next-line react/exhaustive-effect-dependencies
  }, [conversa, id, compacto, estado.fase, estado.lista, revisao, app, navegar, roteador]);
}
