/**
 * Representação gráfica do processo formativo: a seção do PPC que traz o fluxograma do curso.
 *
 * A imagem embutida é copiada do pacote como está. O fluxograma desenhado com formas do Word
 * (o caso comum nos PPCs) não é renderizado: isso exigiria o Word ou outro
 * renderizador instalado, e o app não pode depender deles. Em vez da figura, o `PPC.md` recebe um aviso para a revisão.
 */
import { escape, search } from "@simplifica-if/kb/primitivas/regex";
import { aparar } from "@simplifica-if/kb/texto";
import type { Elemento, Figura } from "@simplifica-if/docx/elementos";
import type { FiguraOoxml } from "@simplifica-if/docx/modelo";
import type { PacoteOoxml } from "@simplifica-if/docx/pacote";
import { type Secao, tituloCompleto } from "./secoes.ts";

const r = String.raw;

const PADROES_DA_SECAO = [
  r`representa[çc][ãa]o\s+gr[áa]fica`,
  r`fluxograma`,
  r`diagrama\s+do\s+(curso|processo)`,
  r`organiza[çc][ãa]o\s+visual`,
];

/** Padrão secundário: usado apenas se nenhum dos padrões principais aparecer no documento. */
const PADROES_SECUNDARIOS = [r`itiner[áa]rio\s+formativo`];

/** Formatos que um navegador e um modelo de linguagem abrem como imagem. */
const MIME_DE_IMAGEM: Readonly<Record<string, string>> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  bmp: "image/bmp",
  webp: "image/webp",
};
const EXTENSOES_DE_IMAGEM = new Set(Object.keys(MIME_DE_IMAGEM));

/** Teto em bytes para embutir a imagem da representação gráfica como data URL na revisão local. */
export const LIMITE_BYTES_PREVIA_FIGURA = 1_500_000;

export type MetodoDeExtracao =
  /** Imagem embutida, copiada do pacote. */
  | "bitmap"
  /** Arquivo vetorial embutido (EMF ou WMF), copiado como está; não é exibível. */
  | "vetorial_arquivo_cru"
  /** Desenho feito com formas do Word: nada a copiar. */
  | "vetorial_nao_renderizada"
  /** A seção não tem figura que a conversão reconheça. */
  | "figura_nao_localizada"
  /** A seção aponta para uma imagem que não está no pacote. */
  | "falha_imagem_ausente";

export type RepresentacaoGrafica = {
  /** Título completo da seção. */
  secao: string;
  temBitmap: boolean;
  temDesenhosVetoriais: boolean;
  metodo: MetodoDeExtracao;
  /** Texto alternativo da imagem no Word, quando preenchido. */
  textoAlternativo?: string;
  /** Arquivo a gravar, com o caminho relativo à pasta de saída. */
  arquivo: { caminho: string; bytes: Uint8Array } | null;
  /** Bloco de Markdown a inserir depois do título da seção: a imagem ou o aviso. */
  bloco: string;
};

/** Versão serializável da representação gráfica para persistir na revisão e exibir na interface. */
export type RepresentacaoGraficaResumo = {
  readonly secao: string;
  readonly metodo: MetodoDeExtracao;
  readonly temBitmap: boolean;
  readonly temDesenhosVetoriais: boolean;
  readonly extensao: string | null;
  readonly tamanhoBytes: number | null;
  readonly textoAlternativo: string;
  /** Data URL (`data:image/…;base64,…`) quando é bitmap exibível dentro do teto seguro. */
  readonly dataUrl: string | null;
  /** Verdadeiro quando o bitmap passou do teto de prévia e ficou só com os metadados. */
  readonly imagemOmitidaPorTamanho: boolean;
};

/** Constrói o resumo serializável (com data URL segura quando é bitmap até `LIMITE_BYTES_PREVIA_FIGURA`). */
export function resumoRepresentacaoGrafica(grafica: RepresentacaoGrafica | null): RepresentacaoGraficaResumo | null {
  if (grafica === null) return null;
  const extensao = grafica.arquivo
    ? (/\.([A-Za-z0-9]+)$/.exec(grafica.arquivo.caminho)?.[1]?.toLowerCase() ?? null)
    : null;
  const tamanhoBytes = grafica.arquivo ? grafica.arquivo.bytes.byteLength : null;
  const mime = extensao !== null ? (MIME_DE_IMAGEM[extensao] ?? null) : null;
  const cabeNaPrevia =
    grafica.metodo === "bitmap" &&
    grafica.arquivo !== null &&
    mime !== null &&
    grafica.arquivo.bytes.byteLength <= LIMITE_BYTES_PREVIA_FIGURA;
  return {
    secao: grafica.secao,
    metodo: grafica.metodo,
    temBitmap: grafica.temBitmap,
    temDesenhosVetoriais: grafica.temDesenhosVetoriais,
    extensao,
    tamanhoBytes,
    textoAlternativo: grafica.textoAlternativo ?? "",
    dataUrl: cabeNaPrevia ? `data:${mime};base64,${Buffer.from(grafica.arquivo!.bytes).toString("base64")}` : null,
    imagemOmitidaPorTamanho:
      grafica.metodo === "bitmap" &&
      grafica.arquivo !== null &&
      grafica.arquivo.bytes.byteLength > LIMITE_BYTES_PREVIA_FIGURA,
  };
}

function procurarPorPadroes(secoes: Secao[], padroes: readonly string[]): Secao | null {
  for (const secao of secoes) {
    const titulos = [secao.titulo, tituloCompleto(secao)];
    if (padroes.some((padrao) => titulos.some((titulo) => search(padrao, titulo, { ignoreCase: true })))) return secao;
    const achada = procurarPorPadroes(secao.subsecoes, padroes);
    if (achada) return achada;
  }
  return null;
}

/** Figuras diretas nos elementos da seção (parágrafos e células de tabela). */
function figurasDosElementos(elementos: readonly Elemento[]): FiguraOoxml[] {
  const saida: FiguraOoxml[] = [];
  for (const elemento of elementos) {
    if (elemento.tipo === "figura") saida.push((elemento as Figura).figura);
    else if (elemento.tipo === "tabela" && elemento.figuras?.length) saida.push(...elemento.figuras);
  }
  return saida;
}

const aviso = (texto: string) => `**Aviso da conversão:** ${texto}`;

/** Localiza a seção da representação gráfica e resolve o que fazer com a figura dela. */
export function resolverRepresentacaoGrafica(secoes: Secao[], pacote: PacoteOoxml): RepresentacaoGrafica | null {
  const primaria = procurarPorPadroes(secoes, PADROES_DA_SECAO);
  const secao = primaria ?? procurarPorPadroes(secoes, PADROES_SECUNDARIOS);
  if (!secao) return null;
  // Figuras da própria seção (parágrafos ou quadros/tabelas); só cai nas subseções diretas se nada apareceu aqui.
  const diretas = figurasDosElementos(secao.elementos);
  const figuras = diretas.length > 0 ? diretas : secao.subsecoes.flatMap((sub) => figurasDosElementos(sub.elementos));
  // Seção encontrada apenas por padrão secundário ("Itinerário Formativo") só vale quando realmente traz figura:
  // evita injetar aviso de figura ausente numa seção puramente textual.
  if (primaria === null && figuras.length === 0) return null;
  const imagens = figuras.filter((figura) => figura.tipo === "imagem");
  const formas = figuras.filter((figura) => figura.tipo === "forma");
  const primeiraImagemComParte = imagens.find((imagem) => imagem.parte) ?? null;
  const base = {
    secao: tituloCompleto(secao),
    temBitmap: imagens.length > 0,
    // Sem figura nenhuma, presume-se um desenho que a leitura não alcançou.
    temDesenhosVetoriais: formas.length > 0 || figuras.length === 0,
    ...(primeiraImagemComParte?.textoAlternativo ? { textoAlternativo: primeiraImagemComParte.textoAlternativo } : {}),
  };

  const parte = primeiraImagemComParte?.parte ?? null;
  if (parte) {
    const bytes = pacote.binario(parte.replace(/^\/+/, ""));
    const extensao = /\.([A-Za-z0-9]+)$/.exec(parte)?.[1]?.toLowerCase() ?? "";
    if (!bytes) {
      return {
        ...base,
        metodo: "falha_imagem_ausente",
        arquivo: null,
        bloco: aviso(
          "a imagem desta seção não está no arquivo do PPC. Consulte a representação gráfica no documento original.",
        ),
      };
    }
    if (EXTENSOES_DE_IMAGEM.has(extensao)) {
      const caminho = `imagens/representacao_grafica.${extensao}`;
      return {
        ...base,
        metodo: "bitmap",
        arquivo: { caminho, bytes },
        bloco: `![Representação Gráfica do Processo Formativo](${caminho})`,
      };
    }
    const caminho = `imagens/representacao_grafica.${extensao || "bin"}`;
    return {
      ...base,
      metodo: "vetorial_arquivo_cru",
      arquivo: { caminho, bytes },
      bloco: aviso(
        `a figura desta seção está num formato vetorial (${extensao.toUpperCase() || "desconhecido"}) que não é exibido aqui. ` +
          `O arquivo foi salvo em ${caminho}; consulte a representação gráfica no documento original.`,
      ),
    };
  }
  if (imagens.length) {
    return {
      ...base,
      metodo: "falha_imagem_ausente",
      arquivo: null,
      bloco: aviso(
        "a imagem desta seção não está no arquivo do PPC. Consulte a representação gráfica no documento original.",
      ),
    };
  }
  if (formas.length) {
    return {
      ...base,
      metodo: "vetorial_nao_renderizada",
      arquivo: null,
      bloco: aviso(
        "a figura desta seção foi desenhada com formas do Word (desenho vetorial) e não foi convertida em imagem. " +
          "Consulte a representação gráfica no documento original.",
      ),
    };
  }
  return {
    ...base,
    metodo: "figura_nao_localizada",
    arquivo: null,
    bloco: aviso(
      "a conversão não encontrou figura nesta seção. Se o PPC traz a representação gráfica em outro formato " +
        "(caixa de texto, objeto incorporado ou tabela), consulte o documento original.",
    ),
  };
}

/**
 * Insere o bloco (imagem ou aviso) depois do título da seção no Markdown, entre linhas em branco.
 * Procura primeiro o título exato da seção resolvida (`grafica.secao`) e só recorre aos padrões se
 * o título exato não aparecer no Markdown — assim "Itinerário Formativo" nunca rouba o bloco de
 * "Representação Gráfica" quando ambas existem.
 */
export function inserirBlocoNaSecao(markdown: string, grafica: RepresentacaoGrafica): string {
  if (markdown.includes(grafica.bloco)) return markdown;
  const gruposDePadroes: readonly (readonly string[])[] = [
    [escape(grafica.secao)],
    PADROES_DA_SECAO,
    PADROES_SECUNDARIOS,
  ];
  const linhas = markdown.split("\n");
  for (const padroes of gruposDePadroes) {
    for (const [indice, linha] of linhas.entries()) {
      if (!linha.startsWith("#") || !padroes.some((padrao) => search(padrao, linha, { ignoreCase: true }))) continue;
      let posicao = indice + 1;
      while (posicao < linhas.length && !aparar(linhas[posicao]!)) posicao += 1;
      linhas.splice(posicao, 0, `\n${grafica.bloco}\n`);
      return linhas.join("\n");
    }
  }
  return markdown;
}
