/**
 * A lista "Seus trabalhos" na moldura e a regra de largura (`docs/plans/navegacao.md`, decisão 8,
 * `largura.ts`), coordenada com o painel do app: a moldura mede a linha à direita do trilho e decide se a
 * lista fica ao lado, se o painel encolhe para continuar coluna e se ele vem por cima (`PainelDoApp` recebe a
 * decisão). A decisão usa as larguras guardadas da lista e do painel (`ColunaLateral`), e não as medidas:
 * durante o arrasto de uma alça, ou o ajuste pelas setas com o foco nela, a forma da lista fica congelada
 * até soltar; ao soltar, a lista que ficou larga demais para o lado passa para por cima, com o foco na alça.
 *
 * Quando falta espaço, a lista recolhe sozinha, e volta quando há espaço de novo, salvo se a pessoa a
 * recolheu à mão (`ControlePainel.recolherLista`, que a continuidade guarda com o "Prender ao lado").
 * Enquanto a continuidade decide para onde voltar (`restaurando`), a lista não aparece ao lado: não pisca
 * num estado provisório.
 *
 * O botão ◧ do cabeçalho ("Seus trabalhos") e ⌘B (Ctrl+B no Windows e no Linux; também no menu Ver do desktop)
 * alternam: a lista ao lado recolhe à mão; a recolhida à mão que cabe volta ao lado; a que não cabe abre por
 * cima da tela, com sombra. Por cima, ela fecha ao escolher um item, com Esc (também com o foco fora dela),
 * com um clique fora e quando o foco sai dela para fora do trilho, com o foco de volta ao ponto de origem
 * (se ele não foi a outro lugar). Com um diálogo aberto (a confirmação de apagar, a paleta), nada disso a
 * fecha (`lib/camadas.ts`). Sem `aria-modal`: a tela continua usável, e o ⌘F dela também (`BuscaPainel.tsx`
 * cede o atalho a um modal).
 */
import { type RefObject, useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  ajustando,
  CHAVE_LARGURA_LEITURA,
  CHAVE_LARGURA_TRABALHOS,
  ColunaLateral,
  lerLargura,
  limitarLargura,
  observarLarguras,
} from "../components/ColunaLateral.tsx";
import { useContinuidade, usePainel } from "../contexto.tsx";
import { emCamada, haDialogoAberto, haMenuAberto } from "../lib/camadas.ts";
import { decidirColunas, LARGURA_LISTA, larguraPadraoDoPainel } from "./largura.ts";
import { SeusTrabalhos } from "./SeusTrabalhos.tsx";

const LIMITES_LISTA = { minima: 208, maxima: 400 } as const;

export interface ColunasDaMoldura {
  /** A lista fica ao lado da tela. */
  readonly aoLado: boolean;
  /** A lista está aberta por cima da tela. */
  readonly porCima: boolean;
  /** A lista foi para cima ao soltar a alça: o foco vai à alça dela. */
  readonly porCimaPeloAjuste: boolean;
  /** Nem encolhido o painel cabe em coluna: vem por cima, salvo preso. */
  readonly painelEstreito: boolean;
  /** A largura do painel encolhido em coluna; sem ela, a dele. */
  readonly larguraPainel: number | undefined;
  /** O botão ◧ do cabeçalho e ⌘B. */
  readonly alternar: () => void;
  readonly fecharPorCima: () => void;
}

/**
 * Mede a `linha` (a lista, a tela e o painel) antes de pintar e a cada mudança de tamanho, e decide as
 * colunas. No modo compacto, não há lista.
 */
export function useColunasDaMoldura(linha: RefObject<HTMLDivElement | null>, compacta: boolean): ColunasDaMoldura {
  const [painel, controlePainel] = usePainel();
  const { restaurando } = useContinuidade();
  const [medida, setMedida] = useState({ area: 0, janela: 0 });
  const [abertaPorCima, setAbertaPorCima] = useState(false);
  const [peloAjuste, setPeloAjuste] = useState(false);
  const guardadaLista = useSyncExternalStore(observarLarguras, () => lerLargura(CHAVE_LARGURA_TRABALHOS));
  const guardadaPainel = useSyncExternalStore(observarLarguras, () => lerLargura(CHAVE_LARGURA_LEITURA));
  const congelada = useSyncExternalStore(observarLarguras, () => ajustando(CHAVE_LARGURA_TRABALHOS));

  const { area, janela } = medida;
  const larguraPainel =
    guardadaPainel === undefined ? larguraPadraoDoPainel(janela) : limitarLargura(guardadaPainel, janela);
  const colunas = decidirColunas(
    {
      area,
      lista: limitarLargura(guardadaLista ?? LARGURA_LISTA, janela, LIMITES_LISTA),
      painel: painel.aberto ? larguraPainel : 0,
      painelEscolhido: guardadaPainel !== undefined,
    },
    { preso: painel.preso, listaRecolhida: painel.listaRecolhida },
  );
  const decidida = !compacta && colunas.listaAoLado;

  // A forma da lista de antes do ajuste vale até ele terminar; ao terminar, a lista que estava ao lado e não
  // cabe mais passa para por cima, em vez de sumir.
  const [antes, setAntes] = useState(decidida);
  const [congeladaAntes, setCongeladaAntes] = useState(congelada);
  if (congeladaAntes !== congelada) {
    setCongeladaAntes(congelada);
    if (!congelada && antes && !decidida && !compacta) {
      setAbertaPorCima(true);
      setPeloAjuste(true);
    }
  }
  if (!congelada && antes !== decidida) setAntes(decidida);
  const aoLado = (congelada ? antes : decidida) && !restaurando;
  const porCima = !compacta && !aoLado && abertaPorCima;
  // A lista que passou a caber ao lado (o painel fechou, a janela cresceu) deixa de estar por cima, para não
  // voltar por cima sozinha quando recolher de novo.
  if (abertaPorCima && (aoLado || compacta)) setAbertaPorCima(false);

  useLayoutEffect(() => {
    const elemento = linha.current;
    if (elemento === null) return;
    const medir = () => {
      const nova = { area: elemento.clientWidth, janela: window.innerWidth };
      setMedida((anterior) => (anterior.area === nova.area && anterior.janela === nova.janela ? anterior : nova));
    };
    medir();
    const observador = new ResizeObserver(medir);
    observador.observe(elemento);
    return () => observador.disconnect();
  }, [linha]);

  const recolhida = painel.listaRecolhida;
  const cabe = colunas.listaCabe;
  const alternar = useCallback(() => {
    if (compacta) return;
    setPeloAjuste(false);
    if (porCima) setAbertaPorCima(false);
    else if (aoLado) controlePainel.recolherLista(true);
    else if (recolhida && cabe && !restaurando) controlePainel.recolherLista(false);
    else setAbertaPorCima(true);
  }, [compacta, porCima, aoLado, recolhida, cabe, restaurando, controlePainel]);
  const fecharPorCima = useCallback(() => {
    setAbertaPorCima(false);
    setPeloAjuste(false);
  }, []);

  return {
    aoLado,
    porCima,
    porCimaPeloAjuste: porCima && peloAjuste,
    painelEstreito: colunas.painelEstreito,
    larguraPainel: colunas.larguraPainel,
    alternar,
    fecharPorCima,
  };
}

/** A lista ao lado da tela, com a largura ajustável. */
export function ListaAoLado({ id }: { readonly id: string }) {
  return (
    <div data-lista-trabalhos="ao-lado" className="h-full shrink-0 bg-background">
      <ColunaLateral
        chave={CHAVE_LARGURA_TRABALHOS}
        classePadrao="w-64"
        rotulo="Largura de seus trabalhos"
        lado="esquerda"
        {...LIMITES_LISTA}
      >
        <SeusTrabalhos id={id} />
      </ColunaLateral>
    </div>
  );
}

/**
 * A lista por cima da tela, da borda esquerda da linha, com sombra e um véu leve sobre a tela e o painel.
 * Ao abrir, o foco vem à lista (ou à alça, `focarAlca`, quando ela veio de um ajuste); ao fechar, volta para
 * onde estava, se ainda está na tela e o foco não foi para outro lugar no meio tempo (a caixa do Início,
 * depois de "+ Novo").
 */
export function ListaPorCima({
  id,
  focarAlca,
  aoFechar,
}: {
  readonly id: string;
  readonly focarAlca: boolean;
  readonly aoFechar: () => void;
}) {
  const caixa = useRef<HTMLDivElement>(null);
  const lista = useRef<HTMLElement>(null);
  const origem = useRef<Element | null>(null);
  const alca = useRef(focarAlca);
  useLayoutEffect(() => {
    origem.current = document.activeElement;
  }, []);
  useEffect(() => {
    const anterior = origem.current;
    const elemento = caixa.current;
    const separador = elemento?.querySelector<HTMLElement>('[role="separator"]');
    if (alca.current && separador != null) separador.focus({ preventScroll: true });
    else lista.current?.focus({ preventScroll: true });
    return () => {
      const foco = document.activeElement;
      const perdido = foco === null || foco === document.body || (elemento?.contains(foco) ?? false);
      if (perdido && anterior instanceof HTMLElement && anterior.isConnected) anterior.focus({ preventScroll: true });
    };
  }, []);

  // Um clique fora fecha, salvo no próprio botão ◧ do cabeçalho (que alterna), num menu ou com um diálogo aberto
  // (o ⋯ de uma conversa, a confirmação de apagar, a paleta).
  // Esc fecha, também com o foco fora da lista; o de um menu ou de um diálogo (o da lista, num portal) não.
  useEffect(() => {
    const aoApertar = (evento: PointerEvent) => {
      const alvo = evento.target;
      if (!(alvo instanceof Element) || caixa.current?.contains(alvo)) return;
      if (haDialogoAberto() || emCamada(alvo) || alvo.closest("[data-botao-trabalhos]") !== null) return;
      aoFechar();
    };
    const aoTeclar = (evento: KeyboardEvent) => {
      if (evento.key !== "Escape" || evento.defaultPrevented || haDialogoAberto() || haMenuAberto()) return;
      evento.preventDefault();
      aoFechar();
    };
    document.addEventListener("pointerdown", aoApertar, true);
    document.addEventListener("keydown", aoTeclar);
    return () => {
      document.removeEventListener("pointerdown", aoApertar, true);
      document.removeEventListener("keydown", aoTeclar);
    };
  }, [aoFechar]);

  // O foco que sai para fora da lista, do trilho e do botão ◧ (Tab, um atalho que foca outra coisa) fecha a lista sem
  // trazê-lo de volta. O que vai a um menu ou diálogo dela, ao corpo da página (o clique fora cuida dele) ou
  // some com a janela, não. Confere-se depois da troca, com o foco já no destino: o foco que só passa por
  // fora e volta (o `StrictMode` montando duas vezes) não fecha.
  const aoSairOFoco = () => {
    queueMicrotask(() => {
      const destino = document.activeElement;
      if (destino === null || destino === document.body || caixa.current?.contains(destino) !== false) return;
      if (emCamada(destino) || destino.closest("[data-trilho], [data-botao-trabalhos]") !== null || haDialogoAberto())
        return;
      aoFechar();
    });
  };

  return (
    <>
      <div aria-hidden className="pointer-events-none absolute inset-0 z-35 bg-foreground/5" />
      <div
        ref={caixa}
        data-lista-trabalhos="por-cima"
        onBlur={aoSairOFoco}
        className="absolute inset-y-0 left-0 z-40 bg-background shadow-2xl"
      >
        <ColunaLateral
          chave={CHAVE_LARGURA_TRABALHOS}
          classePadrao="w-64"
          rotulo="Largura de seus trabalhos"
          lado="esquerda"
          {...LIMITES_LISTA}
        >
          <SeusTrabalhos id={id} ref={lista} aoEscolher={aoFechar} />
        </ColunaLateral>
      </div>
    </>
  );
}
