/**
 * Os itens da lista "Seus trabalhos" (`docs/plans/navegacao.md`, decisões 4, 5, 7 e 10): os trabalhos dos
 * módulos (a revisão de PPC), cada um com as conversas que nasceram dele, e as outras conversas, no primeiro
 * nível. Cada módulo entrega os trabalhos dele por uma função passada na composição (`inicializar.ts`); o
 * núcleo não lê a rota de um trabalho: só a compara, texto a texto, com a `origem.rota` das conversas e com a
 * rota das atividades, e navega por ela. Funções puras.
 */
import type { ResumoConversa } from "@simplifica-if/contratos-app";
import type { NotaApagar, TextosApagar } from "../apagar/textos.ts";
import { normalizar } from "../explorar/normalizar.ts";

/** O que o diálogo de apagar precisa para apagar um trabalho de módulo sem o núcleo conhecer o módulo. */
export interface ApagamentoDeTrabalho {
  readonly textos: TextosApagar;
  /** `aoApagadoNoServidor`: chamado assim que o servidor apagou, antes de passos locais como a Lixeira. */
  readonly confirmar: (pastaParaLixeira: boolean, aoApagadoNoServidor?: () => void) => Promise<NotaApagar | null>;
  /** Chamado ao fechar o diálogo depois de apagado (ex.: limpar o estado da tela do módulo). */
  readonly aoApagar?: (() => void) | undefined;
}

/** Um trabalho de módulo na lista. */
export interface TrabalhoDeModulo {
  /** Único entre os trabalhos de todos os módulos (`revisao-ppc:<id>`). */
  readonly id: string;
  /**
   * O módulo do app que abriu o trabalho (`revisao-ppc`): a linha acha no catálogo a tarefa que o abre, cujo
   * nome vai de subtítulo, como o da conversa aberta por um cartão.
   */
  readonly modulo: string;
  /** O objeto da tarefa: o curso do PPC ou, sem ele, o nome do arquivo. */
  readonly titulo: string;
  /** O nome do arquivo, na dica da linha, quando o título é outro (o curso). */
  readonly arquivo?: string | undefined;
  /** Para onde o clique leva; a mesma rota que a origem das conversas dele grava. Opaca para o núcleo. */
  readonly rota: string;
  /** O último uso (ISO 8601). */
  readonly usadoEm: string;
  /** Quando foi arquivado (ISO 8601), ou ausente nos trabalhos ativos. */
  readonly arquivadaEm?: string | undefined;
  /** Arquiva (`true`) ou desarquiva o trabalho no servidor. */
  readonly arquivar?: ((arquivar: boolean) => Promise<void>) | undefined;
  /** Prepara os textos e a confirmação para apagar o trabalho pelo diálogo do núcleo. */
  readonly prepararApagar?: (() => Promise<ApagamentoDeTrabalho | undefined>) | undefined;
}

/** Os trabalhos dos módulos, como a composição os junta. */
export type TrabalhosDosModulos = () => Promise<ReadonlyArray<TrabalhoDeModulo>>;

export type ItemTrabalhos =
  | { readonly tipo: "conversa"; readonly conversa: ResumoConversa; readonly usadoEm: string }
  | {
      readonly tipo: "trabalho";
      readonly trabalho: TrabalhoDeModulo;
      /** As conversas que nasceram dele, da mais recente para a mais antiga. */
      readonly filhas: ReadonlyArray<ResumoConversa>;
      /** O mais recente entre o uso dele e o das filhas. */
      readonly usadoEm: string;
    };

const tempo = (iso: string): number => {
  const t = new Date(iso).getTime();
  return Number.isNaN(t) ? Number.NEGATIVE_INFINITY : t;
};

const maisRecente = (a: string, b: string): string => (tempo(b) > tempo(a) ? b : a);

/**
 * Separa os trabalhos e conversas entre ativos ("Seus trabalhos") e arquivados ("Arquivados"):
 * - trabalho arquivado leva todas as conversas filhas dele para `arquivados`, salvo se alguma filha teve
 *   atividade depois do arquivamento (ex.: nova mensagem numa conversa já aberta), caso em que volta a `ativos`;
 * - trabalho ativo fica em `ativos` com as filhas ativas; uma filha arquivada à parte vai a `arquivados`,
 *   mantendo a origem;
 * - conversa solta (sem trabalho correspondente) segue o próprio `arquivadaEm`.
 */
export function separarTrabalhos(
  trabalhos: ReadonlyArray<TrabalhoDeModulo>,
  conversas: ReadonlyArray<ResumoConversa>,
): {
  readonly ativos: ReadonlyArray<ItemTrabalhos>;
  readonly arquivados: ReadonlyArray<ItemTrabalhos>;
} {
  // Dois trabalhos com a mesma rota: as conversas ficam com o primeiro, sem se repetir.
  const porRota = new Map<string, { readonly trabalho: TrabalhoDeModulo; readonly filhas: Array<ResumoConversa> }>();
  for (const trabalho of trabalhos)
    if (!porRota.has(trabalho.rota)) porRota.set(trabalho.rota, { trabalho, filhas: [] });
  const soltasAtivas: Array<ItemTrabalhos> = [];
  const soltasArquivadas: Array<ItemTrabalhos> = [];
  for (const conversa of conversas) {
    const rota = conversa.origem?.rota;
    const dono = rota == null ? undefined : porRota.get(rota);
    if (dono !== undefined) {
      if (dono.trabalho.arquivadaEm !== undefined) dono.filhas.push(conversa);
      else if (conversa.arquivadaEm !== undefined)
        soltasArquivadas.push({ tipo: "conversa", conversa, usadoEm: conversa.atualizadaEm });
      else dono.filhas.push(conversa);
    } else if (conversa.arquivadaEm !== undefined) {
      soltasArquivadas.push({ tipo: "conversa", conversa, usadoEm: conversa.atualizadaEm });
    } else {
      soltasAtivas.push({ tipo: "conversa", conversa, usadoEm: conversa.atualizadaEm });
    }
  }
  const vistos = new Set<string>();
  const trabalhosAtivos: Array<ItemTrabalhos> = [];
  const trabalhosArquivados: Array<ItemTrabalhos> = [];
  for (const trabalho of trabalhos) {
    const primeiro = !vistos.has(trabalho.rota);
    vistos.add(trabalho.rota);
    const filhas = [...((primeiro ? porRota.get(trabalho.rota)?.filhas : undefined) ?? [])].sort(
      (a, b) => tempo(b.atualizadaEm) - tempo(a.atualizadaEm),
    );
    const item: ItemTrabalhos = {
      tipo: "trabalho",
      trabalho,
      filhas,
      usadoEm: filhas.reduce((data, filha) => maisRecente(data, filha.atualizadaEm), trabalho.usadoEm),
    };
    const reativadoPorFilha =
      trabalho.arquivadaEm !== undefined &&
      filhas.some((filha) => tempo(filha.atualizadaEm) > tempo(trabalho.arquivadaEm!));
    if (trabalho.arquivadaEm !== undefined && !reativadoPorFilha) trabalhosArquivados.push(item);
    else trabalhosAtivos.push(item);
  }
  return {
    ativos: [...trabalhosAtivos, ...soltasAtivas],
    arquivados: [...trabalhosArquivados, ...soltasArquivadas],
  };
}

/** A chave de um item, única na lista (o id da conversa não se confunde com o de um trabalho). */
export const chaveDoItem = (item: ItemTrabalhos): string =>
  item.tipo === "conversa" ? `conversa:${item.conversa.id}` : `trabalho:${item.trabalho.id}`;

/** Só para ler as rotas relativas; nunca sai do resultado. */
const BASE = "http://simplifica.invalid";

/**
 * A tela em `local` (caminho, busca e âncora) é a do trabalho de `rota`: o mesmo caminho, com todos os
 * parâmetros da rota com o mesmo valor. Os parâmetros a mais da tela (`conversa`, por exemplo) não contam.
 * Compara, sem saber o que cada parâmetro quer dizer. A rota que não é do app (sem `/` no começo, ou com
 * `//`) nunca está aberta.
 */
export function rotaAberta(local: string, rota: string): boolean {
  if (!rota.startsWith("/") || rota.startsWith("//")) return false;
  let aqui: URL;
  let alvo: URL;
  try {
    aqui = new URL(local, BASE);
    alvo = new URL(rota, BASE);
  } catch {
    return false;
  }
  if (aqui.origin !== BASE || alvo.origin !== BASE || aqui.pathname !== alvo.pathname) return false;
  return [...alvo.searchParams.keys()].every((nome) => {
    const esperados = alvo.searchParams.getAll(nome);
    const achados = aqui.searchParams.getAll(nome);
    return esperados.every((valor) => achados.includes(valor));
  });
}

/** Por que as conversas de um trabalho apareceriam sem a pessoa pedir. */
export interface MotivosFilhas {
  /** O trabalho está na tela: as conversas aparecem, salvo se a pessoa as fechou. */
  readonly naTela: boolean;
  /** Uma conversa dele está na tela cheia ou pede atenção (permissão, resposta pronta, limite). */
  readonly forcadas: boolean;
}

/**
 * As conversas do trabalho aparecem (decisão 5). Uma conversa dele na tela cheia ou pedindo atenção as
 * mostra sempre, por cima da escolha da pessoa (`escolha`: abrir ou fechar pelo "N conversas"), que só vale
 * contra o trabalho na tela e contra o padrão (recolhidas).
 */
export const filhasAparecem = (motivos: MotivosFilhas, escolha: boolean | undefined): boolean =>
  motivos.forcadas || (escolha ?? motivos.naTela);

/** O que a busca da lista achou num item: ele aparece e, se é um trabalho, se foi por uma conversa dele. */
export interface Achado<T extends ItemTrabalhos = ItemTrabalhos> {
  readonly item: T;
  /** Só um trabalho: a busca casou o título de uma conversa dele, que então aparece aberta. */
  readonly pelasFilhas: boolean;
}

/**
 * A busca da lista ("Buscar na lista"): os itens cujo título e nome da tarefa (`tarefaDe`, o subtítulo da
 * linha), juntos, têm todas as palavras da consulta, sem diferença de acento nem de maiúscula. Um trabalho
 * conta também o arquivo, e aparece pelo título de uma conversa dele, com todas elas, para não sumir a
 * conversa ao lado da que casou. A consulta vazia não filtra.
 */
export function buscarNaLista<T extends ItemTrabalhos>(
  itens: ReadonlyArray<T>,
  consulta: string,
  tarefaDe: (item: T) => string | undefined = () => undefined,
): ReadonlyArray<Achado<T>> {
  const palavras = normalizar(consulta).split(/\s+/).filter(Boolean);
  if (palavras.length === 0) return itens.map((item) => ({ item, pelasFilhas: false }));
  const casa = (...textos: ReadonlyArray<string | undefined>) => {
    const alvo = normalizar(textos.filter(Boolean).join(" "));
    return alvo !== "" && palavras.every((palavra) => alvo.includes(palavra));
  };
  return itens.flatMap((item): ReadonlyArray<Achado<T>> => {
    const tarefa = tarefaDe(item);
    if (item.tipo === "conversa") return casa(item.conversa.titulo, tarefa) ? [{ item, pelasFilhas: false }] : [];
    if (casa(item.trabalho.titulo, item.trabalho.arquivo, tarefa)) return [{ item, pelasFilhas: false }];
    return item.filhas.some((filha) => casa(filha.titulo)) ? [{ item, pelasFilhas: true }] : [];
  });
}
