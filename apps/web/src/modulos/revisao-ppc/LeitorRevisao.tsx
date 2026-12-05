/**
 * Os links `ifpr://revisao-ppc/…` do módulo, que a composição registra (`linksDeModulo.ts`) e o
 * `Leitor.tsx` do núcleo despacha pelo tipo: o PPC em revisão (`<lista>/<versão>`) e a ficha de um
 * critério (`<lista>/criterio/<ID>`, `LeitorCriterio.tsx`).
 */
import { Alert, AlertDescription, AlertTitle } from "../../components/ui/alert.tsx";
import { useApi } from "../../contexto.tsx";
import { useCarga } from "../../leitor/carga.ts";
import { type AnotacaoLinha, Documento } from "../../leitor/Documento.tsx";
import { IndiceSecoes } from "../../leitor/IndiceSecoes.tsx";
import { Cabecalho, ComCarga, Corpo, FaixaTrecho, Secao } from "../../leitor/pecas.tsx";
import type { LinkDeModulo } from "../../leitor/linksDeModulo.ts";
import type { AoAbrirLink } from "../../painel/abrirLink.ts";
import { useRevisao } from "./contexto.ts";
import { LeitorCriterio } from "./LeitorCriterio.tsx";
import { criterioDoCaminho, gravidadeDe, pendente, temFichaDeCriterio, TIPO_LINK } from "./lista.ts";

/**
 * O PPC que a pessoa está revisando (`ifpr://revisao-ppc/<lista>/<versão>#p-<chave>`): o texto convertido do
 * `.docx`, guardado na lista, rolado e destacado no trecho da pendência. Não é a base: não tem citação
 * nem ficha do curso, e o aviso lembra que a formatação do Word não aparece.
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
  return (
    <ComCarga carga={documento} titulo="Não foi possível ler o PPC revisado">
      {(doc) => {
        const atual = fragmento === null ? undefined : doc.ancoras.find((a) => a.id === fragmento);
        const secoes = doc.ancoras.filter((a) => a.tipo !== "pendencia");
        const pendenciasPorChave =
          listaAtual === undefined ? undefined : new Map(listaAtual.pendencias.map((v) => [v.chave, v] as const));
        const anotacoes: AnotacaoLinha[] = [];
        for (const a of doc.ancoras) {
          if (a.tipo !== "pendencia" || !a.id.startsWith("p-")) continue;
          const chave = a.id.slice(2);
          const viva = pendenciasPorChave?.get(chave);
          if (viva !== undefined && viva.situacao === "contestada_aceita") continue;
          const grav = viva === undefined ? "conferir" : gravidadeDe(viva.pendencia);
          const feita = viva?.situacao === "resolvida";
          const tom: AnotacaoLinha["tom"] = feita ? "ok" : grav;
          const titulo = viva?.pendencia.titulo ?? a.rotulo;
          const ficha = viva?.pendencia.ficha;
          const etiqueta = ficha === undefined ? undefined : temFichaDeCriterio(ficha) ? ficha : "Triagem";
          const prefixo = feita ? "Feito" : grav === "corrigir" ? "Corrigir" : "Conferir";
          const rotulo =
            etiqueta === undefined
              ? `${prefixo} · ${titulo} (clique para abrir ou fechar na listagem)`
              : `${etiqueta} · ${prefixo} · ${titulo} (clique para abrir ou fechar na listagem)`;
          anotacoes.push({
            id: chave,
            linhaInicio: a.linha_inicio,
            linhaFim: a.linha_fim,
            ...(etiqueta === undefined ? {} : { etiqueta }),
            rotulo,
            tom,
            ativa: aberta === chave,
          });
        }
        const secaoAtual =
          atual === undefined
            ? null
            : atual.tipo !== "pendencia"
              ? atual.id
              : (secoes.find((s) => atual.linha_inicio >= s.linha_inicio && atual.linha_inicio <= s.linha_fim)?.id ??
                secoes.findLast((s) => s.linha_inicio <= atual.linha_inicio)?.id ??
                null);
        const secoesComIndicador = secoes.map((s) => {
          const daSecao = anotacoes.filter((an) => an.linhaInicio >= s.linha_inicio && an.linhaInicio <= s.linha_fim);
          const abertasSecao = daSecao.filter((an) => {
            const v = pendenciasPorChave?.get(an.id);
            return v === undefined ? an.tom !== "ok" : pendente(v);
          });
          const indicador =
            abertasSecao.length === 0
              ? undefined
              : {
                  quantidade: abertasSecao.length,
                  tom: abertasSecao.some((an) => an.tom === "corrigir") ? ("corrigir" as const) : ("conferir" as const),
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
                  Texto convertido do seu arquivo: a formatação do Word (layout, imagens, numeração automática) não
                  aparece. Clique nas marcações coloridas para abrir ou fechar a pendência na listagem ao lado.
                </p>
              }
            />

            <Corpo
              lateral={
                secoesComIndicador.length > 0 ? (
                  <IndiceSecoes secoes={secoesComIndicador} secaoSelecionada={secaoAtual} aoAbrirLink={aoAbrirLink} />
                ) : null
              }
            >
              {fragmento !== null && atual === undefined ? (
                <Alert variant="warning">
                  <AlertTitle>Trecho não encontrado no texto</AlertTitle>
                  <AlertDescription>
                    Não achamos este trecho no texto convertido (ele pode estar numa caixa de texto ou ter mudado na
                    versão corrigida). Abaixo, o documento inteiro.
                  </AlertDescription>
                </Alert>
              ) : atual !== undefined ? (
                <FaixaTrecho
                  rotulo={
                    atual.tipo !== "pendencia"
                      ? atual.rotulo
                      : doc.trechos.some((t) => t.id === atual.id)
                        ? "o trecho apontado"
                        : "a seção apontada"
                  }
                  alvo={atual.id}
                />
              ) : null}

              <Secao titulo="Texto do PPC">
                <Documento
                  documento={{ markdown: doc.markdown, ancoras: doc.ancoras, link }}
                  alvo={atual === undefined ? null : atual.id}
                  aoAbrirLink={aoAbrirLink}
                  rotulo="Texto do PPC em revisão"
                  realce={doc.trechos.find((t) => t.id === atual?.id)?.texto ?? null}
                  anotacoes={anotacoes}
                  aoClicarAnotacao={(chave) => revisao.alternarDoDocumento(lista, chave)}
                />
              </Secao>
            </Corpo>
          </article>
        );
      }}
    </ComCarga>
  );
}
