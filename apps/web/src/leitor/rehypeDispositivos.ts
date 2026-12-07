/**
 * O plugin `rehype` do leitor (M1.6, decisão de 16/11/2026): sobre a árvore HTML que o `react-markdown`
 * gera do Markdown da base, põe o `id` de cada dispositivo ou seção (`art28-xviii`, `avaliacao-1`) no
 * primeiro elemento de bloco que começa na linha da âncora e envolve o trecho citado em `<mark>`.
 *
 * O casamento é pela linha: a árvore do `remark` guarda a posição de cada nó, e o `kb` grava as linhas
 * de cada dispositivo (`packages/kb/src/normas/estrutura.ts`) e de cada seção do índice do PPC, sobre o
 * mesmo arquivo. O documento chega com o front matter em branco, então as linhas batem; quando ele é
 * renderizado em blocos (`blocos.ts`), o `deslocamento` leva a linha do bloco à do arquivo.
 *
 * Só mexe em propriedades e acrescenta elementos `mark` e `span`: nenhum HTML cru entra (o PPC é
 * entrada não confiável; o leitor não usa `rehype-raw` nem `innerHTML`).
 */

/** O pedaço da árvore hast que o plugin usa. */
interface NoHast {
  type: string;
  tagName?: string;
  properties?: Record<string, unknown>;
  children?: Array<NoHast>;
  value?: string;
  position?: { start: { line: number }; end: { line: number } };
}

/** Anotação clicável numa linha do documento (ex.: pendência da revisão no PPC em Markdown). */
export interface AnotacaoLinha {
  readonly id: string;
  /** Identificador lógico da pendência quando várias marcações apontam a mesma (ex.: pontas transversais). */
  readonly chave?: string;
  readonly linhaInicio: number;
  readonly linhaFim: number;
  /** Texto curto exibido junto ao trecho destacado (ex.: código da ficha "concepcao-ept"). */
  readonly etiqueta?: string;
  readonly rotulo: string;
  readonly tom: "corrigir" | "conferir" | "ok";
  readonly ativa: boolean;
}

export interface OpcoesDispositivos {
  /** Os IDs das âncoras pela linha do arquivo em que começam (`ancorasPorLinha`). */
  readonly ancoras: ReadonlyMap<number, ReadonlyArray<string>>;
  /** As linhas do trecho a destacar, inclusivas; `null` sem destaque. */
  readonly destaque: { readonly inicio: number; readonly fim: number } | null;
  /** O que somar às linhas da árvore para chegar às do arquivo: a linha inicial do bloco menos 1. */
  readonly deslocamento: number;
  /** A última linha do bloco no arquivo (padrão: a última da árvore). */
  readonly linhaFinal?: number;
  /** As linhas dos cabeçalhos de divisão (Título, Capítulo, Seção e o nome delas): ganham a classe `divisao`. */
  readonly divisoes?: ReadonlySet<number>;
  /** O que vai antes de cada `id` (o da instância do leitor, `instancia.ts`); padrão: nada. */
  readonly prefixo?: string;
  /** Anotações clicáveis por linha de início (marcadas no bloco e com pinos inline clicáveis). */
  readonly anotacoes?: ReadonlyMap<number, ReadonlyArray<AnotacaoLinha>>;
}

/** As âncoras agrupadas pela linha de início. */
export function ancorasPorLinha(
  ancoras: ReadonlyArray<{ readonly id: string; readonly linha_inicio: number }>,
): ReadonlyMap<number, ReadonlyArray<string>> {
  const mapa = new Map<number, string[]>();
  for (const a of ancoras) {
    const lista = mapa.get(a.linha_inicio);
    if (lista) lista.push(a.id);
    else mapa.set(a.linha_inicio, [a.id]);
  }
  return mapa;
}

/** Elementos que recebem o `id` de uma âncora (o primeiro, em pré-ordem, que começa na linha). */
const RECEBEM_ID = new Set(["p", "li", "h1", "h2", "h3", "h4", "h5", "h6", "blockquote", "tr", "pre"]);
/** Elementos cujo conteúdo inteiro se destaca. */
const FOLHAS = new Set(["p", "h1", "h2", "h3", "h4", "h5", "h6", "td", "th"]);
/** Elementos de bloco: dentro de um item de lista, o que não é bloco se destaca junto. */
const BLOCOS = new Set([
  "p",
  "ul",
  "ol",
  "li",
  "blockquote",
  "pre",
  "table",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "hr",
  "div",
  "section",
]);

const ROTULO_NOTAS = "footnote-label";

/** O plugin (`rehypePlugins: [[rehypeDispositivos, opcoes]]`). */
export function rehypeDispositivos(opcoes: OpcoesDispositivos) {
  return (arvore: object): void => aplicar(arvore as NoHast, opcoes);
}

const temClasse = (no: NoHast, classe: string): boolean => {
  const classes = no.properties?.["className"];
  return Array.isArray(classes) && classes.includes(classe);
};

/** O texto oculto que anuncia, a quem usa leitor de tela, onde começa o trecho destacado. */
const anuncio = (): NoHast => ({
  type: "element",
  tagName: "span",
  properties: { className: ["sr-only"] },
  children: [{ type: "text", value: "Trecho citado: " }],
});

/** Aplica o plugin numa árvore hast (exportado para os testes). */
export function aplicar(arvore: NoHast, opcoes: OpcoesDispositivos): void {
  const prefixo = opcoes.prefixo ?? "";
  const ancoraVazia = (id: string): NoHast => ({
    type: "element",
    tagName: "span",
    properties: { id: `${prefixo}${id}` },
    children: [],
  });
  const usadas = new Set<number>();
  const linha = (no: NoHast) => (no.position ? no.position.start.line + opcoes.deslocamento : undefined);
  const destacada = (no: NoHast) => {
    const l = linha(no);
    return opcoes.destaque !== null && l !== undefined && l >= opcoes.destaque.inicio && l <= opcoes.destaque.fim;
  };
  const linhaFinal = (no: NoHast) => (no.position ? no.position.end.line + opcoes.deslocamento : undefined);
  const noTrecho = (inicio: number, fim: number) =>
    opcoes.destaque !== null && inicio <= opcoes.destaque.fim && fim >= opcoes.destaque.inicio;
  // O elemento começa antes do trecho e o alcança: o parágrafo do `.docx` convertido que junta vários
  // parágrafos do Word separados por uma quebra só, com o trecho numa linha do meio.
  const alcanca = (no: NoHast) => {
    const inicio = linha(no);
    const fim = linhaFinal(no);
    return (
      opcoes.destaque !== null &&
      inicio !== undefined &&
      fim !== undefined &&
      inicio < opcoes.destaque.inicio &&
      fim >= opcoes.destaque.inicio
    );
  };
  /** Os filhos de um elemento que só em parte está no trecho: o `<mark>` só nas linhas do trecho. */
  const marcarLinhas = (filhos: Array<NoHast>): Array<NoHast> => {
    const pedacos: Array<{ readonly no: NoHast; readonly dentro: boolean }> = [];
    let anterior = false;
    for (const filho of filhos) {
      const inicio = linha(filho);
      if (filho.type === "text" && inicio !== undefined) {
        (filho.value ?? "").split("\n").forEach((parte, k) => {
          const dentro = noTrecho(inicio + k, inicio + k);
          // a quebra entre duas linhas do trecho fica dentro do `<mark>`
          if (k > 0) pedacos.push({ no: { type: "text", value: "\n" }, dentro: anterior && dentro });
          if (parte !== "") pedacos.push({ no: { type: "text", value: parte }, dentro });
          anterior = dentro;
        });
      } else {
        // sem posição (a quebra que o `remarkQuebras` cria), o nó segue o vizinho de antes
        anterior = inicio === undefined ? anterior : noTrecho(inicio, linhaFinal(filho) ?? inicio);
        pedacos.push({ no: filho, dentro: anterior });
      }
    }
    const novos: Array<NoHast> = [];
    let corrida: Array<NoHast> = [];
    const fechar = () => {
      if (corrida.length > 0) novos.push(marca(corrida));
      corrida = [];
    };
    for (const { no, dentro } of pedacos) {
      if (dentro) corrida.push(no);
      else {
        fechar();
        novos.push(no);
      }
    }
    fechar();
    return novos;
  };
  /** Os elementos com linha, em pré-ordem: onde cair a âncora que não achou elemento na linha dela. */
  const candidatos: Array<{ readonly linha: number; readonly no: NoHast }> = [];
  // o anúncio vai no primeiro destaque do bloco em que o trecho começa
  const inicioDoBloco = opcoes.deslocamento + 1;
  const fimDoBloco =
    opcoes.linhaFinal ?? (arvore.position ? arvore.position.end.line + opcoes.deslocamento : inicioDoBloco);
  let anunciar =
    opcoes.destaque !== null && opcoes.destaque.inicio >= inicioDoBloco && opcoes.destaque.inicio <= fimDoBloco;
  const marca = (children: Array<NoHast>): NoHast => {
    const filhos = anunciar ? [anuncio(), ...children] : children;
    anunciar = false;
    return { type: "element", tagName: "mark", properties: { className: ["trecho-citado"] }, children: filhos };
  };

  const visitar = (no: NoHast, dentroDeMarca: boolean): void => {
    if (no.type !== "element" && no.type !== "root") return;
    const tag = no.tagName ?? "";
    // O título das notas de rodapé do GFM tem `id` fixo, fora do `clobberPrefix`.
    if (no.type === "element" && no.properties?.id === ROTULO_NOTAS) {
      no.properties = { ...no.properties, id: `${prefixo}${ROTULO_NOTAS}` };
    }
    const l = linha(no);
    if (no.type === "element" && l !== undefined) candidatos.push({ linha: l, no });
    if (no.type === "element" && l !== undefined && /^h[1-6]$/.test(tag) && opcoes.divisoes?.has(l)) {
      no.properties = { ...no.properties, className: ["divisao"] };
    }
    if (no.type === "element" && l !== undefined && RECEBEM_ID.has(tag) && !usadas.has(l)) {
      const ids = opcoes.ancoras.get(l);
      if (ids !== undefined && ids.length > 0) {
        usadas.add(l);
        no.properties = { ...no.properties, id: `${prefixo}${ids[0]}` };
        // várias âncoras na mesma linha: as outras como marcadores vazios no começo do elemento
        if (ids.length > 1) no.children = [...ids.slice(1).map(ancoraVazia), ...(no.children ?? [])];
      }
    }
    const filhos = no.children ?? [];
    // a redação não vigente (`remarkLeitor.ts`) nunca se destaca como citada
    if (no.type === "element" && temClasse(no, "regiao-marcada")) {
      for (const filho of filhos) visitar(filho, true);
      return;
    }
    if (!dentroDeMarca && no.type === "element" && FOLHAS.has(tag) && alcanca(no)) {
      no.children = marcarLinhas(filhos);
      return;
    }
    if (!dentroDeMarca && no.type === "element" && destacada(no)) {
      if (FOLHAS.has(tag)) {
        no.children = [marca(filhos)];
        return;
      }
      if (tag === "li") {
        // o texto do item (lista compacta) se destaca; as sublistas e parágrafos seguem a própria linha
        const novos: Array<NoHast> = [];
        let corrida: Array<NoHast> = [];
        const fechar = () => {
          if (corrida.some((n) => n.type !== "text" || (n.value ?? "").trim() !== "")) novos.push(marca(corrida));
          else novos.push(...corrida);
          corrida = [];
        };
        for (const filho of filhos) {
          if (filho.type === "element" && BLOCOS.has(filho.tagName ?? "")) {
            fechar();
            visitar(filho, false);
            novos.push(filho);
          } else corrida.push(filho);
        }
        fechar();
        no.children = novos;
        return;
      }
    }
    for (const filho of filhos) visitar(filho, dentroDeMarca);
  };
  visitar(arvore, false);

  // Âncora sem elemento de bloco na linha dela (seção que começa dentro de uma tabela malformada, por
  // exemplo): um marcador vazio no elemento anterior mais próximo, para o link ainda levar até lá.
  for (const [l, ids] of opcoes.ancoras) {
    if (usadas.has(l) || l < inicioDoBloco || l > fimDoBloco) continue;
    let alvo: NoHast | undefined;
    for (const c of candidatos) if (c.linha <= l && (alvo === undefined || c.linha >= linha(alvo)!)) alvo = c.no;
    const destino = alvo ?? arvore;
    destino.children = [...ids.map(ancoraVazia), ...(destino.children ?? [])];
  }

  // Anotações clicáveis (ex.: todas as pendências marcadas diretamente no PPC em Markdown).
  if (opcoes.anotacoes !== undefined && opcoes.anotacoes.size > 0) {
    const porDestino = new Map<NoHast, AnotacaoLinha[]>();
    const blocosCandidatos = candidatos.filter((c) => RECEBEM_ID.has(c.no.tagName ?? ""));
    for (const [l, lista] of opcoes.anotacoes) {
      if (l < inicioDoBloco || l > fimDoBloco) continue;
      let alvo: NoHast | undefined;
      for (const c of blocosCandidatos) {
        if (c.linha === l) {
          alvo = c.no;
          break;
        }
        if (c.linha < l && (alvo === undefined || c.linha >= linha(alvo)!)) alvo = c.no;
      }
      const destino = alvo ?? blocosCandidatos[0]?.no;
      if (destino === undefined) continue;
      const grupo = porDestino.get(destino);
      if (grupo !== undefined) grupo.push(...lista);
      else porDestino.set(destino, [...lista]);
    }
    const PRIORIDADE_TOM = { corrigir: 0, conferir: 1, ok: 2 } as const;
    const SIMBOLO_TOM = { corrigir: "●", conferir: "◐", ok: "✓" } as const;
    /** Em `<tr>`, os marcadores entram na última célula para manter HTML válido na tabela. */
    const ondeInserirMarcadores = (destino: NoHast): NoHast => {
      if (destino.tagName !== "tr") return destino;
      const celulas = (destino.children ?? []).filter(
        (filho) => filho.type === "element" && (filho.tagName === "td" || filho.tagName === "th"),
      );
      return celulas.at(-1) ?? destino;
    };
    const criarMarcador = (a: AnotacaoLinha, indice: number): NoHast => ({
      type: "element",
      tagName: "button",
      properties: {
        type: "button",
        "data-anotacao-id": a.id,
        "aria-label": a.rotulo,
        "aria-pressed": a.ativa ? "true" : "false",
        title: a.rotulo,
        className: ["marcador-anotacao", `marcador-anotacao-${a.tom}`, ...(a.ativa ? ["marcador-anotacao-ativa"] : [])],
      },
      children: [{ type: "text", value: `${SIMBOLO_TOM[a.tom]} ${a.etiqueta ?? String(indice + 1)}` }],
    });
    for (const [destino, lista] of porDestino) {
      const tomMaisForte = lista.reduce<AnotacaoLinha["tom"]>(
        (atual, a) => (PRIORIDADE_TOM[a.tom] < PRIORIDADE_TOM[atual] ? a.tom : atual),
        lista[0]!.tom,
      );
      const algumaAtiva = lista.some((a) => a.ativa);
      const classesAtuais = Array.isArray(destino.properties?.["className"])
        ? [...(destino.properties!["className"] as string[])]
        : [];
      classesAtuais.push("anotacao-bloco", `anotacao-${tomMaisForte}`);
      if (algumaAtiva) classesAtuais.push("anotacao-ativa");
      const chaveDe = (a: AnotacaoLinha) => a.chave ?? a.id;
      const chavesUnicas = [...new Set(lista.map(chaveDe))];
      if (lista.length === 1) {
        const unica = lista[0]!;
        destino.properties = {
          ...destino.properties,
          className: classesAtuais,
          "data-anotacao-unica": chaveDe(unica),
          title: unica.rotulo,
        };
        if (unica.etiqueta !== undefined) {
          const alvoMarcador = ondeInserirMarcadores(destino);
          alvoMarcador.children = [
            ...(alvoMarcador.children ?? []),
            { type: "text", value: " " },
            criarMarcador(unica, 0),
          ];
        }
      } else {
        const ativaAtual = (() => {
          const a = lista.find((item) => item.ativa);
          return a === undefined ? "" : chaveDe(a);
        })();
        destino.properties = {
          ...destino.properties,
          className: classesAtuais,
          ...(chavesUnicas.length === 1
            ? { "data-anotacao-unica": chavesUnicas[0]! }
            : { "data-anotacoes": chavesUnicas.join("\n"), "data-anotacao-ativa": ativaAtual }),
          title: lista.map((a, i) => `${i + 1}. ${a.rotulo}`).join("\n"),
        };
        const marcadores = lista.map((a, i) => criarMarcador(a, i));
        const alvoMarcador = ondeInserirMarcadores(destino);
        alvoMarcador.children = [...(alvoMarcador.children ?? []), { type: "text", value: " " }, ...marcadores];
      }
    }
  }
}

/**
 * As linhas a destacar para uma âncora: das linhas dela até a última de seus descendentes (o artigo
 * com os incisos e parágrafos; a seção inteira).
 */
export function linhasDoTrecho(
  ancoras: ReadonlyArray<{
    readonly id: string;
    readonly pai: string | null;
    readonly linha_inicio: number;
    readonly linha_fim: number;
  }>,
  id: string,
): { readonly inicio: number; readonly fim: number } | null {
  const alvo = ancoras.find((a) => a.id === id);
  if (alvo === undefined) return null;
  const filhos = new Map<string, string[]>();
  for (const a of ancoras) {
    if (a.pai === null) continue;
    const lista = filhos.get(a.pai);
    if (lista) lista.push(a.id);
    else filhos.set(a.pai, [a.id]);
  }
  const porId = new Map(ancoras.map((a) => [a.id, a]));
  let fim = alvo.linha_fim;
  const pendentes = [...(filhos.get(id) ?? [])];
  while (pendentes.length > 0) {
    const atual = porId.get(pendentes.pop()!);
    if (atual === undefined) continue;
    fim = Math.max(fim, atual.linha_fim);
    pendentes.push(...(filhos.get(atual.id) ?? []));
  }
  return { inicio: alvo.linha_inicio, fim };
}
