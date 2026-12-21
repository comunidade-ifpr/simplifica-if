/**
 * Os links `ifpr://revisao-ppc/…` do módulo, que a composição registra (`linksDeModulo.ts`) e o
 * `Leitor.tsx` do núcleo despacha pelo tipo: o PPC em revisão (`<lista>/<versão>`) e a ficha de um
 * critério (`<lista>/criterio/<ID>`, `LeitorCriterio.tsx`).
 */
import type { MarcacaoPendenciaDocumento } from "@simplifica-if/contratos-app/modulos/revisao-ppc";
import { FileTextIcon, GitCompareArrowsIcon, TablePropertiesIcon } from "lucide-react";
import { useState } from "react";
import { Alert, AlertDescription, AlertTitle } from "../../components/ui/alert.tsx";
import { Segmented } from "../../components/ui/segmented.tsx";
import { useApi } from "../../contexto.tsx";
import { useCarga } from "../../leitor/carga.ts";
import { type AnotacaoLinha, Documento } from "../../leitor/Documento.tsx";
import { IndiceSecoes } from "../../leitor/IndiceSecoes.tsx";
import { useInstanciaLeitor } from "../../leitor/instancia.ts";
import type { LinkDeModulo } from "../../leitor/linksDeModulo.ts";
import { Cabecalho, ComCarga, Corpo, FaixaTrecho, Secao } from "../../leitor/pecas.tsx";
import { cn } from "~/lib/utils";
import { type AoAbrirLink, ondeDoClique } from "../../painel/abrirLink.ts";
import { useRevisao } from "./contexto.ts";
import {
  ehFragmentoExtracao,
  extracaoTemAlertas,
  fragmentoLinha,
  linhaDoFragmento,
  secaoDoFragmentoExtracao,
  VisaoExtracaoPpc,
} from "./ExtracaoPpc.tsx";
import { LeitorCriterio } from "./LeitorCriterio.tsx";
import { criterioDoCaminho, gravidadeDe, pendente, temFichaDeCriterio, TIPO_LINK } from "./lista.ts";

/**
 * O PPC que a pessoa está revisando (`ifpr://revisao-ppc/<lista>/<versão>#p-<chave>` ou `#p-<chave>~<i>`):
 * o texto convertido do `.docx`, guardado na lista, rolado e destacado no trecho da pendência. As marcações
 * locais aparecem sempre; as pontas de um cruzamento transversal acendem sob demanda (quando a pendência está
 * aberta ou apontada pelo fragmento), acompanhadas de uma barra compacta no topo para saltar entre cada ponta.
 */
function LeitorRevisao({
  caminho,
  fragmento,
  aoAbrirLink,
}: {
  readonly caminho: string;
  readonly fragmento: string | null;
  readonly aoAbrirLink: AoAbrirLink;
}) {
  const criterio = criterioDoCaminho(caminho);
  return criterio === undefined ? (
    <LeitorPpc caminho={caminho} fragmento={fragmento} aoAbrirLink={aoAbrirLink} />
  ) : (
    <LeitorCriterio lista={criterio.lista} id={criterio.id} aoAbrirLink={aoAbrirLink} />
  );
}

/** Os links do módulo, para a composição registrar. */
export const linksDaRevisao: LinkDeModulo = {
  tipo: TIPO_LINK,
  Leitor: LeitorRevisao,
  nomeCurto: (caminho) => {
    const criterio = criterioDoCaminho(caminho);
    return criterio === undefined ? "PPC em revisão (texto convertido)" : `Critério ${criterio.id}`;
  },
};

/** Resolve a marcação correspondente ao fragmento da URL, tolerando `#p-<chave>` e `#p-<chave>~<i>`. */
function resolverMarcacaoDoFragmento(
  marcacoes: ReadonlyArray<MarcacaoPendenciaDocumento>,
  fragmento: string | null,
): MarcacaoPendenciaDocumento | undefined {
  if (fragmento === null) return undefined;
  const exata = marcacoes.find((m) => m.id === fragmento);
  if (exata !== undefined) return exata;
  if (!fragmento.startsWith("p-")) return undefined;
  return (
    marcacoes.find((m) => `p-${m.chave}` === fragmento) ??
    marcacoes.find((m) => fragmento === `p-${m.chave}~0` && m.id === `p-${m.chave}`)
  );
}

function BarraPontasTransversal({
  titulo,
  pontas,
  ancoraAtivaId,
  linhaPorAncora,
  link,
  aoAbrirLink,
}: {
  readonly titulo: string;
  readonly pontas: ReadonlyArray<MarcacaoPendenciaDocumento>;
  readonly ancoraAtivaId: string | null;
  readonly linhaPorAncora: ReadonlyMap<string, number>;
  readonly link: string;
  readonly aoAbrirLink: AoAbrirLink;
}) {
  const instancia = useInstanciaLeitor();
  return (
    <div
      role="region"
      aria-label="Pontos comparados no PPC"
      data-barra-transversal=""
      className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 rounded-lg border border-border bg-muted/50 px-3 py-2 text-small"
    >
      <span className="inline-flex min-w-0 items-center gap-1.5 font-medium text-foreground">
        <GitCompareArrowsIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
        <span className="truncate">{titulo}</span>
      </span>
      <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Saltar entre pontos comparados">
        {pontas.map((ponta) => {
          const ativa = ancoraAtivaId === ponta.id;
          const destino = `${link}#${ponta.id}`;
          const linha = linhaPorAncora.get(ponta.id);
          const dica =
            ponta.secao !== null
              ? `${ponta.indice + 1}/${ponta.total} · ${ponta.secao}`
              : `Ponto ${ponta.indice + 1} de ${ponta.total}`;
          return (
            <button
              key={ponta.id}
              type="button"
              title={dica}
              aria-label={`Ir para ponto ${ponta.indice + 1} de ${ponta.total}${ponta.secao ? `: ${ponta.secao}` : ""}`}
              aria-current={ativa ? "location" : undefined}
              onClick={(evento) => {
                const onde = ondeDoClique(evento);
                aoAbrirLink(destino, onde);
                if (onde === "padrao" && ativa && linha !== undefined) {
                  instancia.irPara({ id: ponta.id, linha });
                }
              }}
              className={cn(
                "inline-flex cursor-pointer items-center gap-1 rounded-md border px-2 py-0.5 text-micro tabular-nums transition-colors",
                ativa
                  ? "border-foreground/25 bg-foreground font-semibold text-background"
                  : "border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              <span>
                {ponta.indice + 1}/{ponta.total}
              </span>
              {ponta.secao !== null ? (
                <span className="hidden max-w-36 truncate @[32rem]/painel:inline">{ponta.secao}</span>
              ) : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function LeitorPpc({
  caminho,
  fragmento,
  aoAbrirLink,
}: {
  readonly caminho: string;
  readonly fragmento: string | null;
  readonly aoAbrirLink: AoAbrirLink;
}) {
  const api = useApi();
  const [estadoRevisao, revisao] = useRevisao();
  const lista = caminho.split("/")[0]!;
  const documento = useCarga(`${TIPO_LINK}:${caminho}`, () => api.chamar((c) => c["revisaoPpc.documento"]({ lista })));
  const link = `ifpr://${TIPO_LINK}/${caminho}`;
  const listaAtual = estadoRevisao.lista?.id === lista ? estadoRevisao.lista : undefined;
  const aberta = listaAtual === undefined ? null : estadoRevisao.aberta;
  const chaveFragmento = `${caminho}#${fragmento ?? ""}`;
  const [visaoManual, setVisaoManual] = useState<{
    readonly chaveFragmento: string;
    readonly modo: "texto" | "extracao";
  } | null>(null);
  const modoPadrao: "texto" | "extracao" = ehFragmentoExtracao(fragmento) ? "extracao" : "texto";
  const modo = visaoManual?.chaveFragmento === chaveFragmento ? visaoManual.modo : modoPadrao;
  const secaoExtracao = secaoDoFragmentoExtracao(fragmento);
  return (
    <ComCarga carga={documento} titulo="Não foi possível ler o PPC revisado">
      {(doc) => {
        const linhaPedida = linhaDoFragmento(fragmento);
        const totalLinhas = doc.markdown.split("\n").length;
        const ancoraLinha =
          linhaPedida === null || fragmento === null
            ? undefined
            : {
                id: fragmento,
                rotulo: `Linha ${linhaPedida}`,
                tipo: "linha",
                pai: null,
                linha_inicio: Math.min(linhaPedida, totalLinhas),
                linha_fim: Math.min(linhaPedida, totalLinhas),
                revogado: false,
              };
        const ancorasComLinha = ancoraLinha === undefined ? doc.ancoras : [...doc.ancoras, ancoraLinha];
        const ancoraPorId = new Map(ancorasComLinha.map((a) => [a.id, a] as const));
        const marcacaoPorId = new Map(doc.marcacoes.map((m) => [m.id, m] as const));
        const marcacaoAtual = resolverMarcacaoDoFragmento(doc.marcacoes, fragmento);
        const atual =
          marcacaoAtual !== undefined
            ? ancoraPorId.get(marcacaoAtual.id)
            : fragmento === null || ehFragmentoExtracao(fragmento)
              ? undefined
              : ancoraPorId.get(fragmento);
        const secoes = doc.ancoras.filter((a) => a.tipo !== "pendencia");
        const temAlertasExtracao = extracaoTemAlertas(doc.extracao);
        const pendenciasPorChave =
          listaAtual === undefined ? undefined : new Map(listaAtual.pendencias.map((v) => [v.chave, v] as const));
        const chaveDoFragmento = marcacaoAtual?.chave ?? null;

        // Marcações locais aparecem sempre; transversais acendem sob demanda (quando abertas ou apontadas pelo fragmento).
        const anotacoes: AnotacaoLinha[] = [];
        const locaisParaIndice: Array<{
          readonly chave: string;
          readonly linhaInicio: number;
          readonly tom: AnotacaoLinha["tom"];
        }> = [];
        for (const m of doc.marcacoes) {
          const a = ancoraPorId.get(m.id);
          if (a === undefined) continue;
          const viva = pendenciasPorChave?.get(m.chave);
          if (viva !== undefined && viva.situacao === "contestada_aceita") continue;
          const grav = viva === undefined ? "conferir" : gravidadeDe(viva.pendencia);
          const feita = viva?.situacao === "resolvida";
          const tom: AnotacaoLinha["tom"] = feita ? "ok" : grav;
          if (m.escopo === "local") {
            locaisParaIndice.push({ chave: m.chave, linhaInicio: a.linha_inicio, tom });
          } else if (aberta !== m.chave && chaveDoFragmento !== m.chave) {
            continue;
          }
          const titulo = viva?.pendencia.titulo ?? a.rotulo;
          const ficha = viva?.pendencia.ficha;
          const etiquetaBase = ficha === undefined ? undefined : temFichaDeCriterio(ficha) ? ficha : "Triagem";
          const etiqueta =
            m.escopo === "transversal" && etiquetaBase !== undefined
              ? `${etiquetaBase} (${m.indice + 1}/${m.total})`
              : etiquetaBase;
          const prefixo = feita ? "Feito" : grav === "corrigir" ? "Corrigir" : "Conferir";
          const rotulo =
            etiqueta === undefined
              ? `${prefixo} · ${titulo} (clique para abrir ou fechar na listagem)`
              : `${etiqueta} · ${prefixo} · ${titulo} (clique para abrir ou fechar na listagem)`;
          anotacoes.push({
            id: m.id,
            chave: m.chave,
            linhaInicio: a.linha_inicio,
            linhaFim: a.linha_fim,
            ...(etiqueta === undefined ? {} : { etiqueta }),
            rotulo,
            tom,
            ativa: aberta === m.chave,
          });
        }

        // Pontas transversais para a barra compacta de salto no topo do leitor.
        // Prioriza a transversal focada no fragmento atual (botão rápido "Ver no PPC") e ignora retiradas.
        const transversalVisivel = (chave: string | null): boolean => {
          if (chave === null) return false;
          const viva = pendenciasPorChave?.get(chave);
          if (viva !== undefined && viva.situacao === "contestada_aceita") return false;
          return doc.marcacoes.some((m) => m.escopo === "transversal" && m.chave === chave);
        };
        const chaveTransversalAtiva =
          marcacaoAtual?.escopo === "transversal" && transversalVisivel(marcacaoAtual.chave)
            ? marcacaoAtual.chave
            : transversalVisivel(aberta)
              ? aberta
              : null;
        const pontasTransversal =
          chaveTransversalAtiva === null
            ? []
            : doc.marcacoes
                .filter((m) => m.escopo === "transversal" && m.chave === chaveTransversalAtiva)
                .toSorted((a, b) => a.indice - b.indice);
        const tituloTransversal =
          chaveTransversalAtiva === null
            ? ""
            : (pendenciasPorChave?.get(chaveTransversalAtiva)?.pendencia.titulo ??
              ancoraPorId.get(pontasTransversal[0]?.id ?? "")?.rotulo ??
              "Cruzamento entre seções");
        const linhaPorAncora = new Map(doc.ancoras.map((a) => [a.id, a.linha_inicio] as const));

        const secaoAtual =
          atual === undefined
            ? null
            : atual.tipo !== "pendencia" && atual.tipo !== "linha"
              ? atual.id
              : (secoes.find((s) => atual.linha_inicio >= s.linha_inicio && atual.linha_inicio <= s.linha_fim)?.id ??
                secoes.findLast((s) => s.linha_inicio <= atual.linha_inicio)?.id ??
                null);

        // Índice lateral conta apenas marcações locais (deduplicadas por `chave`), sem inflar com pontas transversais.
        const secoesComIndicador = secoes.map((s) => {
          const porChave = new Map<string, AnotacaoLinha["tom"]>();
          for (const item of locaisParaIndice) {
            if (item.linhaInicio < s.linha_inicio || item.linhaInicio > s.linha_fim) continue;
            const v = pendenciasPorChave?.get(item.chave);
            const emAberto = v === undefined ? item.tom !== "ok" : pendente(v);
            if (!emAberto) continue;
            const anterior = porChave.get(item.chave);
            if (anterior === undefined || item.tom === "corrigir") porChave.set(item.chave, item.tom);
          }
          const indicador =
            porChave.size === 0
              ? undefined
              : {
                  quantidade: porChave.size,
                  tom: [...porChave.values()].some((t) => t === "corrigir")
                    ? ("corrigir" as const)
                    : ("conferir" as const),
                };
          return {
            id: s.id,
            titulo: s.rotulo,
            link: `${link}#${s.id}`,
            linha: s.linha_inicio,
            ...(indicador === undefined ? {} : { indicador }),
          };
        });

        return (
          <article aria-label="PPC em revisão" className="space-y-8">
            <Cabecalho
              tipo="PPC em revisão"
              titulo={doc.titulo}
              resumo={
                <p className="max-w-[68ch] in-[.painel-leitura]:max-w-none text-muted-foreground text-sm">
                  {modo === "extracao"
                    ? "Dados gerais, matriz curricular, representação gráfica, ementário, normas citadas e mapa de seções extraídos de forma determinística. Use esta visão para revisar rápido ou verificar erros de leitura."
                    : "Texto convertido do seu arquivo: a formatação do Word (layout, imagens, numeração automática) não aparece. Clique nas marcações coloridas para abrir ou fechar a pendência na listagem ao lado."}
                </p>
              }
              acoes={
                <Segmented
                  rotuloAria="Modo de visualização do PPC"
                  valor={modo}
                  aoMudar={(novo) => {
                    setVisaoManual({ chaveFragmento, modo: novo });
                    // Mantém o fragmento da URL sincronizado para que clicar novamente em "Ver extração"
                    // reabra a aba mesmo depois de alternar manualmente para "Texto do PPC".
                    if (novo === "texto" && ehFragmentoExtracao(fragmento)) {
                      aoAbrirLink(link, "padrao");
                    } else if (novo === "extracao" && !ehFragmentoExtracao(fragmento)) {
                      aoAbrirLink(`${link}#extracao`, "padrao");
                    }
                  }}
                  opcoes={[
                    { valor: "texto", rotulo: "Texto do PPC", icone: <FileTextIcon aria-hidden /> },
                    {
                      valor: "extracao",
                      icone: <TablePropertiesIcon aria-hidden />,
                      rotulo: (
                        <span className="inline-flex items-center gap-1.5">
                          <span>Dados extraídos</span>
                          {temAlertasExtracao ? (
                            <span
                              aria-label="com alertas de leitura"
                              className="block size-1.5 rounded-full bg-grav-conferir"
                            />
                          ) : null}
                        </span>
                      ),
                    },
                  ]}
                />
              }
            />

            {modo === "extracao" ? (
              <Corpo lateral={null}>
                <VisaoExtracaoPpc
                  key={caminho}
                  extracao={doc.extracao}
                  curso={listaAtual?.resultado.curso}
                  secaoFocada={secaoExtracao}
                  aoAbrirLink={aoAbrirLink}
                  aoVerNoTexto={(linha, onde) => {
                    if (onde === "padrao") setVisaoManual({ chaveFragmento, modo: "texto" });
                    aoAbrirLink(`${link}#${fragmentoLinha(linha)}`, onde);
                  }}
                />
              </Corpo>
            ) : (
              <Corpo
                lateral={
                  secoesComIndicador.length > 0 ? (
                    <IndiceSecoes secoes={secoesComIndicador} secaoSelecionada={secaoAtual} aoAbrirLink={aoAbrirLink} />
                  ) : null
                }
              >
                {pontasTransversal.length > 0 ? (
                  <BarraPontasTransversal
                    titulo={tituloTransversal}
                    pontas={pontasTransversal}
                    ancoraAtivaId={atual?.id ?? null}
                    linhaPorAncora={linhaPorAncora}
                    link={link}
                    aoAbrirLink={aoAbrirLink}
                  />
                ) : null}

                {fragmento !== null && !ehFragmentoExtracao(fragmento) && atual === undefined ? (
                  <Alert variant="warning">
                    <AlertTitle>Trecho não encontrado no texto</AlertTitle>
                    <AlertDescription>
                      Não achamos este trecho no texto convertido (ele pode estar numa caixa de texto ou ter mudado na
                      versão corrigida). Abaixo, o documento inteiro.
                    </AlertDescription>
                  </Alert>
                ) : atual !== undefined && atual.tipo === "pendencia" ? (
                  <FaixaTrecho
                    rotulo={marcacaoAtual?.texto != null ? "o trecho apontado" : "a seção apontada"}
                    alvo={atual.id}
                  />
                ) : null}

                <Secao titulo="Texto do PPC">
                  <Documento
                    documento={{ markdown: doc.markdown, ancoras: ancorasComLinha, link }}
                    alvo={atual === undefined ? null : atual.id}
                    aoAbrirLink={aoAbrirLink}
                    rotulo="Texto do PPC em revisão"
                    realce={marcacaoAtual?.texto ?? null}
                    destacarAlvo={atual?.tipo === "linha"}
                    anotacoes={anotacoes}
                    aoClicarAnotacao={(idOuChave) => {
                      const chave = marcacaoPorId.get(idOuChave)?.chave ?? idOuChave;
                      revisao.alternarDoDocumento(lista, chave);
                    }}
                  />
                </Secao>
              </Corpo>
            )}
          </article>
        );
      }}
    </ComCarga>
  );
}
