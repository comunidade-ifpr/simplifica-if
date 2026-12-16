/**
 * A rolagem suave até um elemento do texto (a âncora `#…`, a nota de rodapé, o "Ir ao trecho").
 *
 * O `scrollIntoView` suave vai até o lugar que o alvo ocupa quando ele é chamado. No leitor, o texto
 * muda de altura no caminho: os blocos fora da vista (`content-visibility: auto`) ocupam um tamanho
 * estimado e ganham o de verdade quando a rolagem passa por eles, um bloco ainda se monta, uma fonte
 * chega. A rolagem parava longe do alvo (milhares de pixels, num PPC). Aqui, a cada passo da rolagem o
 * lugar do alvo é conferido e, se mudou, a rolagem suave recomeça até o lugar novo; quando ela termina,
 * um acerto sem animação. A pessoa que mexe (roda, toque, clique, tecla) encerra o acompanhamento.
 */

const INTERACOES = ["wheel", "touchstart", "pointerdown", "keydown"] as const;

/** A rolagem que contém `elemento`: o ancestral mais próximo que rola, ou a da página. */
function rolagemDe(elemento: HTMLElement): HTMLElement {
  for (let pai = elemento.parentElement; pai !== null; pai = pai.parentElement) {
    const { overflowY } = getComputedStyle(pai);
    if ((overflowY === "auto" || overflowY === "scroll") && pai.scrollHeight > pai.clientHeight) return pai;
  }
  return document.scrollingElement instanceof HTMLElement ? document.scrollingElement : document.documentElement;
}

/** O acompanhamento em curso: uma rolagem nova encerra a de antes. */
let emCurso: AbortController | undefined;

export function rolarSuaveAte(alvo: HTMLElement): void {
  emCurso?.abort();
  const rolagem = rolagemDe(alvo);
  const daPagina = rolagem === document.scrollingElement;
  const topo = () => (daPagina ? 0 : rolagem.getBoundingClientRect().top + rolagem.clientTop);
  // O lugar do alvo no conteúdo da rolagem: muda quando o texto de cima muda de altura, não quando rola.
  const lugar = () => alvo.getBoundingClientRect().top - topo() + rolagem.scrollTop;
  const daRolagem = (evento: Event) => evento.target === (daPagina ? document : rolagem);

  alvo.scrollIntoView({ block: "start", behavior: "smooth" });
  // Depois do pedido: o navegador já desenhou o que precisava para calcular o lugar do alvo.
  let ultimoLugar = lugar();
  // O alvo já no alto, ou a rolagem já no limite para o lado dele: nada vai rolar, nem acabar de rolar.
  const falta = ultimoLugar - rolagem.scrollTop - (Number.parseFloat(getComputedStyle(alvo).scrollMarginTop) || 0);
  const limite = rolagem.scrollHeight - rolagem.clientHeight;
  if (falta > 1 ? rolagem.scrollTop >= limite - 1 : falta < -1 ? rolagem.scrollTop <= 0 : true) return;

  const fim = new AbortController();
  emCurso = fim;
  const opcoes = { capture: true, passive: true, signal: fim.signal };

  document.addEventListener(
    "scroll",
    (evento) => {
      if (!daRolagem(evento)) return;
      const agora = lugar();
      if (Math.abs(agora - ultimoLugar) < 1) return;
      ultimoLugar = agora;
      alvo.scrollIntoView({ block: "start", behavior: "smooth" });
    },
    opcoes,
  );
  document.addEventListener(
    "scrollend",
    (evento) => {
      if (!daRolagem(evento)) return;
      fim.abort();
      alvo.scrollIntoView({ block: "start" });
    },
    opcoes,
  );
  for (const tipo of INTERACOES) document.addEventListener(tipo, () => fim.abort(), opcoes);
}
