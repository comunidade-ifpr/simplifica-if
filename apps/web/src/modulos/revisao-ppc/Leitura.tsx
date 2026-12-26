/**
 * O resultado da revisão: o que corrigir primeiro e quanto do PPC já foi lido. De cima para baixo, a volta
 * ao Catálogo de tarefas, o cabeçalho do documento (com "Abrir PPC ao lado", a ação principal da tela, e
 * "Conversas desta revisão"), a frase-resultado (que conta pendências) com a régua (que conta critérios), a
 * faixa da IA numa linha (enquanto ela não leu tudo), o convite discreto para reconferir com a IA os pontos
 * marcados como feitos sobre o texto importado e a lista em duas colunas: os temas à esquerda (separando
 * "Por seção do PPC" e "Cruzamentos") e, à direita, o bloqueio do curso (quando o CNCT não reconheceu o
 * curso) e as pendências, uma aberta por vez. As ressalvas ficam juntas em "Sobre esta revisão", no pé da
 * coluna de temas. A 1366 × 768, a lista começa na primeira tela.
 *
 * O estado da revisão e da leitura com IA fica em `ControleRevisao` (`useRevisao`); aqui ficam só
 * controles locais efêmeros (diálogo de apagar e campo de caminho no modo navegador). Os links (a norma de
 * uma pendência, o PPC ao lado) abrem no painel do app (`abrirLink`, sem assinar o estado dele: a revisão
 * não se redesenha a cada link lido), que fica de pé ao sair da revisão. As duas colunas dependem do
 * espaço que o painel deixa à tela (`@container/tela`, na moldura), não da largura da janela.
 *
 * Teclado na lista: ↑ e ↓ andam pelas linhas, Enter abre e fecha, F marca como feito (ou desfaz). ⌘J leva o
 * PPC e a pendência aberta à conversa ao lado (`conversa.ts`).
 */
import type { ModeloProvider, Provider } from "@simplifica-if/contratos-app";
import { DIAS_LISTA, type ListaPendencias } from "@simplifica-if/contratos-app/modulos/revisao-ppc";
import {
  ArrowRightIcon,
  CheckCircle2Icon,
  GitCompareArrowsIcon,
  SearchIcon,
  SparklesIcon,
  TablePropertiesIcon,
  XIcon,
} from "lucide-react";
import { use, useEffect, useId, useMemo, useRef, useState } from "react";
import { DialogoApagar } from "../../apagar/DialogoApagar.tsx";
import type { NotaApagar } from "../../apagar/textos.ts";
import { AvisoErro } from "../../components/AvisoErro.tsx";
import { Pagina } from "../../components/Pagina.tsx";
import { Button } from "../../components/ui/button.tsx";
import { Input } from "../../components/ui/input.tsx";
import { Nota } from "../../components/ui/nota.tsx";
import { Segmented } from "../../components/ui/segmented.tsx";
import { Spinner } from "../../components/ui/spinner.tsx";
import { TooltipProvider } from "../../components/ui/tooltip.tsx";
import { useApi, useApp } from "../../contexto.tsx";
import { ContextoMemoria, useCarga } from "../../leitor/carga.ts";
import { dataCurta } from "../../lib/formato.ts";
import { nomeDoArquivo, plural } from "../../lib/texto.ts";
import { ondeDoClique, useAbrirLink } from "../../painel/abrirLink.ts";
import { ponteDesktop } from "../../ponte-desktop.ts";
import { useIasLigadas, useModelos } from "../../tarefas/modelos.ts";
import { cn } from "~/lib/utils";
import { textosApagarRevisao } from "./apagar.ts";
import { chaveDaRolagem, depoisDeApagarRevisao } from "./apagarRevisao.ts";
import { BloqueioCurso } from "./BloqueioCurso.tsx";
import { CabecalhoDocumento } from "./CabecalhoDocumento.tsx";
import { useFocoNaPendencia, useRevisao, useRevisaoNaTela } from "./contexto.ts";
import { lendoComIa } from "./ControleRevisao.ts";
import { ConversasDaRevisao } from "./ConversasDaRevisao.tsx";
import { VoltaAoCatalogo } from "./Entrada.tsx";
import { fragmentoExtracao, resumoExtracaoParaTema } from "./ExtracaoPpc.tsx";
import { ConclusaoIa, FaixaIa } from "./FaixaIa.tsx";
import { textoEstimativaAcao } from "./ia.ts";
import { LinhaPendencia } from "./LinhaPendencia.tsx";
import {
  agruparPorSecao,
  contagens,
  correspondeBusca,
  descreverCurso,
  doBloqueio,
  feitasDaIa,
  fraseResultado,
  gravidadeDe,
  idDaLinha,
  linkDoCriterio,
  linkDoPpc,
  naoLidos,
  ordenar,
  passouPelaIa,
  pendente,
  principais,
  temasDaNavegacao,
  textoFeitas,
  TIPO_LINK,
  type TipoOrdenacao,
  versaoDoPpc,
} from "./lista.ts";
import { NavTemas, ProgressoFeitas, SeletorTema } from "./NavTemas.tsx";
import { ReguaCriterios } from "./ReguaCriterios.tsx";
import { nomeArquivoRelatorio, relatorioRevisaoMarkdown } from "./relatorio.ts";
import { DICA_TECLADO, teclasDaLista } from "./teclado.ts";
import { obterArquivo } from "./arquivo.ts";

type FiltroLista = "todas" | "corrigir" | "conferir" | "feitas";

const CONFETES = [
  { left: "8%", delay: "0ms", cor: "bg-grav-ok" },
  { left: "18%", delay: "90ms", cor: "bg-grifo" },
  { left: "31%", delay: "160ms", cor: "bg-grav-ok" },
  { left: "46%", delay: "40ms", cor: "bg-grifo" },
  { left: "62%", delay: "130ms", cor: "bg-grav-ok" },
  { left: "77%", delay: "70ms", cor: "bg-grifo" },
  { left: "89%", delay: "180ms", cor: "bg-grav-ok" },
] as const;

function baixarRelatorioMarkdown(
  lista: ListaPendencias,
  modelosPorProvider: Partial<Readonly<Record<Provider, ReadonlyArray<ModeloProvider>>>>,
): void {
  const md = relatorioRevisaoMarkdown(lista, { modelosPorProvider, geradoEm: new Date() });
  const url = URL.createObjectURL(new Blob([md], { type: "text/markdown;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = nomeArquivoRelatorio(lista.arquivoOriginal);
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * Faixa discreta oferecida quando há pendências da IA marcadas como "Feito" (em especial após importar nova
 * versão do PPC): permite reconferir todas em lote sobre o Markdown já importado na lista.
 */
function FaixaReconferirIa({ chaves }: { readonly chaves: ReadonlyArray<string> }) {
  const [estado, revisao] = useRevisao();
  const [estimativa, setEstimativa] = useState<string | undefined>(undefined);
  const vez = useRef(0);

  const fechar = () => {
    vez.current += 1;
    setEstimativa(undefined);
  };

  const pedirEstimativa = () => {
    const minha = (vez.current += 1);
    const naVez = (texto: string) => {
      if (vez.current === minha) setEstimativa(texto);
    };
    setEstimativa("");
    void Promise.all(chaves.map((chave) => revisao.estimarAcao(chave, "revisarDeNovo")))
      .then((todas) =>
        naVez(
          textoEstimativaAcao({
            provider: todas[0]!.provider,
            tokensEntrada: todas.reduce((t, e) => t + e.tokensEntrada, 0),
            tokensSaida: todas.reduce((t, e) => t + e.tokensSaida, 0),
            segundos: todas.reduce((t, e) => t + e.segundos, 0),
            custoUsd: todas.some((e) => e.custoUsd === null) ? null : todas.reduce((t, e) => t + (e.custoUsd ?? 0), 0),
          }),
        ),
      )
      .catch(() => naVez(""));
  };

  return (
    <section
      aria-label="Reconferir pontos com a IA"
      className="flex flex-col gap-2 rounded-lg border border-border bg-card px-3 py-2.5"
    >
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
        <p className="text-small">
          {plural(chaves.length, "ponto da conferência com IA marcado", "pontos da conferência com IA marcados")} como
          feito. A IA pode reconferir {chaves.length === 1 ? "este ponto" : "estes pontos"} no texto atual do PPC.
        </p>
        {estimativa === undefined ? (
          <Button
            size="sm"
            variant="outline"
            className="shrink-0"
            disabled={estado.reconferindoIa}
            onClick={pedirEstimativa}
          >
            <SparklesIcon /> Reconferir com a IA
          </Button>
        ) : (
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <span className="text-muted-foreground text-small">Um por vez, sobre o texto atual. {estimativa}</span>
            <Button
              size="sm"
              disabled={estado.reconferindoIa}
              onClick={() => void revisao.reconferirComIa(chaves).then(fechar)}
            >
              {estado.reconferindoIa ? <Spinner /> : null}{" "}
              {chaves.length === 1 ? "Reconferir" : `Reconferir os ${chaves.length}`}
            </Button>
            <Button size="sm" variant="ghost" disabled={estado.reconferindoIa} onClick={fechar}>
              Cancelar
            </Button>
          </div>
        )}
      </div>
      {estado.erroReconferirIa === undefined ? null : <AvisoErro erro={estado.erroReconferirIa} />}
    </section>
  );
}

export function Leitura({
  aoSair,
}: {
  /** Volta à entrada ("Revisar outro arquivo", depois de apagar). */
  readonly aoSair: () => void;
}) {
  const [estado, revisao] = useRevisao();
  const ponte = ponteDesktop();
  const [confirmarApagar, setConfirmarApagar] = useState(false);
  const [pedirCaminho, setPedirCaminho] = useState(false);
  const abrirLink = useAbrirLink();
  const memoria = use(ContextoMemoria);
  const apagou = useRef(false);
  const [filtro, setFiltro] = useState<FiltroLista>("todas");
  const [ordenacao, setOrdenacao] = useState<TipoOrdenacao>("prioridade");
  const [busca, setBusca] = useState("");
  const [temaZerado, setTemaZerado] = useState<{ readonly ordem: number; readonly nome: string } | null>(null);
  const [mostrarConfete, setMostrarConfete] = useState(false);
  const temasAntes = useRef<Map<number, number> | null>(null);
  const abertasAntes = useRef<number | null>(null);
  const listaIdCelebracao = useRef<string | undefined>(undefined);
  const [listaIdAnterior, setListaIdAnterior] = useState<string | undefined>(estado.lista?.id);
  const [focarAnterior, setFocarAnterior] = useState<string | null>(estado.focar);
  const dicaTeclado = useId();

  // As IAs disponíveis, ao abrir a tela e quando mudam em Configurações, sem perturbar uma leitura ativa.
  const ias = useIasLigadas();
  const carregandoIa = estado.ia.carregando;
  useEffect(() => {
    if (ias !== undefined && !carregandoIa) revisao.atualizarIas(ias);
  }, [revisao, ias, carregandoIa]);

  const app = useApp();
  const api = useApi();
  useRevisaoNaTela();
  useFocoNaPendencia();

  // Carrega os modelos uma vez no nível da tela para tooltips e relatório exportado.
  const modelosClaude = useModelos("claude");
  const modelosCodex = useModelos("codex");
  const modelosAntigravity = useModelos("antigravity");
  const modelosPorProvider = useMemo(
    () => ({ claude: modelosClaude, codex: modelosCodex, antigravity: modelosAntigravity }),
    [modelosClaude, modelosCodex, modelosAntigravity],
  );

  const lista = estado.lista;
  const lendoAgora = lendoComIa(estado);
  const temas = useMemo(() => (lista === undefined ? [] : temasDaNavegacao(lista)), [lista]);
  const temaAtual = temas.find((t) => t.ordem === estado.tema);
  const ehTemaComExtracao =
    temaAtual !== undefined &&
    (temaAtual.tema === "Identificação e oferta" ||
      temaAtual.tema === "Organização curricular e matriz" ||
      temaAtual.tema === "Ementário e bibliografias" ||
      temaAtual.tema === "Base legal e referências");

  // Aproveita o mesmo cache do leitor quando a ordenação é "Ordem do PPC" ou nos 4 temas com atalho de extração.
  const versaoDoc = lista === undefined ? "" : versaoDoPpc(lista);
  const chaveDoc =
    lista !== undefined && (ordenacao === "documento" || ehTemaComExtracao)
      ? `${TIPO_LINK}:${lista.id}/${versaoDoc}`
      : null;
  const docCarga = useCarga(chaveDoc ?? "revisao-ppc:inativo", () =>
    chaveDoc === null || lista === undefined
      ? Promise.resolve(null)
      : api.chamar((c) => c["revisaoPpc.documento"]({ lista: lista.id })),
  );
  const posicoesNoDocumento = useMemo(() => {
    if (ordenacao !== "documento" || chaveDoc === null || docCarga.fase !== "lido" || docCarga.valor === null)
      return undefined;
    const linhaPorAncora = new Map(docCarga.valor.ancoras.map((a) => [a.id, a.linha_inicio] as const));
    const mapa = new Map<string, number>();
    for (const m of docCarga.valor.marcacoes) {
      const linha = linhaPorAncora.get(m.id);
      if (linha === undefined) continue;
      const anterior = mapa.get(m.chave);
      if (anterior === undefined || linha < anterior) mapa.set(m.chave, linha);
    }
    return mapa;
  }, [ordenacao, chaveDoc, docCarga]);

  // Reseta controles locais ao trocar de revisão.
  if (listaIdAnterior !== lista?.id) {
    setListaIdAnterior(lista?.id);
    setTemaZerado(null);
    setMostrarConfete(false);
    setFiltro("todas");
    setBusca("");
  }

  // Ao saltar do Markdown ou da ficha do critério para uma pendência (`estado.focar`), limpa filtros que a esconderiam.
  if (focarAnterior !== estado.focar) {
    setFocarAnterior(estado.focar);
    if (estado.focar !== null) {
      if (filtro !== "todas") setFiltro("todas");
      if (busca !== "") setBusca("");
    }
  }

  // Detecta micro-celebrações: tema recém-zerado e 100% da lista resolvida.
  useEffect(() => {
    if (lista === undefined) {
      listaIdCelebracao.current = undefined;
      temasAntes.current = null;
      abertasAntes.current = null;
      return;
    }
    if (listaIdCelebracao.current !== lista.id) {
      listaIdCelebracao.current = lista.id;
      temasAntes.current = null;
      abertasAntes.current = null;
    }
    const temasAtuais = temasDaNavegacao(lista);
    const mapaAtual = new Map(temasAtuais.map((t) => [t.ordem, t.abertas] as const));
    const cAtual = contagens(lista);
    const abertasAgora = cAtual.corrigir + cAtual.conferir;

    if (temasAntes.current !== null) {
      const zerou = temasAtuais.find(
        (t) => !t.naoLido && t.abertas === 0 && (temasAntes.current!.get(t.ordem) ?? 0) > 0,
      );
      if (zerou !== undefined) {
        setTemaZerado({ ordem: zerou.ordem, nome: zerou.tema });
      }
    }
    temasAntes.current = mapaAtual;

    if (
      !lendoAgora &&
      abertasAntes.current !== null &&
      abertasAntes.current > 0 &&
      abertasAgora === 0 &&
      cAtual.total > 0
    ) {
      setMostrarConfete(true);
    }
    abertasAntes.current = abertasAgora;
  }, [lista, lendoAgora]);

  useEffect(() => {
    if (temaZerado === null) return;
    const timer = setTimeout(() => setTemaZerado(null), 3500);
    return () => clearTimeout(timer);
  }, [temaZerado]);

  useEffect(() => {
    if (!mostrarConfete) return;
    const timer = setTimeout(() => setMostrarConfete(false), 1900);
    return () => clearTimeout(timer);
  }, [mostrarConfete]);

  const temasEmLeitura = useMemo(() => {
    const blocos = estado.ia.estado?.situacao === "em_andamento" ? estado.ia.estado.blocos : [];
    return new Set(blocos.filter((b) => b.estado === "em_andamento").map((b) => b.ordemTema));
  }, [estado.ia.estado]);

  if (lista === undefined) return null;

  const r = lista.resultado;

  const escolherCorrigida = async () => {
    if (ponte === undefined) {
      setPedirCaminho(true);
      return;
    }
    const obtido = await obterArquivo(ponte.escolherDocx);
    if (obtido !== undefined && "arquivo" in obtido) void revisao.enviarCorrigida(obtido.arquivo);
  };

  const exportar = async () => {
    const csv = await revisao.exportarDiscordancias();
    if (csv === undefined) return;
    const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "discordancias-das-regras (Simplifica IF).csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportarRelatorio = () => baixarRelatorioMarkdown(lista, modelosPorProvider);

  const apagar = async (pastaParaLixeira: boolean): Promise<NotaApagar | null> => {
    await revisao.apagarLista();
    apagou.current = true;
    // O PPC apagado não se lê mais (o painel recolhe, se o mostrava), e as conversas ao lado perdem a origem.
    const ficou = await depoisDeApagarRevisao(app, memoria, lista, { ponte, pasta: pastaParaLixeira });
    return ficou === undefined
      ? null
      : {
          titulo: "A revisão foi apagada",
          texto:
            ficou.length === 1
              ? `A conversa ao lado ou a pasta dela não saiu; a pasta continua em ${ficou[0]}.`
              : `Algumas conversas ao lado ou as pastas delas não saíram; as pastas continuam em ${ficou.join(", ")}.`,
        };
  };

  const c = contagens(lista);
  const abertasTotal = c.corrigir + c.conferir;
  const tudoResolvido = c.total > 0 && abertasTotal === 0;
  const doTema = principais(lista).filter((v) => estado.tema === null || v.pendencia.ordemTema === estado.tema);
  const buscadas = busca.trim() === "" ? doTema : doTema.filter((v) => correspondeBusca(v, busca));
  const contagensTema = {
    todas: buscadas.length,
    corrigir: buscadas.filter((v) => pendente(v) && gravidadeDe(v.pendencia) === "corrigir").length,
    conferir: buscadas.filter((v) => pendente(v) && gravidadeDe(v.pendencia) === "conferir").length,
    feitas: buscadas.filter((v) => v.situacao === "resolvida").length,
  };
  const filtradas = buscadas.filter((v) => {
    if (filtro === "corrigir") return pendente(v) && gravidadeDe(v.pendencia) === "corrigir";
    if (filtro === "conferir") return pendente(v) && gravidadeDe(v.pendencia) === "conferir";
    if (filtro === "feitas") return v.situacao === "resolvida";
    return true;
  });
  const linhas = ordenar(filtradas, ordenacao, posicoesNoDocumento);
  const gruposSecao = ordenacao === "documento" ? agruparPorSecao(linhas) : null;
  const versaoPpc = versaoDoPpc(lista);
  const linkPpcBase = linkDoPpc(lista.id, versaoPpc);
  const atalhoExtracao =
    temaAtual !== undefined && docCarga.fase === "lido" && docCarga.valor !== null
      ? resumoExtracaoParaTema(docCarga.valor.extracao, temaAtual.tema)
      : null;
  const bloqueio = doBloqueio(lista);
  const feitasIa = feitasDaIa(lista);
  const discordancias = lista.pendencias.some(
    (v) => v.pendencia.origem === "codigo" && v.historico.some((e) => e.acao === "contestar"),
  );
  const sobre = (
    <Nota titulo="Sobre esta revisão">
      <p>
        É uma revisão prévia, para preparar o PPC antes de enviar: não é parecer da PROENS, e não ter pendência não quer
        dizer PPC aprovado.
      </p>
      <p>
        {!passouPelaIa(r)
          ? `A régua tem os ${r.totalCriterios} critérios da revisão. O app confere ${r.conferidos} sozinho; os demais pedem leitura, sua ou da IA.`
          : `A régua tem os ${r.totalCriterios} critérios da revisão: ${r.conferidos} conferidos pelo app e ${r.conferidosIa} pela IA, com cada trecho e cada norma citados conferidos pelo app.${r.paraConferirIa ? ` ${plural(r.paraConferirIa, "ficou", "ficaram")} para você conferir.` : ""}${r.leituraIa === "parcial" ? ` A conferência com IA ainda não passou por ${plural(naoLidos(r), "critério", "critérios")}.` : ""}`}
      </p>
      <p>
        Seu arquivo não é alterado: edite o PPC no editor que preferir e importe a nova versão nesta mesma revisão para
        reconferir os pontos.
      </p>
      <p>
        O app guarda neste computador o texto do PPC e o que você escrever ao discordar, até você apagar esta revisão ou
        depois de {DIAS_LISTA} dias sem uso.
      </p>
      <p>Vigência das normas em {dataCurta(r.dataBase)}.</p>
    </Nota>
  );

  return (
    <Pagina
      largura="larga"
      className="gap-4"
      rolagem={chaveDaRolagem(lista.id)}
      alvo={estado.focar === null ? undefined : `#${idDaLinha(estado.focar)}`}
    >
      <header className="flex flex-col gap-1">
        <div className="flex items-center gap-1.5 text-small">
          <VoltaAoCatalogo />
          <span aria-hidden className="text-muted-foreground">
            /
          </span>
          <h1 className="font-semibold text-muted-foreground">Revisar um PPC</h1>
        </div>
        <CabecalhoDocumento
          nome={nomeDoArquivo(lista.arquivoOriginal)}
          curso={descreverCurso(r.curso)}
          conversas={<ConversasDaRevisao />}
          acoes={{
            aoAbrirAoLado: () => abrirLink(linkPpcBase, "painel"),
            aoExportarRelatorio: exportarRelatorio,
            // Com a leitura com IA em andamento, a importação de nova versão espera a pausa (o servidor recusa).
            aoEnviarCorrigida: lendoAgora ? undefined : () => void escolherCorrigida(),
            aoExportar: discordancias ? () => void exportar() : undefined,
            aoRevisarOutro: aoSair,
            aoApagar: () => setConfirmarApagar(true),
          }}
        />
      </header>

      <DialogoApagar
        aberto={confirmarApagar}
        textos={textosApagarRevisao(lista, lendoAgora, ponte !== undefined)}
        aoConfirmar={apagar}
        aoFechar={() => {
          setConfirmarApagar(false);
          if (apagou.current) {
            apagou.current = false;
            aoSair();
          }
        }}
      />

      {pedirCaminho ? (
        <form
          aria-label="Importar nova versão do PPC"
          className="flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const caminho = new FormData(e.currentTarget).get("caminho");
            if (typeof caminho === "string" && caminho.trim()) {
              setPedirCaminho(false);
              void revisao.enviarCorrigida(caminho.trim());
            }
          }}
        >
          <Input
            nativeInput
            name="caminho"
            aria-label="Caminho da nova versão do PPC (.docx)"
            placeholder="/Users/voce/Documents/PPC corrigido.docx"
            className="max-w-md"
          />
          <Button type="submit" variant="outline">
            Importar
          </Button>
          <Button type="button" variant="ghost" onClick={() => setPedirCaminho(false)}>
            Cancelar
          </Button>
        </form>
      ) : null}

      <section aria-labelledby="frase-resultado" className="flex flex-col gap-2">
        <h2 id="frase-resultado" className="text-display">
          {fraseResultado(lista)}
        </h2>
        <ReguaCriterios
          key={lista.id}
          criterios={r.criterios}
          tema={estado.tema}
          temasEmLeitura={temasEmLeitura}
          aoAbrirCriterio={(ficha, onde) => abrirLink(linkDoCriterio(lista.id, ficha), onde)}
        />
      </section>

      {estado.enviandoCorrigida ? (
        <p role="status" className="flex items-center gap-2 text-body">
          <Spinner /> Importando e conferindo a nova versão do PPC…
        </p>
      ) : null}
      {estado.aviso === null ? null : (
        <ConclusaoIa texto={`Nova versão importada: ${estado.aviso}`} aoFechar={() => revisao.fecharAviso()} />
      )}
      {estado.conclusao === null ? null : (
        <ConclusaoIa texto={estado.conclusao} aoFechar={() => revisao.fecharConclusao()} />
      )}
      {r.leituraIa !== "completa" ? <FaixaIa key={lista.id} faltam={naoLidos(r)} /> : null}
      {feitasIa.length > 0 && !lendoAgora ? (
        <FaixaReconferirIa key={`${lista.id}:${feitasIa.length}`} chaves={feitasIa.map((v) => v.chave)} />
      ) : null}
      {estado.erro === undefined ? null : <AvisoErro erro={estado.erro} />}
      {estado.erro === undefined || estado.origemArquivoDeNovo !== "lista" || ponte === undefined ? null : (
        <Button variant="outline" className="self-start" onClick={() => void revisao.escolherArquivoDeNovo()}>
          Escolher o arquivo de novo
        </Button>
      )}

      <div className="grid gap-6 pt-2 @min-[960px]/tela:grid-cols-[15rem_minmax(0,1fr)] @min-[960px]/tela:gap-10">
        <aside className="hidden @min-[960px]/tela:block">
          <div className="sticky top-6 max-h-[calc(100dvh-8rem)] overflow-y-auto pr-1">
            <NavTemas
              temas={temas}
              tema={estado.tema}
              temaRecemZerado={temaZerado?.ordem ?? null}
              aoEscolher={(tema) => revisao.escolherTema(tema)}
              feitas={textoFeitas(c)}
              contagemFeitas={c.feitas}
              contagemTotal={c.total}
              sobre={sobre}
            />
          </div>
        </aside>
        <div className="flex min-w-0 flex-col gap-3">
          {/* O curso no CNCT é causa de várias pendências: fica no topo da lista, compacto. */}
          {bloqueio.length ? (
            <BloqueioCurso
              pendencias={bloqueio}
              conferindo={estado.trocandoCurso}
              emLeitura={lendoAgora}
              aoEscolher={(cnct) => void revisao.trocarCurso(cnct)}
            />
          ) : null}
          <div className="@min-[960px]/tela:hidden">
            <SeletorTema temas={temas} tema={estado.tema} aoEscolher={(tema) => revisao.escolherTema(tema)} />
          </div>
          {/* Abaixo de 960 px de tela, o seletor já diz o tema: o título fica só para o leitor de tela. */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="sr-only text-title @min-[960px]/tela:not-sr-only">{temaAtual?.tema ?? "Todos os temas"}</h2>
            {temaZerado !== null ? (
              <span
                role="status"
                className="inline-flex items-center gap-1.5 rounded-full bg-grav-ok/15 px-2.5 py-0.5 text-grav-ok-texto text-micro anim-pop-suave"
              >
                <CheckCircle2Icon aria-hidden className="size-3.5" />
                Tema zerado: {temaZerado.nome}
              </span>
            ) : null}
          </div>
          {atalhoExtracao !== null ? (
            <div
              data-atalho-extracao={atalhoExtracao.secao}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-small"
            >
              <span className="inline-flex min-w-0 items-center gap-2 text-muted-foreground">
                {atalhoExtracao.temAlerta ? (
                  <span aria-hidden className="block size-2 shrink-0 rounded-full bg-grav-conferir" />
                ) : (
                  <TablePropertiesIcon aria-hidden className="size-3.5 shrink-0" />
                )}
                <span>{atalhoExtracao.texto}</span>
              </span>
              <Button
                size="xs"
                variant="outline"
                className="shrink-0"
                onClick={(evento) => {
                  const onde = ondeDoClique(evento);
                  abrirLink(
                    linkDoPpc(lista.id, versaoPpc, fragmentoExtracao(atalhoExtracao.secao)),
                    onde === "padrao" ? "painel" : onde,
                  );
                }}
              >
                Ver extração <ArrowRightIcon aria-hidden />
              </Button>
            </div>
          ) : null}
          {tudoResolvido && !lendoAgora ? (
            <section
              aria-label="Revisão concluída"
              className="relative overflow-hidden rounded-xl border border-grav-ok/35 bg-grav-ok/10 px-4 py-3.5"
            >
              {mostrarConfete ? (
                <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-12 overflow-hidden">
                  {CONFETES.map((p) => (
                    <span
                      key={p.left}
                      style={{ left: p.left, animationDelay: p.delay }}
                      className={cn("absolute top-0 block size-2 rounded-[2px] anim-confete", p.cor)}
                    />
                  ))}
                </div>
              ) : null}
              <div className="flex items-start gap-3">
                <SparklesIcon aria-hidden className="mt-0.5 size-5 shrink-0 text-grav-ok-texto anim-pop-suave" />
                <div className="flex flex-col gap-0.5">
                  <p className="font-semibold text-body text-grav-ok-texto">
                    Todas as pendências desta lista foram resolvidas!
                  </p>
                  <p className="text-muted-foreground text-small">
                    Ótimo trabalho. Lembre-se de que esta é uma revisão prévia: revise o documento final antes de enviar
                    à PROENS.
                  </p>
                </div>
              </div>
            </section>
          ) : null}
          {doTema.length > 0 ? (
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div role="group" aria-label="Filtrar pendências" className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { id: "todas", rotulo: "Todas", n: contagensTema.todas },
                      { id: "corrigir", rotulo: "Corrigir", n: contagensTema.corrigir },
                      { id: "conferir", rotulo: "Conferir", n: contagensTema.conferir },
                      { id: "feitas", rotulo: "Feitas", n: contagensTema.feitas },
                    ] as const
                  ).map((chip) => {
                    const ativo = filtro === chip.id;
                    return (
                      <button
                        key={chip.id}
                        type="button"
                        aria-pressed={ativo}
                        onClick={() => setFiltro(chip.id)}
                        className={cn(
                          "inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-micro transition-colors motion-reduce:transition-none",
                          ativo
                            ? "border-foreground/20 bg-foreground text-background"
                            : "border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground",
                        )}
                      >
                        <span>{chip.rotulo}</span>
                        <span className={cn("tabular-nums", ativo ? "opacity-80" : "opacity-65")}>{chip.n}</span>
                      </button>
                    );
                  })}
                </div>
                <Segmented
                  rotuloAria="Ordenar lista"
                  valor={ordenacao}
                  aoMudar={setOrdenacao}
                  opcoes={[
                    { valor: "prioridade", rotulo: "Prioridade" },
                    { valor: "documento", rotulo: "Ordem do PPC" },
                  ]}
                />
              </div>
              <div className="relative">
                <SearchIcon
                  aria-hidden
                  className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
                />
                <input
                  type="search"
                  value={busca}
                  onChange={(e) => setBusca(e.target.value)}
                  aria-label="Filtrar pendências por seção, título ou trecho"
                  placeholder="Filtrar por seção (ex.: 2.2.1), título ou trecho…"
                  className="h-8 w-full rounded-md border border-border bg-background pr-7 pl-8 text-small outline-none placeholder:text-placeholder focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30"
                />
                {busca !== "" ? (
                  <button
                    type="button"
                    aria-label="Limpar busca"
                    onClick={() => setBusca("")}
                    className="absolute top-1/2 right-1.5 flex size-5 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
                  >
                    <XIcon className="size-3.5" />
                  </button>
                ) : null}
              </div>
            </div>
          ) : null}
          <p id={dicaTeclado} hidden>
            {DICA_TECLADO}
          </p>
          {linhas.length ? (
            <TooltipProvider delay={150}>
              {gruposSecao !== null ? (
                <div className="flex flex-col gap-5">
                  {gruposSecao.map((grupo) => (
                    <section key={grupo.secao} aria-label={grupo.secao} className="flex flex-col">
                      <h3 className="flex items-baseline justify-between gap-2 pb-1.5 font-semibold text-muted-foreground text-small">
                        <span className="inline-flex min-w-0 items-center gap-1.5">
                          {grupo.transversal ? (
                            <GitCompareArrowsIcon aria-hidden className="size-3.5 shrink-0" />
                          ) : null}
                          <span className="truncate">{grupo.secao}</span>
                        </span>
                        <span className="shrink-0 text-micro tabular-nums">{grupo.itens.length}</span>
                      </h3>
                      <ul
                        className="border-border border-t"
                        aria-describedby={dicaTeclado}
                        onKeyDown={(evento) => teclasDaLista(evento, lista, estado.marcando, revisao)}
                      >
                        {grupo.itens.map((v) => (
                          <li
                            key={v.chave}
                            data-chave={v.chave}
                            data-gravidade={v.situacao === "resolvida" ? "ok" : gravidadeDe(v.pendencia)}
                            className="scroll-mt-4"
                          >
                            <LinhaPendencia
                              id={idDaLinha(v.chave)}
                              viva={v}
                              modelosPorProvider={modelosPorProvider}
                              aoAbrirLink={abrirLink}
                              linkPpc={linkPpcBase}
                            />
                          </li>
                        ))}
                      </ul>
                    </section>
                  ))}
                </div>
              ) : (
                <ul
                  className="border-border border-t"
                  aria-describedby={dicaTeclado}
                  onKeyDown={(evento) => teclasDaLista(evento, lista, estado.marcando, revisao)}
                >
                  {linhas.map((v) => (
                    <li
                      key={v.chave}
                      data-chave={v.chave}
                      data-gravidade={v.situacao === "resolvida" ? "ok" : gravidadeDe(v.pendencia)}
                      className="scroll-mt-4"
                    >
                      <LinhaPendencia
                        id={idDaLinha(v.chave)}
                        viva={v}
                        modelosPorProvider={modelosPorProvider}
                        aoAbrirLink={abrirLink}
                        linkPpc={linkPpcBase}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </TooltipProvider>
          ) : (
            <p className="max-w-[68ch] text-muted-foreground text-body">
              {(filtro !== "todas" || busca.trim() !== "") && doTema.length > 0
                ? "Nenhuma pendência neste filtro."
                : temaAtual?.naoLido
                  ? "Ninguém leu este tema ainda: os critérios dele pedem leitura, sua ou da IA."
                  : "Nada para corrigir nem para conferir aqui, nos critérios lidos."}
            </p>
          )}
          <div className="flex flex-col gap-3 pt-4 @min-[960px]/tela:hidden">
            <ProgressoFeitas texto={textoFeitas(c)} feitas={c.feitas} total={c.total} />
            {sobre}
          </div>
        </div>
      </div>
    </Pagina>
  );
}
