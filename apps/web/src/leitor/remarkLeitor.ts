/**
 * Plugins `remark` do leitor (M1.6), sobre a árvore mdast, antes de virar HTML. O leitor usa
 * `skipHtml`, e o HTML cru do arquivo some; dois casos de HTML na base têm sentido e não podem sumir:
 *
 * - `remarkMarcadores`: o marcador `<!-- redacao-nao-vigente -->` do padrão das normas
 *   (`packages/kb/src/normas/estrutura.ts`), que o `kb` já tira dos dispositivos. O trecho entre a
 *   abertura e o fechamento vira um bloco esmaecido com o rótulo ("Redação anterior, não vigente"),
 *   para a redação alterada não se ler como a vigente;
 * - `remarkQuebras`: o `<br>` dos PPCs convertidos (131 mil, 73 mil entre letras), que sem isso colaria
 *   palavras ("Logísticae Produção"), vira quebra de linha do Markdown.
 *
 * E `remarkSemRepetir`, só na apresentação: o começo do texto da norma que repete o cabeçalho da página.
 *
 * Os nós novos são do próprio mdast (com `data.hName`), sem HTML cru.
 */

/** O pedaço da árvore mdast que os plugins usam. */
interface NoMd {
  type: string;
  value?: string;
  children?: Array<NoMd>;
  data?: { hName?: string; hProperties?: Record<string, unknown> };
  position?: { start: { line: number }; end: { line: number } };
}

export const MARCADORES = {
  "redacao-nao-vigente": "Redação anterior, não vigente",
} as const;
type Marcador = keyof typeof MARCADORES;

const RE_ABRE = /^<!--\s*(redacao-nao-vigente)\b[^>]*-->$/;
const RE_FECHA = /^<!--\s*\/(redacao-nao-vigente)\s*-->$/;

const marcadorQueAbre = (no: NoMd): Marcador | undefined =>
  no.type === "html" ? (RE_ABRE.exec((no.value ?? "").trim())?.[1] as Marcador | undefined) : undefined;
const fecha = (no: NoMd, marcador: Marcador): boolean =>
  no.type === "html" && RE_FECHA.exec((no.value ?? "").trim())?.[1] === marcador;

function regiao(marcador: Marcador, conteudo: Array<NoMd>): NoMd {
  return {
    type: "regiaoMarcada",
    data: {
      hName: "div",
      hProperties: { className: ["regiao-marcada", `regiao-${marcador}`], dataMarcador: marcador },
    },
    children: [
      {
        type: "paragraph",
        data: { hProperties: { className: ["rotulo-regiao"] } },
        children: [{ type: "text", value: MARCADORES[marcador] }],
      },
      ...conteudo,
    ],
  };
}

/** Agrupa, em cada nível da árvore, o que fica entre a abertura e o fechamento de um marcador. */
export function agruparMarcadores(no: NoMd): void {
  if (no.children === undefined) return;
  const filhos: Array<NoMd> = [];
  for (let i = 0; i < no.children.length; i += 1) {
    const filho = no.children[i]!;
    const marcador = marcadorQueAbre(filho);
    if (marcador !== undefined) {
      const fim = no.children.findIndex((outro, j) => j > i && fecha(outro, marcador));
      if (fim !== -1) {
        const conteudo = no.children.slice(i + 1, fim);
        for (const parte of conteudo) agruparMarcadores(parte);
        filhos.push(regiao(marcador, conteudo));
        i = fim;
        continue;
      }
    }
    agruparMarcadores(filho);
    filhos.push(filho);
  }
  no.children = filhos;
}

export function remarkMarcadores() {
  return (arvore: object): void => agruparMarcadores(arvore as NoMd);
}

const RE_BR = /^<br\s*\/?>$/i;

/** Troca cada nó HTML que é só `<br>`, `<br/>` ou `<br />` por uma quebra de linha. */
export function trocarQuebras(no: NoMd): void {
  if (no.children === undefined) return;
  no.children = no.children.map((filho) => {
    if (filho.type === "html" && RE_BR.test((filho.value ?? "").trim())) return { type: "break" };
    trocarQuebras(filho);
    return filho;
  });
}

export function remarkQuebras() {
  return (arvore: object): void => trocarQuebras(arvore as NoMd);
}

/** O que o cabeçalho da página da norma já mostra: o título e a ementa (do front matter). */
export interface NoCabecalho {
  readonly titulo: string;
  readonly ementa: string | null;
}

/**
 * O texto para comparar: sem espaço a mais e sem o ponto final. Acento, caixa e o resto da pontuação contam:
 * "Dispõe sôbre" (Decreto-Lei nº 1.044/1969) e "Trabalho" (Res. CONSUP/IFPR nº 159/2023) são a grafia
 * oficial, diferente da do cabeçalho, e ficam no texto.
 */
const comparavel = (texto: string): string =>
  texto.normalize("NFC").replace(/\s+/gu, " ").trim().replace(/\.$/u, "").trimEnd();

/** O texto do nó, sem a marcação; a quebra de linha e a divisa entre parágrafos de uma citação viram espaço. */
const textoDe = (no: NoMd): string => {
  if (no.type === "html") return "";
  if (no.type === "break") return " ";
  return no.value ?? (no.children ?? []).map(textoDe).join(no.type === "blockquote" ? " " : "");
};

/**
 * Tira do começo do texto o que o cabeçalho já mostra: o cabeçalho de título igual ao título da página e,
 * logo depois, a ementa igual à do cabeçalho (em citação, `> …`, ou parágrafo, `**…**`), como as normas da
 * base começam. "Igual" é o mesmo texto salvo espaços, marcação e ponto final (`comparavel`): a ementa
 * oficial com outra grafia, ou que diz mais, fica. Nó com âncora em alguma das suas linhas (dispositivo,
 * item do sumário, `ancorada`) nunca sai. Só a apresentação muda: o arquivo, as linhas e as âncoras do resto
 * do texto ficam como estão.
 */
function tirarRepetidos(arvore: NoMd, noCabecalho: NoCabecalho, ancorada: (linha: number) => boolean): void {
  const filhos = arvore.children;
  if (filhos === undefined) return;
  const livre = (no: NoMd | undefined): no is NoMd => {
    if (no?.position === undefined) return false;
    for (let linha = no.position.start.line; linha <= no.position.end.line; linha += 1) {
      if (ancorada(linha)) return false;
    }
    return true;
  };
  const igual = (no: NoMd, doCabecalho: string): boolean => {
    const alvo = comparavel(doCabecalho);
    return alvo !== "" && comparavel(textoDe(no)) === alvo;
  };
  const fora = new Set<NoMd>();
  let i = filhos.findIndex((f) => f.type !== "html");
  let no = filhos[i];
  if (livre(no) && no.type === "heading" && igual(no, noCabecalho.titulo)) {
    fora.add(no);
    i = filhos.findIndex((f, j) => j > i && f.type !== "html");
    no = filhos[i];
  }
  if (
    noCabecalho.ementa !== null &&
    livre(no) &&
    (no.type === "blockquote" || no.type === "paragraph") &&
    igual(no, noCabecalho.ementa)
  ) {
    fora.add(no);
  }
  if (fora.size > 0) arvore.children = filhos.filter((f) => !fora.has(f));
}

/**
 * O plugin (`remarkPlugins: [[remarkSemRepetir, opcoes]]`), só no primeiro bloco do texto. `deslocamento`
 * leva a linha do bloco à do arquivo, a das âncoras (`ancorasPorLinha`).
 */
export function remarkSemRepetir(opcoes: {
  readonly noCabecalho: NoCabecalho;
  readonly ancoras: ReadonlyMap<number, ReadonlyArray<string>>;
  readonly deslocamento: number;
}) {
  return (arvore: object): void =>
    tirarRepetidos(arvore as NoMd, opcoes.noCabecalho, (linha) => opcoes.ancoras.has(linha + opcoes.deslocamento));
}
