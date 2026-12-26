/**
 * O que a paleta (`Paleta.tsx`) acha sem ir ao servidor, filtrado na hora pelo que se digita: os seus trabalhos
 * (as linhas da lista "Seus trabalhos" e as conversas de uma revisão), as tarefas do catálogo, os lugares do
 * app ("Ir para") e umas ações. Com a consulta vazia, os trabalhos mais recentes, as tarefas, os lugares
 * principais e as ações. E se a consulta parece uma citação, que põe a base antes deles. Funções puras.
 */
import type { ResumoConversa } from "@simplifica-if/contratos-app";
import { SECAO_ATALHOS } from "../ajuda/conteudo.ts";
import type { SecaoConfiguracoes } from "../configuracoes/abrir.tsx";
import { dataHora } from "../lib/formato.ts";
import { dicaDoLink } from "../tarefas/abrir.ts";
import type { Catalogo, Tarefa } from "../tarefas/catalogo.ts";
import { buscarNaLista, type ItemTrabalhos, separarTrabalhos, type TrabalhoDeModulo } from "../trabalhos/itens.ts";
import { nomeDaConversa, tarefaDoItem } from "../trabalhos/titulo.ts";
import { normalizar } from "./normalizar.ts";

/**
 * Itens por grupo local: com a consulta vazia, os recentes; com consulta, poucos, para a base (que tem o
 * limite dela) aparecer sem rolar.
 */
export const LIMITE_LOCAL = { vazia: 5, consulta: 3 } as const;

/** As telas a que "Ir para" leva. */
export type RotaDoApp =
  | "/"
  | "/tarefas"
  | "/explorar"
  | "/explorar/normas"
  | "/explorar/cursos"
  | "/explorar/ppcs"
  | "/explorar/campi"
  | "/explorar/cnct"
  | "/explorar/consepe"
  | "/ajuda";

/** Aonde um lugar leva: a uma tela, ou às Configurações, que abrem numa janela por cima dela. */
export type AlvoDoLugar =
  | {
      readonly para: RotaDoApp;
      /** A seção da tela (o `id` dela). */
      readonly hash?: string;
    }
  | { readonly configuracoes: SecaoConfiguracoes };

export interface Lugar {
  readonly titulo: string;
  readonly alvo: AlvoDoLugar;
  /** Aparece com a consulta vazia. */
  readonly principal?: true;
  /** Outras palavras que acham o lugar, sem aparecer. */
  readonly termos?: string;
  /** Só no desktop (os avisos do sistema). */
  readonly soNoDesktop?: true;
}

/** Os lugares do app, na ordem do trilho; as seções logo depois da tela delas. */
export const LUGARES: ReadonlyArray<Lugar> = [
  { titulo: "Início", alvo: { para: "/" }, principal: true, termos: "pagina inicial pedido" },
  { titulo: "Catálogo de tarefas", alvo: { para: "/tarefas" }, principal: true },
  { titulo: "Explorar", alvo: { para: "/explorar" }, principal: true, termos: "base" },
  { titulo: "Explorar › Normas", alvo: { para: "/explorar/normas" }, termos: "leis resolucoes" },
  { titulo: "Explorar › Cursos", alvo: { para: "/explorar/cursos" } },
  { titulo: "Explorar › PPCs", alvo: { para: "/explorar/ppcs" }, termos: "projeto pedagogico" },
  { titulo: "Explorar › Campi", alvo: { para: "/explorar/campi" }, termos: "campus" },
  { titulo: "Explorar › CNCT", alvo: { para: "/explorar/cnct" }, termos: "catalogo nacional de cursos tecnicos" },
  { titulo: "Explorar › Consepe", alvo: { para: "/explorar/consepe" }, termos: "reunioes conselho" },
  { titulo: "Ajuda", alvo: { para: "/ajuda" }, principal: true, termos: "duvidas perguntas contato" },
  { titulo: "Ajuda › Atalhos de teclado", alvo: { para: "/ajuda", hash: SECAO_ATALHOS }, termos: "teclas" },
  { titulo: "Configurações", alvo: { configuracoes: "ia" }, principal: true, termos: "preferencias" },
  { titulo: "Configurações › Sua IA", alvo: { configuracoes: "ia" }, termos: "claude chatgpt gemini conta" },
  { titulo: "Configurações › Seu perfil", alvo: { configuracoes: "perfil" }, termos: "cargo funcao" },
  {
    titulo: "Configurações › Aparência",
    alvo: { configuracoes: "aparencia" },
    termos: "tema escuro claro personagem animação",
  },
  {
    titulo: "Configurações › Avisos",
    alvo: { configuracoes: "avisos" },
    termos: "notificacoes",
    soNoDesktop: true,
  },
  { titulo: "Configurações › Atualizações", alvo: { configuracoes: "atualizacoes" }, termos: "versao" },
  { titulo: "Configurações › Diagnóstico", alvo: { configuracoes: "diagnostico" }, termos: "erro problema" },
];

/** As ações da paleta, que a tela executa. */
export type Acao = "novo" | "perguntar-tela" | "painel";

const ACOES: ReadonlyArray<{
  readonly acao: Acao;
  readonly titulo: string;
  readonly detalhe?: string;
  readonly termos: string;
}> = [
  // O mesmo nome do "+ Novo" da lista: o Início, com o foco na caixa.
  {
    acao: "novo",
    titulo: "Novo",
    detalhe: "Começar no Início: uma pergunta ou uma tarefa",
    termos: "nova conversa pedido comecar pergunta",
  },
  { acao: "perguntar-tela", titulo: "Perguntar à IA sobre esta tela", termos: "conversar" },
  { acao: "painel", titulo: "Mostrar ou esconder o painel", termos: "ao lado" },
];

/** O que uma opção local faz ao ser escolhida. */
export type Destino =
  | { readonly tipo: "lugar"; readonly lugar: Lugar }
  | { readonly tipo: "tarefa"; readonly tarefa: Tarefa }
  | { readonly tipo: "conversa"; readonly conversa: ResumoConversa }
  | { readonly tipo: "trabalho"; readonly trabalho: TrabalhoDeModulo }
  | { readonly tipo: "acao"; readonly acao: Acao };

export interface OpcaoLocal {
  /** Única na paleta. */
  readonly chave: string;
  readonly titulo: string;
  readonly detalhe: string | null;
  /** O título é texto da pessoa (o de uma conversa), não do app. */
  readonly conteudo: boolean;
  readonly destino: Destino;
}

export type ChaveGrupoLocal = "trabalhos" | "tarefas" | "lugares" | "acoes";

export interface GrupoLocal {
  readonly chave: ChaveGrupoLocal;
  readonly titulo: string;
  readonly opcoes: ReadonlyArray<OpcaoLocal>;
}

/** As palavras da consulta, sem acento nem maiúscula. */
const palavrasDe = (texto: string) =>
  normalizar(texto)
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

/** Cada palavra da consulta começa alguma palavra dos textos ("conf" acha "Configurações"). */
export function casaPorPrefixo(consulta: string, ...textos: ReadonlyArray<string | undefined>): boolean {
  const procuradas = palavrasDe(consulta);
  if (procuradas.length === 0) return true;
  const palavras = palavrasDe(textos.filter(Boolean).join(" "));
  return procuradas.every((procurada) => palavras.some((palavra) => palavra.startsWith(procurada)));
}

const tempo = (iso: string) => {
  const t = new Date(iso).getTime();
  return Number.isNaN(t) ? Number.NEGATIVE_INFINITY : t;
};

/**
 * A consulta parece uma citação ("Res. 2/2026, art. 28", "LDB art 36", "Lei 9.394"): tem número e uma
 * barra ou uma palavra de citação. A paleta põe então a base antes dos grupos locais.
 */
export function pareceCitacao(consulta: string): boolean {
  if (!/\d/.test(consulta)) return false;
  // "nº", "n°" e "n. 5" antes de normalizar: sem o sinal, "no" é só a preposição.
  if (consulta.includes("/") || /n\s*[º°]|(?:^|[^\p{L}])n\.\s*\d/iu.test(consulta)) return true;
  return /(?:^|[^\p{L}])(?:arts?|artigos?|res|resolucao|lei|decreto|portaria|parecer|instrucao)(?![\p{L}])/u.test(
    normalizar(consulta),
  );
}

/** Uma conversa como opção da paleta: abre na origem, com ela no painel, ou na tela cheia. */
function opcaoDaConversa(
  conversa: ResumoConversa,
  catalogo: Catalogo,
  detalhes: ReadonlyArray<string | undefined>,
): OpcaoLocal {
  const titulo = nomeDaConversa(conversa, catalogo).titulo;
  return {
    chave: `conversa:${conversa.id}`,
    titulo: titulo ?? "Conversa sem mensagens",
    detalhe: [...detalhes, dataHora(conversa.atualizadaEm)].filter(Boolean).join(" · "),
    conteudo: titulo !== undefined,
    destino: { tipo: "conversa", conversa },
  };
}

function opcaoDoItem(item: ItemTrabalhos, catalogo: Catalogo): OpcaoLocal {
  const tarefa = tarefaDoItem(item, catalogo);
  if (item.tipo === "conversa") return opcaoDaConversa(item.conversa, catalogo, [tarefa]);
  return {
    chave: `trabalho:${item.trabalho.id}`,
    titulo: item.trabalho.titulo,
    detalhe: [tarefa, dataHora(item.usadoEm)].filter(Boolean).join(" · "),
    conteudo: true,
    destino: { tipo: "trabalho", trabalho: item.trabalho },
  };
}

/**
 * O trabalho achado pelo título de uma conversa dele dá, no lugar dele, as conversas que casaram: é a
 * conversa que a pessoa procura. O detalhe diz de que trabalho ela é ("Revisar um PPC · Técnico em
 * Enfermagem").
 */
function opcoesDoAchado(
  achado: { readonly item: ItemTrabalhos; readonly pelasFilhas: boolean },
  consulta: string,
  catalogo: Catalogo,
): ReadonlyArray<OpcaoLocal> {
  const { item } = achado;
  if (item.tipo === "conversa" || !achado.pelasFilhas) return [opcaoDoItem(item, catalogo)];
  const filhas = item.filhas.filter(
    (filha) => buscarNaLista([{ tipo: "conversa", conversa: filha, usadoEm: filha.atualizadaEm }], consulta).length > 0,
  );
  const doTrabalho = [tarefaDoItem(item, catalogo), item.trabalho.titulo];
  return filhas.map((filha) => opcaoDaConversa(filha, catalogo, doTrabalho));
}

function opcaoDaTarefa(tarefa: Tarefa): OpcaoLocal {
  const { abre } = tarefa;
  return {
    chave: `tarefa:${tarefa.id}`,
    titulo: tarefa.titulo,
    detalhe: abre.tipo === "link" ? dicaDoLink(abre) : tarefa.resumo,
    conteudo: false,
    destino: { tipo: "tarefa", tarefa },
  };
}

export interface FontesLocais {
  readonly trabalhos: ReadonlyArray<TrabalhoDeModulo>;
  /** As conversas gravadas; vazio enquanto carregam. */
  readonly conversas: ReadonlyArray<ResumoConversa>;
  readonly catalogo: Catalogo;
  /** No app do desktop (os avisos do sistema só existem lá). */
  readonly desktop: boolean;
}

/**
 * Os grupos locais que casam com a consulta, na ordem da paleta, só os que têm alguma opção. Os trabalhos
 * casam como na busca da lista (`buscarNaLista`: título, tarefa e arquivo, por trecho), e a conversa de uma
 * revisão, pelo título dela; as tarefas, os lugares e as ações, pelo começo das palavras. Com a consulta
 * vazia, os trabalhos mais recentes, as tarefas, os lugares principais e as ações.
 */
export function gruposLocais(
  consulta: string,
  fontes: FontesLocais,
  limite: number = palavrasDe(consulta).length === 0 ? LIMITE_LOCAL.vazia : LIMITE_LOCAL.consulta,
): ReadonlyArray<GrupoLocal> {
  const vazia = palavrasDe(consulta).length === 0;
  const { catalogo } = fontes;
  const ativos = [...separarTrabalhos(fontes.trabalhos, fontes.conversas).ativos].sort(
    (a, b) => tempo(b.usadoEm) - tempo(a.usadoEm),
  );
  const trabalhos = buscarNaLista(ativos, consulta, (item) => tarefaDoItem(item, catalogo))
    .flatMap((achado) => opcoesDoAchado(achado, consulta, catalogo))
    .slice(0, limite);
  const tarefas = (catalogo.fase === "pronto" ? catalogo.tarefas : [])
    .filter((tarefa) => casaPorPrefixo(consulta, tarefa.titulo))
    .slice(0, limite)
    .map(opcaoDaTarefa);
  const lugares = LUGARES.filter(
    (lugar) =>
      (fontes.desktop || lugar.soNoDesktop !== true) &&
      (vazia ? lugar.principal === true : casaPorPrefixo(consulta, lugar.titulo, lugar.termos)),
  )
    .slice(0, limite)
    .map((lugar): OpcaoLocal => ({
      chave: `lugar:${lugar.titulo}`,
      titulo: lugar.titulo,
      detalhe: null,
      conteudo: false,
      destino: { tipo: "lugar", lugar },
    }));
  const acoes = ACOES.filter((acao) => casaPorPrefixo(consulta, acao.titulo, acao.termos))
    .slice(0, limite)
    .map((acao): OpcaoLocal => ({
      chave: `acao:${acao.acao}`,
      titulo: acao.titulo,
      detalhe: acao.detalhe ?? null,
      conteudo: false,
      destino: { tipo: "acao", acao: acao.acao },
    }));
  const grupos: ReadonlyArray<GrupoLocal> = [
    { chave: "trabalhos", titulo: "Seus trabalhos", opcoes: trabalhos },
    { chave: "tarefas", titulo: "Tarefas", opcoes: tarefas },
    { chave: "lugares", titulo: "Ir para", opcoes: lugares },
    { chave: "acoes", titulo: "Ações", opcoes: acoes },
  ];
  return grupos.filter((grupo) => grupo.opcoes.length > 0);
}
