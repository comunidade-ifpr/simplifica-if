/**
 * O PPC revisado para o painel de leitura: o Markdown que a lista guarda, as seções como âncoras
 * (`secao-<n>`) e, para cada evidência localizada, uma âncora (`p-<chave>` nas locais com 1 evidência,
 * `p-<chave>~<i>` nas transversais ou com 2+ evidências) com a marcação correspondente em `marcacoes`;
 * a pendência sobre a seção inteira (`evidencias` vazia e `secaoAlvo !== null`) ganha uma âncora no título
 * da seção com `texto: null`.
 *
 * A localização é feita a cada leitura, sobre o texto atual da lista: depois de "Importar nova versão do
 * PPC", aponta o arquivo novo (e a evidência cujo trecho sumiu fica sem âncora).
 */
import type {
  DocumentoRevisado,
  ExtracaoPpc,
  MarcacaoPendenciaDocumento,
  PendenciaRevisao,
} from "@simplifica-if/contratos-app/modulos/revisao-ppc";
import { extrairFatosPpc } from "@simplifica-if/kb/fatos/ppc";
import type { Registro } from "@simplifica-if/kb/normas/registro";
import { segmentarPpc } from "@simplifica-if/kb/ppcs/secoes";
import { localizadorDeLinhas } from "@simplifica-if/ppc/localizar-trecho";
import { extracaoDoPpc, secaoDoEmentario } from "@simplifica-if/ppc/revisao-ia/estrutura";
import type { DadosConversaoDocx } from "@simplifica-if/ppc/revisao-previa";
import type { ConsultaVigencia } from "@simplifica-if/ppc/verificadores/vigencia";

type Ancora = DocumentoRevisado["ancoras"][number];

/** O nome do arquivo, sem a pasta (Windows ou POSIX). */
const nomeDoArquivo = (caminho: string) => caminho.split(/[\\/]/).pop() || caminho;

export function documentoRevisado(entrada: {
  readonly arquivo: string;
  readonly markdown: string;
  readonly pendencias: ReadonlyArray<{ readonly chave: string; readonly pendencia: PendenciaRevisao }>;
  readonly dadosConversao?: DadosConversaoDocx | null;
  readonly baseNormas?: { readonly registro: Registro; readonly vigencia: ConsultaVigencia } | null;
  /** Extração estática já calculada para este `(lista, sha256, dataBase)` — evita repetir `extrairCitacoes` e `dados_conversao`. */
  readonly extracaoPronta?: ExtracaoPpc | undefined;
}): DocumentoRevisado {
  // A taxonomia do técnico, como na pré-conferência (`prepararPpc`).
  const secoes = segmentarPpc(entrada.markdown, "tecnico");
  const localizar = localizadorDeLinhas(entrada.markdown, secoes);
  // A seção que uma pendência julga inteira é a do ementário, achada pela linha (outra seção pode ter o
  // mesmo título).
  const ementario = secaoDoEmentario(entrada.markdown, secoes);
  const ancoras: Ancora[] = secoes.map((s, i) => ({
    id: `secao-${i + 1}`,
    rotulo: s.titulo,
    tipo: s.tipo,
    pai: null,
    linha_inicio: s.linhaInicio,
    linha_fim: Math.max(s.linhaInicio, s.linhaFim),
    revogado: false,
  }));
  const marcacoes: MarcacaoPendenciaDocumento[] = [];
  for (const { chave, pendencia } of entrada.pendencias) {
    if (pendencia.evidencias.length === 0) {
      if (pendencia.secaoAlvo === null) continue;
      // A pendência sobre a seção inteira abre no título dela, sem trecho para destacar.
      const secao =
        ementario !== null && pendencia.secaoAlvo === ementario.titulo
          ? ementario
          : secoes.find((s) => s.titulo === pendencia.secaoAlvo);
      if (secao !== undefined) {
        const id = `p-${chave}`;
        ancoras.push({
          id,
          rotulo: pendencia.tituloFicha,
          tipo: "pendencia",
          pai: null,
          linha_inicio: secao.linhaInicio,
          linha_fim: secao.linhaInicio,
          revogado: false,
        });
        marcacoes.push({
          id,
          chave,
          texto: null,
          escopo: pendencia.escopo,
          secao: pendencia.secaoAlvo,
          indice: 0,
          total: 1,
        });
      }
      continue;
    }
    const localizadas: Array<{
      readonly ev: PendenciaRevisao["evidencias"][number];
      readonly indiceOriginal: number;
      readonly linhas: { readonly inicio: number; readonly fim: number };
    }> = [];
    pendencia.evidencias.forEach((ev, indiceOriginal) => {
      const linhas = localizar(ev.trecho, ev.secao);
      if (linhas !== null) localizadas.push({ ev, indiceOriginal, linhas });
    });
    if (localizadas.length === 0) continue;
    const total = localizadas.length;
    const usaIndice = pendencia.escopo === "transversal" || pendencia.evidencias.length > 1;
    localizadas.forEach(({ ev, indiceOriginal, linhas }, indice) => {
      const id = usaIndice ? `p-${chave}~${indiceOriginal}` : `p-${chave}`;
      ancoras.push({
        id,
        rotulo: pendencia.tituloFicha,
        tipo: "pendencia",
        pai: null,
        linha_inicio: linhas.inicio,
        linha_fim: linhas.fim,
        revogado: false,
      });
      marcacoes.push({
        id,
        chave,
        texto: ev.trecho,
        escopo: pendencia.escopo,
        secao: ev.secao,
        indice,
        total,
      });
    });
  }
  let extracao = entrada.extracaoPronta;
  if (extracao === undefined) {
    const fatos = extrairFatosPpc(
      entrada.markdown,
      secoes.map((s) => ({ tipo: s.tipo, linha_inicio: s.linhaInicio, linha_fim: s.linhaFim })),
    );
    extracao = extracaoDoPpc(
      entrada.markdown,
      secoes,
      fatos.map((f) => ({
        fato: f.fato,
        valor: f.valor,
        unidade: f.unidade,
        linha: f.linha,
        trechoFonte: f.trecho_fonte,
        regra: f.regra,
        alternativas: f.alternativas,
      })),
      {
        matrizEstruturada: entrada.dadosConversao?.matriz ?? null,
        representacaoGrafica: entrada.dadosConversao?.representacaoGrafica ?? null,
        baseNormas: entrada.baseNormas ?? null,
      },
    );
  }
  ancoras.sort((a, b) => a.linha_inicio - b.linha_inicio);
  return {
    titulo: nomeDoArquivo(entrada.arquivo),
    markdown: entrada.markdown,
    ancoras,
    marcacoes,
    extracao,
  };
}
