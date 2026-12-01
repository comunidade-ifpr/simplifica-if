/**
 * O resultado da revisão: o que corrigir primeiro e quanto do PPC já foi lido. De cima para baixo, a volta
 * ao Catálogo de tarefas, o cabeçalho do documento (com "Corrigir no Word", a única ação principal da tela,
 * "Ver PPC" e "Conversas desta revisão"), o acompanhamento no Word (com a revisão acompanhando um arquivo),
 * a frase-resultado (que conta pendências) com a régua (que conta critérios), a faixa da IA numa linha
 * (enquanto ela não leu tudo) e a lista em duas colunas: os temas à esquerda e, à direita, o bloqueio do
 * curso (quando o CNCT não reconheceu o curso) e as pendências, uma aberta por vez. As ressalvas ficam
 * juntas em "Sobre esta revisão", no pé da coluna de temas. A 1366 × 768, a lista começa na primeira tela.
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
import { DIAS_LISTA } from "@simplifica-if/contratos-app/modulos/revisao-ppc";
import { use, useEffect, useId, useRef, useState } from "react";
import { DialogoApagar } from "../../apagar/DialogoApagar.tsx";
import type { NotaApagar } from "../../apagar/textos.ts";
import { AvisoErro } from "../../components/AvisoErro.tsx";
import { Pagina } from "../../components/Pagina.tsx";
import { Button } from "../../components/ui/button.tsx";
import { Input } from "../../components/ui/input.tsx";
import { Nota } from "../../components/ui/nota.tsx";
import { Spinner } from "../../components/ui/spinner.tsx";
import { useApp } from "../../contexto.tsx";
import { useAbrirLink } from "../../painel/abrirLink.ts";
import { ContextoMemoria } from "../../leitor/carga.ts";
import { useFocoNaPendencia, useRevisao, useRevisaoNaTela } from "./contexto.ts";
import { dataCurta } from "../../lib/formato.ts";
import { ponteDesktop } from "../../ponte-desktop.ts";
import { obterArquivo } from "./arquivo.ts";
import { chaveDaRolagem, depoisDeApagarRevisao } from "./apagarRevisao.ts";
import { Acompanhamento } from "./Acompanhamento.tsx";
import { BloqueioCurso } from "./BloqueioCurso.tsx";
import { CabecalhoDocumento } from "./CabecalhoDocumento.tsx";
import { lendoComIa } from "./ControleRevisao.ts";
import { ConversasDaRevisao } from "./ConversasDaRevisao.tsx";
import { ConclusaoIa, FaixaIa } from "./FaixaIa.tsx";
import { VoltaAoCatalogo } from "./Entrada.tsx";
import { LinhaPendencia } from "./LinhaPendencia.tsx";
import type { ResultadoLigar } from "../../janela-compacta.ts";
import { DICA_TECLADO, teclasDaLista } from "./teclado.ts";
import {
  contagens,
  descreverCurso,
  doBloqueio,
  fraseResultado,
  idDaLinha,
  linkDoCriterio,
  linkDoPpc,
  naoLidos,
  ordenar,
  passouPelaIa,
  principais,
  temasDaNavegacao,
  textoFeitas,
  versaoDoPpc,
} from "./lista.ts";
import { nomeDoArquivo, plural } from "../../lib/texto.ts";
import { textosApagarRevisao } from "./apagar.ts";
import { NavTemas, SeletorTema } from "./NavTemas.tsx";
import { ReguaCriterios } from "./ReguaCriterios.tsx";

export function Leitura({
  aoSair,
  aoCompactar,
}: {
  /** Volta à entrada ("Revisar outro arquivo", depois de apagar). */
  readonly aoSair: () => void;
  /** Liga a janela compacta, com o arquivo já aberto no Word; só no desktop. */
  readonly aoCompactar: (() => Promise<ResultadoLigar>) | undefined;
}) {
  const [estado, revisao] = useRevisao();
  const ponte = ponteDesktop();
  const [confirmarApagar, setConfirmarApagar] = useState(false);
  const [pedirCaminho, setPedirCaminho] = useState(false);
  const abrirLink = useAbrirLink();
  const memoria = use(ContextoMemoria);
  const apagou = useRef(false);
  const [compactando, setCompactando] = useState(false);
  const [naoCompactou, setNaoCompactou] = useState(false);
  const dicaTeclado = useId();

  // Ao voltar de Configurações, reconfere as IAs disponíveis sem perturbar uma leitura ativa.
  useEffect(() => {
    void revisao.atualizarIas();
  }, [revisao]);

  const app = useApp();
  useRevisaoNaTela();
  useFocoNaPendencia("pendencia");

  const lista = estado.lista;
  if (lista === undefined) return null;

  const r = lista.resultado;
  const lendoAgora = lendoComIa(estado);

  const escolherCorrigida = async () => {
    if (ponte === undefined) {
      setPedirCaminho(true);
      return;
    }
    const obtido = await obterArquivo(ponte.escolherDocx);
    if (obtido !== undefined && "arquivo" in obtido) void revisao.enviarCorrigida(obtido.arquivo);
  };

  // "Acompanhar no Word" no desktop: o arquivo acompanhado abre no Word (a cópia comentada, na primeira vez),
  // e a revisão vira a coluna ao lado dele.
  // O botão espera tudo (o Word e a janela, que pode estar saindo da tela cheia), sem aceitar outro clique.
  const acompanharAoLado = async (compactar: () => Promise<ResultadoLigar>) => {
    setCompactando(true);
    setNaoCompactou(false);
    try {
      const aberto = lista.arquivoAcompanhado === null ? await revisao.acompanharNoWord() : await revisao.abrirNoWord();
      if (aberto && (await compactar()) === "recusada") setNaoCompactou(true);
    } finally {
      setCompactando(false);
    }
  };

  const acompanharOutro = async () => {
    if (ponte === undefined) return;
    const obtido = await obterArquivo(ponte.escolherDocx);
    if (obtido !== undefined && "arquivo" in obtido) void revisao.acompanharNoWord(obtido.arquivo);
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
  const temas = temasDaNavegacao(lista);
  const doTema = principais(lista).filter((v) => estado.tema === null || v.pendencia.ordemTema === estado.tema);
  const linhas = ordenar(doTema);
  const versaoPpc = versaoDoPpc(lista);
  const temaAtual = temas.find((t) => t.ordem === estado.tema);
  const bloqueio = doBloqueio(lista);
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
        Seu arquivo não é alterado: os comentários vão para uma cópia, “{nomeDoArquivo(r.arquivoComentado)}”, na mesma
        pasta.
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
            aoAbrirAoLado: () => abrirLink(linkDoPpc(lista.id, versaoPpc), "painel"),
            aoAbrirNoWord: () => void revisao.abrirNoWord(),
            abrindo: estado.abrindoWord,
            aoAcompanhar:
              aoCompactar !== undefined
                ? () => void acompanharAoLado(aoCompactar)
                : lista.arquivoAcompanhado === null
                  ? () => void revisao.acompanharNoWord()
                  : undefined,
            acompanharAoLado: aoCompactar !== undefined,
            acompanhando: estado.acompanhamento.abrindo || compactando,
            aoAcompanharOutro: ponte === undefined ? undefined : () => void acompanharOutro(),
            aoMostrarNaPasta: ponte === undefined ? undefined : () => void revisao.mostrarNaPasta(ponte.mostrarNaPasta),
            // Com a leitura com IA em andamento, a versão corrigida espera a pausa (o servidor recusa).
            aoEnviarCorrigida: lendoAgora ? undefined : () => void escolherCorrigida(),
            aoExportar: discordancias ? () => void exportar() : undefined,
            aoRevisarOutro: aoSair,
            aoApagar: () => setConfirmarApagar(true),
          }}
        />
        {naoCompactou ? (
          <p role="alert" className="text-small">
            A janela não virou a coluna ao lado do Word: saia da tela cheia e clique em “Corrigir no Word” de novo.
          </p>
        ) : null}
        {estado.caminhoCopia === null ? null : (
          <p className="break-all text-muted-foreground text-small">Cópia comentada gravada em {estado.caminhoCopia}</p>
        )}
      </header>

      <Acompanhamento key={lista.id} />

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
          aria-label="Conferir a versão corrigida nesta revisão"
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
            aria-label="Caminho da versão corrigida (.docx)"
            placeholder="/Users/voce/Documents/PPC corrigido.docx"
            className="max-w-md"
          />
          <Button type="submit" variant="outline">
            Conferir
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
          criterios={r.criterios}
          tema={estado.tema}
          aoAbrirCriterio={(ficha, onde) => abrirLink(linkDoCriterio(lista.id, ficha), onde)}
        />
      </section>

      {estado.enviandoCorrigida ? (
        <p role="status" className="flex items-center gap-2 text-body">
          <Spinner /> Conferindo a versão corrigida…
        </p>
      ) : null}
      {estado.aviso === null ? null : (
        <ConclusaoIa texto={`Versão corrigida: ${estado.aviso}`} aoFechar={() => revisao.fecharAviso()} />
      )}
      {estado.conclusao === null ? null : (
        <ConclusaoIa texto={estado.conclusao} aoFechar={() => revisao.fecharConclusao()} />
      )}
      {r.leituraIa !== "completa" ? <FaixaIa faltam={naoLidos(r)} /> : null}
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
              aoEscolher={(tema) => revisao.escolherTema(tema)}
              feitas={textoFeitas(c)}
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
          <h2 className="sr-only text-title @min-[960px]/tela:not-sr-only">{temaAtual?.tema ?? "Todos os temas"}</h2>
          <p id={dicaTeclado} hidden>
            {DICA_TECLADO}
          </p>
          {linhas.length ? (
            <ul
              className="border-border border-t"
              aria-describedby={dicaTeclado}
              onKeyDown={(evento) => teclasDaLista(evento, lista, estado.marcando, revisao)}
            >
              {linhas.map((v) => (
                <li key={v.chave} data-chave={v.chave}>
                  <LinhaPendencia
                    id={idDaLinha(v.chave)}
                    viva={v}
                    aoAbrirLink={abrirLink}
                    linkNoPpc={`${linkDoPpc(lista.id, versaoPpc)}#p-${v.chave}`}
                  />
                </li>
              ))}
            </ul>
          ) : (
            <p className="max-w-[68ch] text-muted-foreground text-body">
              {temaAtual?.naoLido
                ? "Ninguém leu este tema ainda: os critérios dele pedem leitura, sua ou da IA."
                : "Nada para corrigir nem para conferir aqui, nos critérios lidos."}
            </p>
          )}
          <div className="flex flex-col gap-3 pt-4 @min-[960px]/tela:hidden">
            <p className="font-semibold text-small tabular-nums">{textoFeitas(c)}</p>
            {sobre}
          </div>
        </div>
      </div>
    </Pagina>
  );
}
