/**
 * Matriz curricular: das tabelas do PPC aos dados estruturados e ao Markdown canônico.
 *
 * Dois formatos de matriz de PPC são reconhecidos:
 * - `legacy`: carga horária em hora-aula e em hora-relógio por período;
 * - `nucleos_ftp_fgb_np`: carga distribuída entre formação técnica e profissional (FTP), formação
 *   geral básica (FGB) e núcleo politécnico (NP).
 *
 * Fora deles, um extrator genérico e conservador aceita tabelas simples de componente × carga.
 */
import { fullmatch, match, search, sub } from "@simplifica-if/kb/primitivas/regex";
import { semMarcas } from "@simplifica-if/kb/primitivas/texto";
import { aparar, dividirLinhas } from "@simplifica-if/kb/texto";
import { type TabelaNormalizada, todasAsLinhas } from "@simplifica-if/docx/tabelas";

const r = String.raw;

/** Inteiro lido de uma célula; `bigint` quando passa da faixa segura (um número de processo, por exemplo). */
type Inteiro = number | bigint;

type Subtotais = Record<string, Inteiro>;
type Totais = Record<string, Inteiro>;

type ComponenteLegado = {
  nome: string;
  aulas_semanais: Inteiro | null;
  ch_hora_aula: Inteiro | null;
  ch_teorica: null;
  ch_pratica: null;
  ch_hora_relogio_cnct: Inteiro | null;
};

type ComponenteNucleos = {
  nome: string;
  aulas_semanais: Inteiro | null;
  ch_hora_aula: Inteiro | null;
  ch_hora_relogio_cnct: Inteiro | null;
  ch_ftp: Inteiro | null;
  ch_fgb: Inteiro | null;
  ch_np: Inteiro | null;
};

type Componente = ComponenteLegado | ComponenteNucleos;

type Ano = { ano: string; componentes: Componente[]; subtotais: Subtotais };

/** Linha que o modelo de PPC traz fora dos anos: atividades complementares e estágio supervisionado. */
type LinhaModelo = { nome: string } & Record<string, Inteiro | null | string>;

export type MatrizPpc = {
  tipo: "matriz_curricular_ppc";
  formato: "legacy" | "nucleos_ftp_fgb_np";
  minutos_hora_aula: Inteiro;
  semanas_ano_letivo: Inteiro;
  anos: Ano[];
  linhas_modelo: LinhaModelo[];
  totais: Totais;
};

/**
 * Totais que a tabela declara na linha de total do curso, por chave de `totais`. Os demais são a
 * soma dos componentes da parte. Fica fora do JSON (propriedade não enumerável): serve à mescla
 * das partes, que não pode tomar a soma de uma parte pelo total do curso.
 */
const DECLARADOS: unique symbol = Symbol("totaisDeclarados");

function marcarDeclarados(matriz: MatrizPpc, chaves: Iterable<string>): MatrizPpc {
  Object.defineProperty(matriz, DECLARADOS, { value: new Set(chaves), enumerable: false, configurable: true });
  return matriz;
}

/** Chaves de `totais` declaradas no documento (as outras foram calculadas). */
export function totaisDeclarados(matriz: MatrizPpc): ReadonlySet<string> {
  return (matriz as { [DECLARADOS]?: Set<string> })[DECLARADOS] ?? new Set();
}

/** De que campo dos componentes sai cada total calculado. */
const CAMPO_DO_TOTAL: Record<string, string> = {
  ch_total_hora_aula: "ch_hora_aula",
  ch_total_hora_relogio: "ch_hora_relogio_cnct",
  ch_ftp: "ch_ftp",
  ch_fgb: "ch_fgb",
  ch_np: "ch_np",
};

type Mapeamento = Partial<
  Record<"ano" | "componente" | "aulas_semanais" | "ch_total" | "ch_relogio" | "ch_ftp" | "ch_fgb" | "ch_np", number>
>;

// ---------------------------------------------------------------- texto e números

/** Minúsculas, sem acentos, sem `º`/`°` e com espaços colapsados. */
function norm(valor: string): string {
  const texto = aparar(valor).toLowerCase().replaceAll("º", "").replaceAll("°", "");
  return sub(r`\s+`, " ", semMarcas(texto));
}

/** Todos os dígitos da célula lidos como um número (`1.200 h` é 1200); `null` sem dígitos. */
function inteiroDaCelula(valor: string): Inteiro | null {
  const digitos = valor.replace(/\D/g, "");
  if (!digitos) return null;
  const numero = Number(digitos);
  return Number.isSafeInteger(numero) ? numero : BigInt(digitos);
}

const somar = (valores: Array<Inteiro | null>): Inteiro => {
  let soma: Inteiro = 0;
  for (const valor of valores) {
    if (!valor) continue;
    soma = typeof soma === "bigint" || typeof valor === "bigint" ? BigInt(soma) + BigInt(valor) : soma + valor;
  }
  return soma;
};

const celula = (linha: string[], indice: number | undefined): string =>
  indice === undefined || indice >= linha.length ? "" : aparar(linha[indice]!);

const numeroDa = (linha: string[], indice: number | undefined): Inteiro | null =>
  indice === undefined || indice >= linha.length ? null : inteiroDaCelula(linha[indice]!);

/** Como `numeroDa`, mas a célula que só repete o nome da linha-modelo (mescla) não é carga. */
const cargaDa = (linha: string[], indice: number | undefined): Inteiro | null =>
  indice === undefined || indice >= linha.length || ehLinhaModelo(norm(linha[indice]!))
    ? null
    : inteiroDaCelula(linha[indice]!);

const textoDaLinha = (linha: string[]): string => norm(linha.join(" "));
const textoDasLinhas = (linhas: string[][]): string => norm(linhas.map((linha) => linha.join(" ")).join(" "));
const linhaTemConteudo = (linha: string[]): boolean => linha.some((item) => aparar(item));

/** `1`, `1º`, `2 ano`, `3º Ano` → `3º Ano`; só de 1 a 4. */
function anoNormalizado(valor: string): string | null {
  const texto = norm(valor);
  const m = fullmatch(r`([1-4])(?:\s*ano)?`, texto) ?? search(r`\b([1-4])\s*ano\b`, texto);
  return m ? `${m[1]}º Ano` : null;
}

const numeroDoAno = (valor: string): string => anoNormalizado(valor)?.[0] ?? valor;
const ordemDoAno = (valor: string): number => Number(anoNormalizado(valor)?.[0] ?? 99);

function naoEhComponente(valor: string): boolean {
  const texto = norm(valor);
  return (
    !texto ||
    texto === "ano" ||
    texto === "componente curricular" ||
    texto === "total" ||
    texto === "subtotal" ||
    /^total(?:\s|:|$)/.test(texto) ||
    ["matriz curricular", "legenda", "semanas do ano letivo", "ch em hora-aula", "hora-aula", "hora-relogio"].some(
      (termo) => texto.includes(termo),
    ) ||
    texto.includes("hora relogio") ||
    texto.includes("formacao geral basica")
  );
}

const ehLinhaModelo = (texto: string): boolean =>
  texto.includes("atividades complementares") || texto.includes("estagio supervisionado");
const ehSubtotal = (texto: string): boolean =>
  texto.includes("subtotal") || texto.includes("total ano") || texto.includes("total do periodo");
const ehTotalGeral = (texto: string): boolean =>
  texto.includes("total do curso") || texto.includes("carga horaria total do curso");
const contemAlgum = (texto: string, termos: string[]): boolean => termos.some((termo) => texto.includes(termo));

// ---------------------------------------------------------------- formatos de PPC

type Formato = {
  nome: MatrizPpc["formato"];
  /** Colunas mínimas de uma linha de continuação (tabela que segue em outra página, sem cabeçalho). */
  colunasMinimas: number;
  parece: (texto: string) => boolean;
  ehCabecalho: (texto: string) => boolean;
  mapearCabecalho: (linha: string[]) => Mapeamento;
  /** Mapeamento por posição, para a tabela de continuação. */
  posicoes: Mapeamento;
  linhaModelo: (nome: string, linha: string[], mapa: Mapeamento) => LinhaModelo;
  componente: (nome: string, linha: string[], mapa: Mapeamento) => Componente;
  totalGeral: (totais: Totais, linha: string[], mapa: Mapeamento) => void;
  ehSubtotal: (componente: string, textoDaLinha: string) => boolean;
  subtotal: (subtotais: Subtotais, linha: string[], mapa: Mapeamento) => void;
  /** Totais por núcleo calculados quando a tabela não traz a linha de total. */
  nucleos: Array<"ch_ftp" | "ch_fgb" | "ch_np">;
};

function mapearCabecalho(linha: string[], nucleos: boolean): Mapeamento {
  const mapa: Mapeamento = {};
  for (const [indice, item] of linha.entries()) {
    const texto = norm(item);
    const horaAula = texto.includes("hora-aula") || texto.includes("hora aula");
    if (texto === "ano" || (texto.includes("periodo") && !texto.includes("hora"))) mapa.ano = indice;
    else if (texto.includes("componente") || texto.includes("disciplina")) mapa.componente = indice;
    else if (contemAlgum(texto, ["aulas semanais", "numero de aulas", "no. de aulas"])) mapa.aulas_semanais = indice;
    else if (!nucleos) {
      if (horaAula) mapa.ch_total = indice;
      else if (texto.includes("hora-relogio") || texto.includes("hora relogio")) mapa.ch_relogio = indice;
    } else if (texto.includes("ftp")) mapa.ch_ftp = indice;
    else if (texto.includes("fgb")) mapa.ch_fgb = indice;
    else if (fullmatch(r`.*\bnp\b.*`, texto)) mapa.ch_np = indice;
    else if (horaAula && texto.includes("total")) mapa.ch_total = indice;
    else if (texto.includes("relogio") && texto.includes("total")) mapa.ch_relogio = indice;
  }
  return mapa;
}

function gravar(destino: Record<string, Inteiro>, chave: string, valor: Inteiro | null): void {
  if (valor !== null) destino[chave] = valor;
}

const LEGADO: Formato = {
  nome: "legacy",
  colunasMinimas: 5,
  parece: (texto) =>
    texto.includes("componente curricular") &&
    contemAlgum(texto, ["ch hora-aula", "hora-aula no periodo", "hora relogio no periodo", "hora-relogio no periodo"]),
  ehCabecalho: (texto) =>
    (texto.includes("ch hora-aula") || texto.includes("hora-aula no periodo")) &&
    (texto.includes("hora-relogio") || texto.includes("hora relogio")),
  mapearCabecalho: (linha) => mapearCabecalho(linha, false),
  posicoes: { ano: 0, componente: 1, aulas_semanais: 2, ch_total: 3, ch_relogio: 4 },
  linhaModelo: (nome, linha, mapa) => ({
    nome,
    ch_hora_aula: cargaDa(linha, mapa.ch_total),
    ch_hora_relogio: cargaDa(linha, mapa.ch_relogio),
  }),
  componente: (nome, linha, mapa) => ({
    nome,
    aulas_semanais: numeroDa(linha, mapa.aulas_semanais),
    ch_hora_aula: numeroDa(linha, mapa.ch_total),
    ch_teorica: null,
    ch_pratica: null,
    ch_hora_relogio_cnct: numeroDa(linha, mapa.ch_relogio),
  }),
  totalGeral: (totais, linha, mapa) => {
    gravar(totais, "ch_total_hora_aula", numeroDa(linha, mapa.ch_total));
    gravar(totais, "ch_total_hora_relogio", numeroDa(linha, mapa.ch_relogio));
  },
  ehSubtotal: (componente) => ehSubtotal(componente),
  subtotal: (subtotais, linha, mapa) => {
    gravar(subtotais, "aulas_semanais", numeroDa(linha, mapa.aulas_semanais));
    gravar(subtotais, "ch_total_hora_aula", numeroDa(linha, mapa.ch_total));
    gravar(subtotais, "ch_total_hora_relogio", numeroDa(linha, mapa.ch_relogio));
  },
  nucleos: [],
};

const NUCLEOS: Formato = {
  nome: "nucleos_ftp_fgb_np",
  colunasMinimas: 8,
  parece: (texto) =>
    texto.includes("componente curricular") &&
    ["ftp", "fgb", "np"].every((termo) => texto.includes(termo)) &&
    texto.includes("hora-aula") &&
    (texto.includes("hora relogio") || texto.includes("hora-relogio")),
  ehCabecalho: (texto) => ["ftp", "fgb", "np"].every((termo) => texto.includes(termo)) && texto.includes("hora-aula"),
  mapearCabecalho: (linha) => mapearCabecalho(linha, true),
  posicoes: { ano: 0, componente: 1, aulas_semanais: 2, ch_ftp: 3, ch_fgb: 4, ch_np: 5, ch_total: 6, ch_relogio: 7 },
  linhaModelo: (nome, linha, mapa) => ({
    nome,
    ch_ftp: cargaDa(linha, mapa.ch_ftp),
    ch_fgb: cargaDa(linha, mapa.ch_fgb),
    ch_np: cargaDa(linha, mapa.ch_np),
    ch_hora_aula: cargaDa(linha, mapa.ch_total),
    ch_hora_relogio: cargaDa(linha, mapa.ch_relogio),
  }),
  componente: (nome, linha, mapa) => ({
    nome,
    aulas_semanais: numeroDa(linha, mapa.aulas_semanais),
    ch_hora_aula: numeroDa(linha, mapa.ch_total),
    ch_hora_relogio_cnct: numeroDa(linha, mapa.ch_relogio),
    ch_ftp: numeroDa(linha, mapa.ch_ftp),
    ch_fgb: numeroDa(linha, mapa.ch_fgb),
    ch_np: numeroDa(linha, mapa.ch_np),
  }),
  // A linha de total do curso deste formato está em hora-relógio: a coluna "Hora-aula TOTAL"
  // também alimenta o total em hora-relógio, e a coluna de hora-relógio, quando preenchida, prevalece.
  totalGeral: (totais, linha, mapa) => {
    for (const chave of ["ch_ftp", "ch_fgb", "ch_np"] as const) gravar(totais, chave, numeroDa(linha, mapa[chave]));
    gravar(totais, "ch_total_hora_relogio", numeroDa(linha, mapa.ch_total));
    gravar(totais, "ch_total_hora_relogio", numeroDa(linha, mapa.ch_relogio));
  },
  ehSubtotal: (componente, texto) => ehSubtotal(componente) || texto.includes("total ano"),
  subtotal: (subtotais, linha, mapa) => {
    const emRelogio = textoDaLinha(linha).includes("relogio");
    for (const chave of ["ch_ftp", "ch_fgb", "ch_np"] as const) {
      gravar(subtotais, emRelogio ? `${chave}_hora_relogio` : chave, numeroDa(linha, mapa[chave]));
    }
    gravar(subtotais, emRelogio ? "ch_total_hora_relogio" : "ch_total_hora_aula", numeroDa(linha, mapa.ch_total));
    gravar(subtotais, "ch_total_hora_relogio", numeroDa(linha, mapa.ch_relogio));
  },
  nucleos: ["ch_ftp", "ch_fgb", "ch_np"],
};

/** Linhas de ano com componente e pelo menos duas cargas: o miolo de uma matriz, com ou sem cabeçalho. */
function contarLinhasDeCarga(linhas: string[][], colunasMinimas: number): number {
  let total = 0;
  for (const linha of linhas) {
    if (linha.length < colunasMinimas || !anoNormalizado(linha[0]!)) continue;
    if (!aparar(linha[1]!) || ehSubtotal(norm(linha[1]!))) continue;
    if (linha.slice(2).filter((item) => inteiroDaCelula(item) !== null).length >= 2) total += 1;
  }
  return total;
}

function pareceMatriz(linhas: string[][], formato: Formato): boolean {
  // Um quadro do ementário também tem "componente curricular" e cargas horárias.
  const inicio = textoDasLinhas(linhas.slice(0, 10));
  if (contemAlgum(inicio, ["ementa:", "bibliografia", "basica:", "complementar:"])) return false;
  if (!linhas.some((linha) => anoNormalizado(linha[0] ?? ""))) return false;
  return formato.parece(textoDasLinhas(linhas)) || contarLinhasDeCarga(linhas, formato.colunasMinimas) >= 3;
}

/** Número declarado no topo da tabela ("hora aula de 50 min", "40 semanas do ano letivo"). */
function numeroDeclarado(
  linhas: string[][],
  termos: string[],
  minimo: number,
  maximo: number,
  padrao: number,
): Inteiro {
  for (const linha of linhas.slice(0, 12)) {
    const texto = textoDaLinha(linha);
    if (!termos.every((termo) => texto.includes(termo))) continue;
    for (const item of linha) {
      const valor = inteiroDaCelula(item);
      if (valor !== null && minimo <= valor && valor <= maximo) return valor;
    }
  }
  return padrao;
}

function extrairFormato(tabela: TabelaNormalizada, formato: Formato): MatrizPpc | null {
  const linhas = todasAsLinhas(tabela);
  if (!pareceMatriz(linhas, formato)) return null;

  const anos = new Map<string, Ano>();
  const anoDe = (nome: string): Ano => {
    let ano = anos.get(nome);
    if (!ano) anos.set(nome, (ano = { ano: nome, componentes: [], subtotais: {} }));
    return ano;
  };
  const linhasModelo: LinhaModelo[] = [];
  const totais: Totais = {};
  let mapa: Mapeamento | null = null;
  let anoCorrente: string | null = null;

  for (const linha of linhas) {
    if (!linhaTemConteudo(linha)) continue;
    const texto = textoDaLinha(linha);
    if (texto.includes("componente curricular") && formato.ehCabecalho(texto)) {
      mapa = formato.mapearCabecalho(linha);
      continue;
    }
    if (mapa === null) {
      // Sem cabeçalho até aqui (continuação da matriz em outra tabela): vale a posição das colunas.
      if (linha.length < formato.colunasMinimas || !anoNormalizado(linha[0]!) || !aparar(linha[1]!)) continue;
      mapa = formato.posicoes;
    }
    const ano = anoNormalizado(celula(linha, mapa.ano));
    if (ano) anoCorrente = ano;
    const nome = celula(linha, mapa.componente);
    if (!nome) continue;

    if (ehLinhaModelo(texto)) {
      linhasModelo.push(formato.linhaModelo(nome, linha, mapa));
    } else if (ehTotalGeral(texto)) {
      formato.totalGeral(totais, linha, mapa);
      anoCorrente = null;
    } else if (formato.ehSubtotal(norm(nome), texto)) {
      if (anoCorrente) formato.subtotal(anoDe(anoCorrente).subtotais, linha, mapa);
    } else if (anoCorrente && !naoEhComponente(nome)) {
      anoDe(anoCorrente).componentes.push(formato.componente(nome, linha, mapa));
    }
  }
  if (!anos.size) return null;

  const declarados = Object.keys(totais);
  const componentes = [...anos.values()].flatMap((ano) => ano.componentes);
  totais.ch_total_hora_aula ??= somar(componentes.map((item) => item.ch_hora_aula));
  totais.ch_total_hora_relogio ??= somar(componentes.map((item) => item.ch_hora_relogio_cnct));
  for (const chave of formato.nucleos)
    totais[chave] ??= somar(componentes.map((item) => (item as ComponenteNucleos)[chave]));

  return marcarDeclarados(
    {
      tipo: "matriz_curricular_ppc",
      formato: formato.nome,
      minutos_hora_aula: numeroDeclarado(linhas, ["hora aula", "min"], 40, 60, 50),
      semanas_ano_letivo: numeroDeclarado(linhas, ["semanas", "ano letivo"], 30, 50, 40),
      anos: [...anos.values()],
      linhas_modelo: linhasModelo,
      totais,
    },
    declarados,
  );
}

/** Matriz num dos formatos de PPC; o de núcleos tem precedência. */
export function extrairMatrizPpc(tabela: TabelaNormalizada): MatrizPpc | null {
  return extrairFormato(tabela, NUCLEOS) ?? extrairFormato(tabela, LEGADO);
}

// ---------------------------------------------------------------- mescla e pontuação

/** Pontuação de uma matriz candidata: mais componentes, com totais, núcleos preferido. */
export function pontuarMatriz(matriz: MatrizPpc): number {
  const componentes = matriz.anos.reduce((soma, ano) => soma + ano.componentes.length, 0);
  return (
    1000 +
    componentes * 10 +
    (Object.keys(matriz.totais).length ? 100 : 0) +
    (matriz.formato === "nucleos_ftp_fgb_np" ? 20 : 0)
  );
}

/**
 * Junta as partes de uma matriz que o PPC divide em várias tabelas (uma por ano, ou quebrada entre
 * páginas). Matrizes de formatos diferentes não se juntam: fica a de maior pontuação.
 */
export function mesclarMatrizes(atual: MatrizPpc | null, nova: MatrizPpc): MatrizPpc {
  if (!atual) return nova;
  if (atual.formato !== nova.formato) {
    return pontuarMatriz(nova) > pontuarMatriz(atual) ? nova : atual;
  }
  const porAno = new Map<string, Ano>();
  for (const ano of atual.anos) {
    porAno.set(ano.ano, { ano: ano.ano, componentes: [...ano.componentes], subtotais: { ...ano.subtotais } });
  }
  for (const ano of nova.anos) {
    const existente = porAno.get(ano.ano);
    if (!existente) {
      porAno.set(ano.ano, { ano: ano.ano, componentes: [...ano.componentes], subtotais: { ...ano.subtotais } });
      continue;
    }
    const nomes = new Set(existente.componentes.map((item) => item.nome));
    for (const item of ano.componentes) if (!nomes.has(item.nome)) existente.componentes.push(item);
    Object.assign(existente.subtotais, ano.subtotais);
  }
  const anos = [...porAno.values()].sort((a, b) => ordemDoAno(a.ano) - ordemDoAno(b.ano));

  const nomesModelo = new Set(atual.linhas_modelo.map((item) => item.nome));
  const linhasModelo = [...atual.linhas_modelo, ...nova.linhas_modelo.filter((item) => !nomesModelo.has(item.nome))];

  // Cada parte traz os totais completos: os que a tabela declara e, para os demais, a soma dos
  // componentes da própria parte.
  const totais: Totais = { ...atual.totais, ...nova.totais };
  // O total declarado vale (o da parte mais recente, se as duas declaram); o que nenhuma parte
  // declara é somado de novo, sobre os componentes de todas.
  const declarados = new Set([...totaisDeclarados(atual), ...totaisDeclarados(nova)]);
  const componentes = anos.flatMap((ano) => ano.componentes) as Array<Record<string, Inteiro | null | string>>;
  for (const chave of Object.keys(totais)) {
    const campo = CAMPO_DO_TOTAL[chave];
    if (totaisDeclarados(nova).has(chave) || !campo) continue;
    if (totaisDeclarados(atual).has(chave)) totais[chave] = atual.totais[chave]!;
    else totais[chave] = somar(componentes.map((item) => (item[campo] ?? null) as Inteiro | null));
  }
  return marcarDeclarados({ ...atual, anos, linhas_modelo: linhasModelo, totais }, declarados);
}

// ---------------------------------------------------------------- Markdown canônico

type ValorDeCelula = string | Inteiro | null | undefined;

const linhaMd = (valores: ValorDeCelula[]): string =>
  `| ${valores.map((valor) => (valor === null || valor === undefined ? "" : String(valor))).join(" | ")} |`;

/**
 * As linhas de total e as de modelo (estágio, atividades) ocupam as colunas "Ano" e "Componente"
 * no PPC: o rótulo fica na primeira, e a segunda vazia, como a mescla na forma de leitura
 * (`@simplifica-if/docx/tabelas`).
 */
function legadoEmMarkdown(matriz: MatrizPpc): string {
  const linhas = [
    "| Ano | Componente Curricular | Número de aulas semanais | CH hora-aula no período | CH hora-relógio no período |",
    "|---|---|---:|---:|---:|",
  ];
  for (const ano of matriz.anos) {
    for (const item of ano.componentes) {
      linhas.push(linhaMd([ano.ano, item.nome, item.aulas_semanais, item.ch_hora_aula, item.ch_hora_relogio_cnct]));
    }
    const s = ano.subtotais;
    if (Object.keys(s).length) {
      linhas.push(
        linhaMd([
          ano.ano,
          "Subtotal (Total do período)",
          s.aulas_semanais,
          s.ch_total_hora_aula,
          s.ch_total_hora_relogio,
        ]),
      );
    }
  }
  for (const item of matriz.linhas_modelo) {
    linhas.push(linhaMd([item.nome, "", "", item.ch_hora_aula, item.ch_hora_relogio]));
  }
  if (Object.keys(matriz.totais).length) {
    const titulo = "CARGA HORÁRIA TOTAL DO CURSO";
    linhas.push(linhaMd([titulo, "", "", matriz.totais.ch_total_hora_aula, matriz.totais.ch_total_hora_relogio]));
  }
  return linhas.join("\n");
}

function nucleosEmMarkdown(matriz: MatrizPpc): string {
  const linhas = [
    "| Ano | Componente Curricular | No. de aulas semanais | Hora-aula FTP | Hora-aula FGB | Hora-aula NP | Hora-aula TOTAL | Hora relógio TOTAL |",
    "|---:|---|---:|---:|---:|---:|---:|---:|",
  ];
  for (const ano of matriz.anos) {
    for (const item of ano.componentes as ComponenteNucleos[]) {
      linhas.push(
        linhaMd([
          numeroDoAno(ano.ano),
          item.nome,
          item.aulas_semanais,
          item.ch_ftp,
          item.ch_fgb,
          item.ch_np,
          item.ch_hora_aula,
          item.ch_hora_relogio_cnct,
        ]),
      );
    }
    const s = ano.subtotais;
    if (!Object.keys(s).length) continue;
    const aula = "TOTAL ANO HORA-AULA";
    linhas.push(linhaMd([aula, "", "", s.ch_ftp, s.ch_fgb, s.ch_np, s.ch_total_hora_aula, ""]));
    if (Object.keys(s).some((chave) => chave.endsWith("_hora_relogio"))) {
      const relogio = "TOTAL ANO HORA-RELÓGIO";
      linhas.push(
        linhaMd([
          relogio,
          "",
          "",
          s.ch_ftp_hora_relogio,
          s.ch_fgb_hora_relogio,
          s.ch_np_hora_relogio,
          "",
          s.ch_total_hora_relogio,
        ]),
      );
    }
  }
  for (const item of matriz.linhas_modelo) {
    linhas.push(
      linhaMd([item.nome, "", "", item.ch_ftp, item.ch_fgb, item.ch_np, item.ch_hora_aula, item.ch_hora_relogio]),
    );
  }
  const t = matriz.totais;
  if (Object.keys(t).length) {
    const titulo = "C.H. (HORA RELÓGIO) TOTAL DO CURSO";
    linhas.push(linhaMd([titulo, "", "", t.ch_ftp, t.ch_fgb, t.ch_np, t.ch_total_hora_relogio, ""]));
  }
  return linhas.join("\n");
}

/** Tabela canônica da matriz de PPC. */
export function matrizEmMarkdown(matriz: MatrizPpc): string {
  return matriz.formato === "nucleos_ftp_fgb_np" ? nucleosEmMarkdown(matriz) : legadoEmMarkdown(matriz);
}

/**
 * Troca a tabela da seção "5.6 MATRIZ CURRICULAR" do Markdown pela canônica. As várias tabelas em
 * que o PPC divide a matriz (e as linhas em branco entre elas) viram uma só.
 */
export function substituirMatrizNoMarkdown(markdown: string, matriz: MatrizPpc): string {
  const canonica = matrizEmMarkdown(matriz);
  if (!canonica) return markdown;
  const linhas = dividirLinhas(markdown);
  for (const [indiceTitulo, linha] of linhas.entries()) {
    if (!match(r`^#{1,6}\s+5\.6\s+MATRIZ CURRICULAR\b`, aparar(linha), { ignoreCase: true })) continue;

    let inicio: number | null = null;
    for (let i = indiceTitulo + 1; i < linhas.length; i += 1) {
      const texto = aparar(linhas[i]!);
      if (texto.startsWith("#") && i > indiceTitulo + 1) break;
      const ehDaMatriz =
        texto.toUpperCase().includes("MATRIZ CURRICULAR") ||
        texto.includes("Componente Curricular") ||
        match(r`^\|\s*\d`, texto);
      if (texto.startsWith("|") && ehDaMatriz) {
        inicio = i;
        break;
      }
    }
    if (inicio === null) continue;

    let fim = inicio;
    let viuTabela = false;
    while (fim < linhas.length) {
      const texto = aparar(linhas[fim]!);
      if (texto.startsWith("|")) viuTabela = true;
      // Depois da tabela, o primeiro texto que não é linha de tabela encerra o bloco.
      else if (viuTabela && texto) break;
      fim += 1;
    }

    const novas = linhas.slice(0, inicio);
    if (novas.length && aparar(novas.at(-1)!)) novas.push("");
    // Laços, e não `push(...)`: o resto do documento pode ter centenas de milhares de linhas.
    for (const item of dividirLinhas(canonica)) novas.push(item);
    if (fim < linhas.length && aparar(linhas[fim]!)) novas.push("");
    for (let i = fim; i < linhas.length; i += 1) novas.push(linhas[i]!);
    return `${aparar(novas.join("\n"))}\n`;
  }
  return markdown;
}

// ---------------------------------------------------------------- matriz estruturada (auditoria e períodos)

export type ComponenteMatrizEstruturada = {
  readonly nome: string;
  readonly aulasSemanais: number | null;
  readonly chHoraAula: number | null;
  readonly chHoraRelogio: number | null;
  /** Carga horária genérica quando a tabela traz só "CH" ou "Carga Horária" sem especificar hora-aula/hora-relógio. */
  readonly chTotal: number | null;
  readonly chFtp: number | null;
  readonly chFgb: number | null;
  readonly chNp: number | null;
  readonly chTeorica: number | null;
  readonly chPratica: number | null;
};

export type PeriodoMatrizEstruturada = {
  readonly nome: string;
  readonly componentes: readonly ComponenteMatrizEstruturada[];
  readonly subtotaisDeclarados: Readonly<Record<string, number>>;
  readonly subtotaisCalculados: Readonly<Record<string, number>>;
};

export type LinhaModeloMatrizEstruturada = {
  readonly nome: string;
  readonly chHoraAula: number | null;
  readonly chHoraRelogio: number | null;
  readonly chTotal: number | null;
  readonly chFtp: number | null;
  readonly chFgb: number | null;
  readonly chNp: number | null;
};

export type DivergenciaMatriz = {
  /** Nome do período/ano ou `"Total do curso"`. */
  readonly escopo: string;
  /** Chave do campo divergente (`ch_total_hora_aula`, `ch_total_hora_relogio`, `ch_ftp`, `ch_fgb`, `ch_np`). */
  readonly campo: string;
  readonly declarado: number;
  readonly calculado: number;
};

/**
 * Resumo estruturado e serializável da matriz curricular extraída do `.docx`: preserva os metadados
 * (`formato`, `minutosHoraAula`, `semanasAnoLetivo`), componentes por período, linhas-modelo (estágio,
 * atividades complementares) e conferência aritmética entre valores declarados e somas calculadas.
 */
export type MatrizEstruturadaPpc = {
  readonly formato: "legacy" | "nucleos_ftp_fgb_np" | "periodos";
  readonly minutosHoraAula: number | null;
  readonly semanasAnoLetivo: number | null;
  readonly periodos: readonly PeriodoMatrizEstruturada[];
  readonly linhasModelo: readonly LinhaModeloMatrizEstruturada[];
  readonly totaisDeclarados: Readonly<Record<string, number>>;
  readonly totaisCalculados: Readonly<Record<string, number>>;
  readonly divergencias: readonly DivergenciaMatriz[];
};

/** Converte `Inteiro` (`number | bigint`) para `number | null` (seguro para JSON). */
const numeroSeguro = (valor: Inteiro | null | undefined): number | null => {
  if (valor === null || valor === undefined) return null;
  if (typeof valor === "number") return Number.isFinite(valor) ? valor : null;
  const n = Number(valor);
  return Number.isSafeInteger(n) ? n : null;
};

const somarNumeros = (valores: ReadonlyArray<number | null>): number => {
  let soma = 0;
  for (const v of valores) if (v !== null) soma += v;
  return soma;
};

/** Calcula somas de uma lista de componentes (e linhas-modelo opcionais). */
function calcularSomas(
  componentes: ReadonlyArray<ComponenteMatrizEstruturada>,
  linhasModelo: ReadonlyArray<LinhaModeloMatrizEstruturada> = [],
): Record<string, number> {
  const saida: Record<string, number> = {};
  const ha = somarNumeros(componentes.map((c) => c.chHoraAula)) + somarNumeros(linhasModelo.map((l) => l.chHoraAula));
  const hr =
    somarNumeros(componentes.map((c) => c.chHoraRelogio)) + somarNumeros(linhasModelo.map((l) => l.chHoraRelogio));
  const chTotal = somarNumeros(componentes.map((c) => c.chTotal)) + somarNumeros(linhasModelo.map((l) => l.chTotal));
  const teorica = somarNumeros(componentes.map((c) => c.chTeorica));
  const pratica = somarNumeros(componentes.map((c) => c.chPratica));
  const ftp = somarNumeros(componentes.map((c) => c.chFtp)) + somarNumeros(linhasModelo.map((l) => l.chFtp));
  const fgb = somarNumeros(componentes.map((c) => c.chFgb)) + somarNumeros(linhasModelo.map((l) => l.chFgb));
  const np = somarNumeros(componentes.map((c) => c.chNp)) + somarNumeros(linhasModelo.map((l) => l.chNp));
  const aulas = somarNumeros(componentes.map((c) => c.aulasSemanais));
  if (aulas > 0) saida.aulas_semanais = aulas;
  if (ha > 0) saida.ch_total_hora_aula = ha;
  if (hr > 0) saida.ch_total_hora_relogio = hr;
  if (chTotal > 0) saida.ch_total = chTotal;
  if (teorica > 0) saida.ch_teorica = teorica;
  if (pratica > 0) saida.ch_pratica = pratica;
  if (ftp > 0) saida.ch_ftp = ftp;
  if (fgb > 0) saida.ch_fgb = fgb;
  if (np > 0) saida.ch_np = np;
  return saida;
}

function divergenciasEntre(
  escopo: string,
  declarados: Readonly<Record<string, number>>,
  calculados: Readonly<Record<string, number>>,
  camposComparaveis: ReadonlyArray<string>,
): DivergenciaMatriz[] {
  const saida: DivergenciaMatriz[] = [];
  for (const campo of camposComparaveis) {
    const decl = declarados[campo];
    const calc = calculados[campo];
    if (decl !== undefined && calc !== undefined && calc > 0 && decl !== calc) {
      saida.push({ escopo, campo, declarado: decl, calculado: calc });
    }
  }
  return saida;
}

/** Constrói `MatrizEstruturadaPpc` a partir de uma `MatrizPpc` canônica (`legacy` ou `nucleos_ftp_fgb_np`). */
export function resumoMatrizPpc(matriz: MatrizPpc): MatrizEstruturadaPpc {
  const periodos: PeriodoMatrizEstruturada[] = matriz.anos.map((ano) => {
    const componentes: ComponenteMatrizEstruturada[] = ano.componentes.map((c) => {
      const nucleo = c as Partial<ComponenteNucleos>;
      return {
        nome: c.nome,
        aulasSemanais: numeroSeguro(c.aulas_semanais),
        chHoraAula: numeroSeguro(c.ch_hora_aula),
        chHoraRelogio: numeroSeguro(c.ch_hora_relogio_cnct),
        chTotal: null,
        chFtp: numeroSeguro(nucleo.ch_ftp),
        chFgb: numeroSeguro(nucleo.ch_fgb),
        chNp: numeroSeguro(nucleo.ch_np),
        chTeorica: null,
        chPratica: null,
      };
    });
    const subtotaisDeclarados: Record<string, number> = {};
    for (const [k, v] of Object.entries(ano.subtotais)) {
      const n = numeroSeguro(v);
      if (n !== null) subtotaisDeclarados[k] = n;
    }
    const subtotaisCalculados = calcularSomas(componentes);
    return { nome: ano.ano, componentes, subtotaisDeclarados, subtotaisCalculados };
  });

  const linhasModelo: LinhaModeloMatrizEstruturada[] = matriz.linhas_modelo.map((l) => ({
    nome: l.nome,
    chHoraAula: numeroSeguro(l.ch_hora_aula as Inteiro | null | undefined),
    chHoraRelogio: numeroSeguro(l.ch_hora_relogio as Inteiro | null | undefined),
    chTotal: null,
    chFtp: numeroSeguro(l.ch_ftp as Inteiro | null | undefined),
    chFgb: numeroSeguro(l.ch_fgb as Inteiro | null | undefined),
    chNp: numeroSeguro(l.ch_np as Inteiro | null | undefined),
  }));

  const declaradosSet = totaisDeclarados(matriz);
  const totaisDeclaradosRec: Record<string, number> = {};
  for (const k of declaradosSet) {
    const n = numeroSeguro(matriz.totais[k]);
    if (n !== null) totaisDeclaradosRec[k] = n;
  }
  const todosComponentes = periodos.flatMap((p) => p.componentes);
  const totaisCalculados = calcularSomas(todosComponentes, linhasModelo);

  const divergencias: DivergenciaMatriz[] = [];
  const camposSubtotal =
    matriz.formato === "nucleos_ftp_fgb_np"
      ? ["ch_total_hora_aula", "ch_total_hora_relogio", "ch_ftp", "ch_fgb", "ch_np"]
      : ["ch_total_hora_aula", "ch_total_hora_relogio"];
  for (const p of periodos) {
    divergencias.push(...divergenciasEntre(p.nome, p.subtotaisDeclarados, p.subtotaisCalculados, camposSubtotal));
  }
  // Em `nucleos_ftp_fgb_np`, a linha de total geral traz os núcleos em hora-relógio (enquanto os componentes
  // estão em hora-aula); comparamos diretamente apenas as cargas totais compatíveis.
  divergencias.push(
    ...divergenciasEntre("Total do curso", totaisDeclaradosRec, totaisCalculados, [
      "ch_total_hora_aula",
      "ch_total_hora_relogio",
    ]),
  );

  return {
    formato: matriz.formato,
    minutosHoraAula: numeroSeguro(matriz.minutos_hora_aula),
    semanasAnoLetivo: numeroSeguro(matriz.semanas_ano_letivo),
    periodos,
    linhasModelo,
    totaisDeclarados: totaisDeclaradosRec,
    totaisCalculados,
    divergencias,
  };
}

const ROMANO_PARA_NUMERO: Readonly<Record<string, number>> = {
  i: 1,
  ii: 2,
  iii: 3,
  iv: 4,
  v: 5,
  vi: 6,
  vii: 7,
  viii: 8,
  ix: 9,
  x: 10,
  xi: 11,
  xii: 12,
};

const NOME_PERIODO: Readonly<Record<string, string>> = {
  ano: "Ano",
  semestre: "Semestre",
  modulo: "Módulo",
  periodo: "Período",
  etapa: "Etapa",
  fase: "Fase",
};

/** Normaliza rótulo de período/semestre/módulo/etapa/ano (1 a 12): `"2º semestre"`, `"Semestre 2"` e `"Módulo II"`. */
function periodoGenericoNormalizado(valor: string): string | null {
  const texto = norm(valor);
  const numeroAntes =
    fullmatch(r`(\d{1,2})\s*(ano|semestre|modulo|periodo|etapa|fase)`, texto) ??
    search(r`\b(\d{1,2})\s*(ano|semestre|modulo|periodo|etapa|fase)\b`, texto);
  if (numeroAntes) {
    const n = Number(numeroAntes[1]);
    if (n >= 1 && n <= 12) return `${n}º ${NOME_PERIODO[numeroAntes[2]!] ?? numeroAntes[2]!}`;
  }
  const numeroDepois =
    fullmatch(r`(ano|semestre|modulo|periodo|etapa|fase)\s+(\d{1,2}|[ivx]{1,4})`, texto) ??
    search(r`\b(ano|semestre|modulo|periodo|etapa|fase)\s+(\d{1,2}|[ivx]{1,4})\b`, texto);
  if (numeroDepois) {
    const bruto = numeroDepois[2]!;
    const n = /^\d+$/.test(bruto) ? Number(bruto) : (ROMANO_PARA_NUMERO[bruto] ?? 0);
    if (n >= 1 && n <= 12) return `${n}º ${NOME_PERIODO[numeroDepois[1]!] ?? numeroDepois[1]!}`;
  }
  const soNumero = fullmatch(r`(\d{1,2})`, texto);
  if (soNumero) {
    const n = Number(soNumero[1]);
    if (n >= 1 && n <= 12) return `${n}º Período`;
  }
  return null;
}

type MapeamentoGenerico = Partial<
  Record<
    "periodo" | "componente" | "aulas" | "ch_teorica" | "ch_pratica" | "ch_aula" | "ch_relogio" | "ch_total",
    number
  >
>;

function mapearCabecalhoGenerico(linha: string[]): MapeamentoGenerico {
  const mapa: MapeamentoGenerico = {};
  for (const [indice, item] of linha.entries()) {
    const t = norm(item);
    if (!t) continue;
    if (
      mapa.periodo === undefined &&
      (t === "ano" ||
        t === "semestre" ||
        t === "modulo" ||
        t === "etapa" ||
        t === "fase" ||
        (t.includes("periodo") && !t.includes("hora") && !t.includes("ch")))
    ) {
      mapa.periodo = indice;
    } else if (
      mapa.componente === undefined &&
      (t.includes("componente") || t.includes("disciplina") || t.includes("unidade curricular"))
    ) {
      mapa.componente = indice;
    } else if (mapa.aulas === undefined && contemAlgum(t, ["aulas semanais", "aulas/sem", "numero de aulas"])) {
      mapa.aulas = indice;
    } else if (mapa.ch_teorica === undefined && t.includes("teoric")) {
      mapa.ch_teorica = indice;
    } else if (mapa.ch_pratica === undefined && t.includes("pratic")) {
      mapa.ch_pratica = indice;
    } else if (mapa.ch_relogio === undefined && (t.includes("relogio") || t.includes("hora-relogio"))) {
      mapa.ch_relogio = indice;
    } else if (mapa.ch_aula === undefined && (t.includes("hora-aula") || t.includes("hora aula"))) {
      mapa.ch_aula = indice;
    } else if (
      mapa.ch_total === undefined &&
      (t === "ch" || t === "c.h." || t.includes("carga horaria") || (t.includes("ch") && t.includes("total")))
    ) {
      mapa.ch_total = indice;
    }
  }
  return mapa;
}

/**
 * Extrator genérico e conservador para matrizes por semestre/módulo/período ou componente × carga
 * que não seguem os dois modelos fixos (`legacy` e `nucleos_ftp_fgb_np`), sem alterar o Markdown.
 */
export function extrairMatrizGenerica(tabelas: readonly TabelaNormalizada[]): MatrizEstruturadaPpc | null {
  const periodos = new Map<
    string,
    { nome: string; componentes: ComponenteMatrizEstruturada[]; subtotaisDeclarados: Record<string, number> }
  >();
  const linhasModelo: LinhaModeloMatrizEstruturada[] = [];
  const linhasModeloVistas = new Set<string>();
  const totaisDeclaradosRec: Record<string, number> = {};
  const periodoDe = (nome: string) => {
    let p = periodos.get(nome);
    if (!p) {
      p = { nome, componentes: [], subtotaisDeclarados: {} };
      periodos.set(nome, p);
    }
    return p;
  };
  let minutos: number | null = null;
  let semanas: number | null = null;

  for (const tabela of tabelas) {
    const linhas = todasAsLinhas(tabela);
    const inicio = textoDasLinhas(linhas.slice(0, 10));
    if (contemAlgum(inicio, ["ementa:", "bibliografia", "basica:", "complementar:"])) continue;

    let mapa: MapeamentoGenerico | null = null;
    let periodoCorrente = "Matriz";
    for (const linha of linhas) {
      if (!linhaTemConteudo(linha)) continue;
      const texto = textoDaLinha(linha);
      const candidato = mapearCabecalhoGenerico(linha);
      const temCarga =
        candidato.ch_relogio !== undefined ||
        candidato.ch_aula !== undefined ||
        candidato.ch_total !== undefined ||
        candidato.ch_teorica !== undefined;
      if (candidato.componente !== undefined && temCarga) {
        mapa = candidato;
        if (minutos === null) {
          const m = numeroDeclarado(linhas, ["hora aula", "min"], 40, 60, 0);
          if (m) minutos = numeroSeguro(m);
        }
        if (semanas === null) {
          const s = numeroDeclarado(linhas, ["semanas", "ano letivo"], 30, 50, 0);
          if (s) semanas = numeroSeguro(s);
        }
        continue;
      }
      if (mapa === null) continue;

      // Cabeçalho de período em linha inteira mesclada ("1º Semestre", "Módulo II").
      const primeiroTexto = linha.find((c) => aparar(c)) ?? "";
      const rotuloLinhaInteira =
        linha.filter((c) => aparar(c)).every((c) => norm(c) === norm(primeiroTexto)) &&
        periodoGenericoNormalizado(primeiroTexto);
      if (rotuloLinhaInteira) {
        periodoCorrente = rotuloLinhaInteira;
        continue;
      }

      const pCol = mapa.periodo !== undefined ? periodoGenericoNormalizado(celula(linha, mapa.periodo)) : null;
      if (pCol) periodoCorrente = pCol;
      const nome = celula(linha, mapa.componente);
      const rotuloLinha = nome || primeiroTexto;

      const chAula = numeroSeguro(numeroDa(linha, mapa.ch_aula));
      const chRelogio = numeroSeguro(numeroDa(linha, mapa.ch_relogio));
      const chTotalGenerico =
        mapa.ch_relogio === undefined && mapa.ch_aula === undefined
          ? numeroSeguro(numeroDa(linha, mapa.ch_total))
          : null;
      const chTeorica = numeroSeguro(numeroDa(linha, mapa.ch_teorica));
      const chPratica = numeroSeguro(numeroDa(linha, mapa.ch_pratica));
      const aulas = numeroSeguro(numeroDa(linha, mapa.aulas));
      const rotuloNorm = norm(rotuloLinha).replace(/:+$/, "").trim();

      if (ehLinhaModelo(texto)) {
        if (!linhasModeloVistas.has(rotuloNorm)) {
          linhasModeloVistas.add(rotuloNorm);
          linhasModelo.push({
            nome: rotuloLinha,
            chHoraAula: numeroSeguro(cargaDa(linha, mapa.ch_aula)),
            chHoraRelogio: numeroSeguro(cargaDa(linha, mapa.ch_relogio)),
            chTotal:
              mapa.ch_relogio === undefined && mapa.ch_aula === undefined
                ? numeroSeguro(cargaDa(linha, mapa.ch_total))
                : null,
            chFtp: null,
            chFgb: null,
            chNp: null,
          });
        }
      } else if (ehTotalGeral(texto) || rotuloNorm === "total geral" || rotuloNorm === "carga horaria total") {
        if (chAula !== null) totaisDeclaradosRec.ch_total_hora_aula = chAula;
        if (chRelogio !== null) totaisDeclaradosRec.ch_total_hora_relogio = chRelogio;
        if (chTotalGenerico !== null) totaisDeclaradosRec.ch_total = chTotalGenerico;
      } else if (ehSubtotal(rotuloNorm) || ehSubtotal(texto) || rotuloNorm === "total" || /^total\b/.test(rotuloNorm)) {
        const sub = periodoDe(periodoCorrente).subtotaisDeclarados;
        if (chAula !== null) sub.ch_total_hora_aula = chAula;
        if (chRelogio !== null) sub.ch_total_hora_relogio = chRelogio;
        if (chTotalGenerico !== null) sub.ch_total = chTotalGenerico;
      } else if (
        nome &&
        !naoEhComponente(nome) &&
        (chAula !== null || chRelogio !== null || chTotalGenerico !== null || chTeorica !== null || chPratica !== null)
      ) {
        periodoDe(periodoCorrente).componentes.push({
          nome,
          aulasSemanais: aulas,
          chHoraAula: chAula,
          chHoraRelogio: chRelogio,
          chTotal: chTotalGenerico,
          chFtp: null,
          chFgb: null,
          chNp: null,
          chTeorica,
          chPratica,
        });
      }
    }
  }

  const periodosLista: PeriodoMatrizEstruturada[] = [...periodos.values()]
    .filter((p) => p.componentes.length > 0)
    .map((p) => ({
      nome: p.nome,
      componentes: p.componentes,
      subtotaisDeclarados: p.subtotaisDeclarados,
      subtotaisCalculados: calcularSomas(p.componentes),
    }));
  const totalComponentes = periodosLista.reduce((s, p) => s + p.componentes.length, 0);
  if (totalComponentes < 2) return null;

  const totaisCalculados = calcularSomas(
    periodosLista.flatMap((p) => p.componentes),
    linhasModelo,
  );
  const camposComparaveis = ["ch_total_hora_aula", "ch_total_hora_relogio", "ch_total"];
  const divergencias: DivergenciaMatriz[] = [];
  for (const p of periodosLista) {
    divergencias.push(...divergenciasEntre(p.nome, p.subtotaisDeclarados, p.subtotaisCalculados, camposComparaveis));
  }
  divergencias.push(...divergenciasEntre("Total do curso", totaisDeclaradosRec, totaisCalculados, camposComparaveis));

  return {
    formato: "periodos",
    minutosHoraAula: minutos,
    semanasAnoLetivo: semanas,
    periodos: periodosLista,
    linhasModelo,
    totaisDeclarados: totaisDeclaradosRec,
    totaisCalculados,
    divergencias,
  };
}
