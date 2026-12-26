/**
 * A paleta: Ctrl+K (Cmd+K no macOS) em qualquer tela da moldura completa abre uma janela com um campo que leva
 * a tudo. Primeiro, o que o app acha sem o servidor, filtrado na hora (`destinos.ts`): os seus trabalhos (e as
 * conversas de uma revisão), as tarefas do catálogo, os lugares do app ("Ir para") e umas ações; com o campo
 * vazio, os trabalhos mais recentes, as tarefas, os lugares principais e as ações. Depois, a busca na base
 * inteira enquanto se digita (`explorarBuscar`), com os resultados agrupados por tipo (a citação reconhecida
 * primeiro). Os grupos locais vêm antes (até 3 por grupo com consulta): aparecem já na primeira tecla. A
 * consulta que parece citação ("Res. 2/2026, art. 28", `pareceCitacao`), e a que a base responde com uma
 * citação reconhecida antes de a pessoa mexer nas setas, põem a base antes. A opção ativa fica pela chave: a
 * resposta da base não a troca. É um combobox: as setas andam pelas opções, Enter abre, Esc fecha e devolve o
 * foco a quem o tinha. A tarefa abre como o cartão dela, o trabalho como a linha da lista, e a conversa na
 * origem dela, com a conversa no painel. O resultado com link `ifpr://` abre por `abrirLink`: numa tela de
 * trabalho (a revisão de PPC, a conversa), no painel do app, e a tela fica; nas outras, na página do
 * Explorar. Shift+Enter (ou Alt+clique) o abre no outro lugar. A reunião do Consepe, sem link, abre sempre na
 * página dela. Uma norma achada que tem tabela de correspondência traz, logo depois do grupo dela, "Comparar
 * com a sucessora" (ou "com a anterior"), que abre o modo Comparar; a comparação vem na resposta da busca,
 * junto com os grupos. O Comparar é tela cheia, também numa tela de trabalho: põe duas normas lado a lado, o
 * que o painel não cabe. A última linha, "Perguntar à IA" (ou ⌘J no campo), leva o texto digitado como
 * pergunta à conversa ao lado, com o contexto da tela.
 *
 * Sem IA e sem rede: a busca vai ao servidor local, que lê o `kb.sqlite`.
 */
import type { ComparacaoBusca, GrupoBusca, ResultadoBusca } from "@simplifica-if/contratos-app";
import { useNavigate, useRouter } from "@tanstack/react-router";
import {
  ArrowRightIcon,
  Columns2Icon,
  HistoryIcon,
  ListChecksIcon,
  type LucideIcon,
  MessageSquareIcon,
  SearchIcon,
  ZapIcon,
} from "lucide-react";
import {
  createContext,
  type KeyboardEvent,
  type ReactNode,
  use,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Spinner } from "../components/ui/spinner.tsx";
import { useAbrirConfiguracoes } from "../configuracoes/abrir.tsx";
import { type MensagemErro, mensagemDeErro } from "../conexao/erros.ts";
import { useApi, useApp } from "../contexto.tsx";
import { haDialogoAberto } from "../lib/camadas.ts";
import { ariaAtalho, ATALHO_CONVERSAR, ATALHO_PAINEL, eComando } from "../lib/teclado.ts";
import { abrirEmNovaJanela, ondeDoClique, useAbrirLink } from "../painel/abrirLink.ts";
import { contextoParaConversar, juntarPedidos } from "../painel/conversar.ts";
import { cn } from "../lib/utils.ts";
import { ponteDesktop } from "../ponte-desktop.ts";
import { abrirLinkDaTarefa, ROTAS_MODULO } from "../tarefas/abrir.ts";
import { rotaDaOrigem } from "../conversa/origem.ts";
import { useConversasGravadas } from "../trabalhos/ConversasGravadas.tsx";
import { estadoNovoPedido } from "../trabalhos/novoPedido.ts";
import { NOMES_TIPO } from "./colecoes.ts";
import { type Comparacao, comparacaoDaBusca } from "./comparar.ts";
import {
  type Acao,
  type ChaveGrupoLocal,
  type Destino,
  gruposLocais,
  type OpcaoLocal,
  pareceCitacao,
} from "./destinos.ts";
import { ICONES_TIPO } from "./icones.ts";

/** Resultados por grupo. */
const LIMITE = 6;
/** O tamanho máximo da consulta (o do `EntradaBusca` do servidor); o texto colado mais longo é cortado. */
export const MAXIMO_CONSULTA = 300;
/** A espera entre a tecla e a busca, para não buscar a cada letra de quem digita rápido. */
const ESPERA_MS = 70;

interface OpcoesPaleta {
  /** O resultado vai ao painel em qualquer tela, como numa tela de trabalho. */
  readonly aoLado?: boolean;
}

interface ContextoPaleta {
  /** Abre a paleta; já aberta, sem consulta nova (o menu Ver repete o ⌘K no macOS), fica como está. */
  readonly abrir: (consulta?: string, opcoes?: OpcoesPaleta) => void;
}

const Contexto = createContext<ContextoPaleta>({ abrir: () => undefined });

export function usePaleta(): ContextoPaleta {
  return use(Contexto);
}

/**
 * Uma opção da paleta: uma local (um trabalho, uma tarefa, um lugar, uma ação), um resultado da busca, a
 * comparação de uma norma achada ou perguntar à IA.
 */
type Opcao =
  | { readonly tipo: "local"; readonly local: OpcaoLocal }
  | { readonly tipo: "resultado"; readonly resultado: ResultadoBusca }
  | { readonly tipo: "comparar"; readonly comparacao: Comparacao }
  | { readonly tipo: "perguntar" };

interface SecaoPaleta {
  readonly chave: string;
  readonly titulo: string;
  readonly Icone: LucideIcon;
  readonly opcoes: ReadonlyArray<Opcao>;
}

/** O ID da norma de um link `ifpr://norma/…`; `null` em outro link. */
const normaDoLink = (link: string | null) =>
  link?.startsWith("ifpr://norma/") ? link.slice("ifpr://norma/".length).split("#")[0]! : null;

/**
 * Os grupos da busca e, depois do primeiro com uma norma comparável, as comparações das normas achadas
 * (`comparacoes`, que vêm na mesma resposta da busca).
 */
function secoesDaPaleta(grupos: ReadonlyArray<GrupoBusca>, comparacoes: ReadonlyArray<ComparacaoBusca>): SecaoPaleta[] {
  const comparaveis = new Set(comparacoes.flatMap((c) => [c.a, c.b]));
  const depoisDe =
    comparacoes.length === 0
      ? -1
      : grupos.findIndex(
          (g) =>
            (g.tipo === "norma" || g.tipo === "dispositivo") &&
            g.resultados.some((r) => comparaveis.has(normaDoLink(r.link) ?? "")),
        );
  const secoes: SecaoPaleta[] = grupos.map((g) => ({
    chave: g.tipo,
    titulo: NOMES_TIPO[g.tipo].grupo,
    Icone: ICONES_TIPO[g.tipo],
    opcoes: g.resultados.map((resultado) => ({ tipo: "resultado", resultado })),
  }));
  if (depoisDe >= 0) {
    secoes.splice(depoisDe + 1, 0, {
      chave: "comparar",
      titulo: "Comparar normas",
      Icone: Columns2Icon,
      opcoes: comparacoes.map((c) => ({ tipo: "comparar", comparacao: comparacaoDaBusca(c) })),
    });
  }
  return secoes;
}

const ICONES_LOCAIS: Readonly<Record<ChaveGrupoLocal, LucideIcon>> = {
  trabalhos: HistoryIcon,
  tarefas: ListChecksIcon,
  lugares: ArrowRightIcon,
  acoes: ZapIcon,
};

/** O título, a linha de contexto e o trecho de uma opção. */
function textosDaOpcao(o: Opcao): { titulo: string; detalhe: string | null; trecho: string | null; chave: string } {
  if (o.tipo === "perguntar") return { titulo: "Perguntar à IA", detalhe: null, trecho: null, chave: "perguntar" };
  if (o.tipo === "local")
    return { titulo: o.local.titulo, detalhe: o.local.detalhe, trecho: null, chave: `local:${o.local.chave}` };
  return o.tipo === "resultado"
    ? {
        titulo: o.resultado.titulo,
        detalhe: o.resultado.detalhe,
        trecho: o.resultado.trecho,
        chave: `${o.resultado.link ?? o.resultado.reuniao}:${o.resultado.titulo}`,
      }
    : {
        titulo: o.comparacao.titulo,
        detalhe: o.comparacao.detalhe,
        trecho: null,
        chave: `comparar:${o.comparacao.a}:${o.comparacao.b}`,
      };
}

/**
 * O nome da janela e do campo: o do botão que a abre (no cabeçalho, no painel e no menu Ver do desktop). O
 * alcance maior (as tarefas, os trabalhos, os lugares) vai no texto de exemplo e na dica do leitor de tela.
 */
const NOME_PALETA = "Buscar ou ir para…";

/** O atalho de uma ação que também tem tecla, à direita da linha. */
function AtalhoDaAcao({ acao }: { readonly acao: Acao }) {
  const atalho = acao === "painel" ? ATALHO_PAINEL : acao === "perguntar-tela" ? ATALHO_CONVERSAR : undefined;
  return atalho === undefined ? null : (
    <kbd className="shrink-0 font-sans text-micro text-muted-foreground">{atalho}</kbd>
  );
}

/** A resposta da última busca que voltou, com a consulta a que ela responde. */
type Resposta =
  | {
      readonly consulta: string;
      readonly grupos: ReadonlyArray<GrupoBusca>;
      readonly comparacoes: ReadonlyArray<ComparacaoBusca>;
      /** A base vai antes dos grupos locais: decidido na chegada, para não reordenar depois. */
      readonly naFrente: boolean;
    }
  | { readonly consulta: string; readonly erro: string };

/** A chave da opção "Perguntar à IA", a última. */
const CHAVE_PERGUNTAR = "perguntar";

/** O provedor: guarda a paleta aberta ou fechada e escuta Ctrl/Cmd+K na tela inteira. */
export function ProvedorPaleta({ children }: { readonly children: ReactNode }) {
  const [aberta, setAberta] = useState<{ readonly consulta: string; readonly aoLado: boolean } | null>(null);
  const abrir = useCallback(
    (consulta = "", opcoes: OpcoesPaleta = {}) =>
      setAberta((atual) => (atual !== null && consulta === "" ? atual : { consulta, aoLado: opcoes.aoLado ?? false })),
    [],
  );
  useEffect(() => {
    const aoTeclar = (evento: globalThis.KeyboardEvent) => {
      if (eComando(evento, "k")) {
        evento.preventDefault();
        if (haDialogoAberto()) return;
        setAberta((atual) => atual ?? { consulta: "", aoLado: false });
      }
    };
    window.addEventListener("keydown", aoTeclar);
    return () => window.removeEventListener("keydown", aoTeclar);
  }, []);
  const valor = useMemo(() => ({ abrir }), [abrir]);
  return (
    <Contexto value={valor}>
      {children}
      {aberta === null ? null : (
        <Paleta consultaInicial={aberta.consulta} sempreAoLado={aberta.aoLado} aoFechar={() => setAberta(null)} />
      )}
    </Contexto>
  );
}

function Paleta({
  consultaInicial,
  sempreAoLado,
  aoFechar,
}: {
  readonly consultaInicial: string;
  readonly sempreAoLado: boolean;
  readonly aoFechar: () => void;
}) {
  const api = useApi();
  const app = useApp();
  const { painel } = app;
  const navegar = useNavigate();
  const roteador = useRouter();
  const abrirLink = useAbrirLink();
  const abrirConfiguracoes = useAbrirConfiguracoes();
  // Lido ao abrir: a paleta é modal, e a tela não muda por baixo dela.
  const [aoLado] = useState(() => sempreAoLado || painel.emTelaDeTrabalho());
  const idLista = useId();
  const idTitulo = useId();
  const [consulta, setConsulta] = useState(consultaInicial);
  const [resposta, setResposta] = useState<Resposta | null>(null);
  // A opção ativa, pela chave, para não pular quando a base responde; `null`: a primeira, até a pessoa
  // mexer nas setas ou no mouse. A cópia em `mexeu` é lida na chegada da resposta.
  const [escolhida, setEscolhida] = useState<string | null>(null);
  const mexeu = useRef(false);
  const escolher = (chave: string | null) => {
    mexeu.current = chave !== null;
    setEscolhida(chave);
  };
  // A tarefa de link que o navegador não abriu: a paleta fica aberta e diz.
  const [erroLocal, setErroLocal] = useState<MensagemErro>();
  const gravadas = useConversasGravadas();
  const campo = useRef<HTMLInputElement>(null);
  const anterior = useRef<Element | null>(null);

  // O foco vai para o campo e volta, ao fechar, para quem o tinha. Volta num efeito de layout, antes dos
  // de quem monta no mesmo commit: o painel aberto pelo ↵ lê aí a origem do foco, para devolvê-lo depois.
  useLayoutEffect(() => {
    anterior.current = document.activeElement;
    campo.current?.focus();
    return () => {
      if (anterior.current instanceof HTMLElement && anterior.current.isConnected) anterior.current.focus();
    };
  }, []);

  const texto = consulta.slice(0, MAXIMO_CONSULTA).trim();
  useEffect(() => {
    if (texto === "") return;
    let vale = true;
    const espera = window.setTimeout(() => {
      api
        .chamar((cliente) => cliente.explorarBuscar({ consulta: texto, limite: LIMITE }))
        .then(
          (r) => {
            if (!vale) return;
            const { grupos, comparacoes } = r.dados;
            // A citação reconhecida (o servidor põe o trecho dela no topo) vai antes, se a pessoa ainda
            // não escolheu outra opção.
            const naFrente = pareceCitacao(texto) || (grupos[0]?.tipo === "dispositivo" && !mexeu.current);
            setResposta({ consulta: texto, grupos, comparacoes, naFrente });
          },
          (erro: unknown) => vale && setResposta({ consulta: texto, erro: mensagemDeErro(erro) }),
        );
    }, ESPERA_MS);
    return () => {
      vale = false;
      window.clearTimeout(espera);
    };
  }, [api, texto]);

  // enquanto a busca nova não volta, ficam os resultados da anterior
  const fase =
    texto === "" ? "vazia" : resposta?.consulta !== texto ? "buscando" : "erro" in resposta ? "falhou" : "pronta";
  const lida = texto !== "" && resposta !== null && "grupos" in resposta ? resposta : null;
  const { trabalhos, lista, catalogo } = gravadas;
  const locais = useMemo(
    (): ReadonlyArray<SecaoPaleta> =>
      gruposLocais(texto, {
        trabalhos,
        conversas: lista.fase === "pronta" ? lista.conversas : [],
        catalogo,
        desktop: ponteDesktop() !== undefined,
      }).map((g) => ({
        chave: `local-${g.chave}`,
        titulo: g.titulo,
        Icone: ICONES_LOCAIS[g.chave],
        opcoes: g.opcoes.map((local) => ({ tipo: "local", local })),
      })),
    [texto, trabalhos, lista, catalogo],
  );
  // A base antes dos locais, se a consulta parece citação; senão, como a resposta decidiu ao chegar.
  const baseNaFrente = pareceCitacao(texto) || lida?.naFrente === true;
  const secoes = useMemo(() => {
    const base = lida === null ? [] : secoesDaPaleta(lida.grupos, lida.comparacoes);
    return baseNaFrente ? [...base, ...locais] : [...locais, ...base];
  }, [locais, lida, baseNaFrente]);
  // "Perguntar à IA" é a última linha, depois que a busca responde.
  const comPergunta = fase === "pronta" || fase === "falhou";
  const itens = useMemo(
    (): ReadonlyArray<{ readonly opcao: Opcao; readonly chave: string }> => [
      ...secoes.flatMap((s) => s.opcoes.map((opcao) => ({ opcao, chave: `${s.chave}/${textosDaOpcao(opcao).chave}` }))),
      ...(comPergunta ? [{ opcao: { tipo: "perguntar" } as const, chave: CHAVE_PERGUNTAR }] : []),
    ],
    [secoes, comPergunta],
  );
  const atual = Math.max(
    0,
    itens.findIndex((item) => item.chave === escolhida),
  );
  const idOpcao = (i: number) => `${idLista}-opcao-${i}`;

  /**
   * Abre o resultado no lugar da tela (`abrirLink`), no outro, com `outro` (Shift+Enter, Alt+clique), ou numa
   * janela nova, com `janela` (⇧⌘-clique, só no desktop).
   */
  const abrirResultado = (r: ResultadoBusca, outro: boolean, janela: boolean) => {
    if (r.link !== null) {
      aoFechar();
      abrirLink(r.link, janela ? "janela" : aoLado === outro ? "tela" : "painel");
    } else if (r.reuniao !== null) {
      aoFechar();
      const destino = { to: "/explorar/reuniao", search: { id: r.reuniao } } as const;
      if (!(janela && abrirEmNovaJanela(roteador.buildLocation(destino).href))) void navegar(destino);
    }
  };

  /** A pergunta vai à conversa ao lado, com o contexto da tela; nada é enviado sem a pessoa. */
  const perguntar = () => {
    aoFechar();
    painel.conversar(juntarPedidos(contextoParaConversar(app), { texto: consulta.trim() }));
  };

  /** Vai a uma rota do app, ou a abre numa janela nova, com `janela` (⇧⌘-clique, só no desktop). */
  const irPara = (href: string, janela: boolean) => {
    aoFechar();
    if (!(janela && abrirEmNovaJanela(href))) void navegar({ href });
  };

  /** Uma opção local: a tarefa abre como o cartão dela (`CartaoTarefa.tsx`), o trabalho como a linha da lista. */
  const abrirLocal = (destino: Destino, janela: boolean) => {
    switch (destino.tipo) {
      case "lugar": {
        const { alvo } = destino.lugar;
        if ("configuracoes" in alvo) {
          aoFechar();
          abrirConfiguracoes(alvo.configuracoes);
          return;
        }
        const { para, hash } = alvo;
        irPara(roteador.buildLocation({ to: para, ...(hash === undefined ? {} : { hash }) }).href, janela);
        return;
      }
      case "tarefa": {
        const { abre, id } = destino.tarefa;
        if (abre.tipo === "link") {
          setErroLocal(undefined);
          void abrirLinkDaTarefa(abre.url).then((erro) => (erro === undefined ? aoFechar() : setErroLocal(erro)));
          return;
        }
        const alvo =
          abre.tipo === "modulo"
            ? roteador.buildLocation({ to: ROTAS_MODULO[abre.modulo] })
            : roteador.buildLocation({ to: "/tarefa/$nome", params: { nome: id } });
        irPara(alvo.href, janela);
        return;
      }
      case "conversa": {
        const { conversa } = destino;
        // Na origem, com a conversa no painel; sem ela, na tela cheia (como a linha da lista).
        const href =
          rotaDaOrigem(conversa) ?? roteador.buildLocation({ to: "/conversa", search: { id: conversa.id } }).href;
        irPara(href, janela);
        return;
      }
      case "trabalho":
        irPara(destino.trabalho.rota, janela);
        return;
      case "acao":
        aoFechar();
        if (destino.acao === "painel") painel.alternar();
        else if (destino.acao === "perguntar-tela") painel.conversar(contextoParaConversar(app));
        else
          // Como o "+ Novo" da lista: o Início com o foco na caixa, também quando já se está nele.
          void navegar({
            to: "/",
            replace: roteador.state.location.pathname === "/",
            state: (anterior) => ({ ...anterior, ...estadoNovoPedido() }),
          });
        return;
    }
  };

  // o Comparar é tela cheia, também numa tela de trabalho: duas normas lado a lado não cabem no painel
  const abrirOpcao = (o: Opcao, outro = false, janela = false) => {
    if (o.tipo === "perguntar") {
      perguntar();
      return;
    }
    if (o.tipo === "local") {
      abrirLocal(o.local.destino, janela);
      return;
    }
    if (o.tipo === "comparar") {
      aoFechar();
      const destino = { to: "/explorar/comparar", search: { a: o.comparacao.a, b: o.comparacao.b } } as const;
      if (!(janela && abrirEmNovaJanela(roteador.buildLocation(destino).href))) void navegar(destino);
      return;
    }
    abrirResultado(o.resultado, outro, janela);
  };

  const aoTeclar = (evento: KeyboardEvent<HTMLInputElement>) => {
    if (eComando(evento.nativeEvent, "j")) {
      evento.preventDefault();
      perguntar();
    } else if (evento.key === "ArrowDown" || evento.key === "ArrowUp") {
      evento.preventDefault();
      if (itens.length === 0) return;
      const passo = evento.key === "ArrowDown" ? 1 : -1;
      escolher(itens[(atual + passo + itens.length) % itens.length]!.chave);
    } else if (evento.key === "Enter") {
      evento.preventDefault();
      const o = itens[atual];
      if (o !== undefined) abrirOpcao(o.opcao, evento.shiftKey);
    } else if (evento.key === "Escape") {
      evento.preventDefault();
      aoFechar();
    }
  };

  // o resultado ativo fica à vista ao andar com as setas
  useEffect(() => {
    document.getElementById(idOpcao(atual))?.scrollIntoView({ block: "nearest" });
  });

  // a posição de cada seção em `itens`, na mesma ordem em que ele junta as opções
  const inicioDaSecao = (n: number) => secoes.slice(0, n).reduce((soma, s) => soma + s.opcoes.length, 0);
  const total = itens.length;
  // "Perguntar à IA" é a última
  const iPergunta = total - 1;
  // o anúncio conta as opções locais e os resultados da busca, não as comparações oferecidas
  const resultados = lida === null ? 0 : lida.grupos.reduce((n, g) => n + g.resultados.length, 0);
  const daLista = locais.reduce((n, s) => n + s.opcoes.length, 0);
  const achados = resultados + daLista;
  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 p-4 pt-[12vh]"
      onMouseDown={(evento) => {
        if (evento.target === evento.currentTarget) aoFechar();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={idTitulo}
        className="flex max-h-[70vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-border bg-card text-card-foreground shadow-2xl"
        onKeyDown={(evento) => {
          // o foco fica na janela: Tab volta ao campo
          if (evento.key === "Tab") {
            evento.preventDefault();
            campo.current?.focus();
          }
        }}
      >
        <h2 id={idTitulo} className="sr-only">
          {NOME_PALETA}
        </h2>
        <div className="flex items-center gap-2 border-border border-b px-4">
          <SearchIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
          <input
            ref={campo}
            role="combobox"
            aria-label={NOME_PALETA}
            aria-expanded={total > 0}
            aria-controls={idLista}
            aria-autocomplete="list"
            aria-activedescendant={total > 0 ? idOpcao(atual) : undefined}
            aria-describedby={`${idLista}-dica`}
            placeholder="Um trabalho, uma tarefa, um lugar do app, uma norma, um curso ou uma citação"
            value={consulta}
            maxLength={MAXIMO_CONSULTA}
            onChange={(evento) => {
              setConsulta(evento.currentTarget.value.slice(0, MAXIMO_CONSULTA));
              escolher(null);
              setErroLocal(undefined);
            }}
            onKeyDown={aoTeclar}
            className="h-12 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground/80 sm:text-sm"
          />
          {fase === "buscando" ? <Spinner size="sm" /> : null}
          <kbd className="hidden rounded border border-border px-1.5 text-muted-foreground text-micro sm:inline">
            Esc
          </kbd>
        </div>
        <span id={`${idLista}-dica`} className="sr-only">
          Busca também nas tarefas e nos seus trabalhos, e leva aos lugares do app.{" "}
          {aoLado
            ? "Use as setas para escolher um resultado. Enter abre ao lado, e Shift+Enter, na tela. Esc fecha."
            : "Use as setas para escolher um resultado. Enter abre na tela, e Shift+Enter, ao lado. Esc fecha."}
        </span>
        <p role="status" className="sr-only">
          {fase === "pronta" ? (achados === 0 ? "Nenhum resultado" : `${achados} resultados`) : ""}
        </p>
        <div id={idLista} role="listbox" aria-label="Resultados" className="min-h-0 overflow-y-auto px-2 pb-2">
          {secoes.map((g, n) => {
            const inicio = inicioDaSecao(n);
            const idGrupo = `${idLista}-${g.chave}`;
            const Icone = g.Icone;
            return (
              <div key={g.chave} role="group" aria-labelledby={idGrupo}>
                {/* o título fica preso no topo enquanto o grupo dele rola */}
                <p
                  id={idGrupo}
                  role="presentation"
                  className="sticky top-0 z-10 flex items-center gap-2 bg-card px-2 pt-3 pb-1.5 font-semibold text-foreground text-micro"
                >
                  <Icone aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
                  {g.titulo}
                  <span aria-hidden className="ml-1 h-px flex-1 bg-border" />
                </p>
                {g.opcoes.map((o, k) => {
                  const i = inicio + k;
                  const r = textosDaOpcao(o);
                  return (
                    <div
                      key={r.chave}
                      id={idOpcao(i)}
                      role="option"
                      aria-selected={i === atual}
                      tabIndex={-1}
                      onMouseMove={() => {
                        if (i !== atual) escolher(itens[i]!.chave);
                      }}
                      onClick={(evento) => {
                        const onde = ondeDoClique(evento);
                        abrirOpcao(o, onde === "outro", onde === "janela");
                      }}
                      className={cn(
                        // a margem de rolagem é a altura do título preso, que senão cobre o item ativo
                        "cursor-pointer scroll-mt-9 rounded-lg px-2 py-1.5 text-sm",
                        i === atual ? "bg-accent text-accent-foreground" : "",
                      )}
                    >
                      <span className="flex items-baseline gap-2">
                        <span
                          className="min-w-0 flex-1 truncate font-medium"
                          data-conteudo={o.tipo === "local" && o.local.conteudo ? "" : undefined}
                        >
                          {r.titulo}
                        </span>
                        {o.tipo === "local" && o.local.destino.tipo === "acao" ? (
                          <AtalhoDaAcao acao={o.local.destino.acao} />
                        ) : null}
                        {i === atual && o.tipo === "resultado" && o.resultado.link !== null ? (
                          <span aria-hidden className="shrink-0 text-muted-foreground text-micro">
                            {aoLado ? "↵ abre ao lado · ⇧↵ na tela" : "↵ abre na tela · ⇧↵ ao lado"}
                          </span>
                        ) : null}
                      </span>
                      {r.detalhe ? (
                        <span className="block truncate text-muted-foreground text-micro">{r.detalhe}</span>
                      ) : null}
                      {r.trecho ? (
                        <span className="line-clamp-2 font-serif text-muted-foreground text-small" data-conteudo>
                          {r.trecho}
                        </span>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            );
          })}
          {!comPergunta ? null : (
            <div role="group" aria-label="Perguntar à IA" className="border-border border-t pt-1">
              <div
                id={idOpcao(iPergunta)}
                role="option"
                aria-selected={iPergunta === atual}
                aria-keyshortcuts={ariaAtalho("J")}
                tabIndex={-1}
                onMouseMove={() => {
                  if (iPergunta !== atual) escolher(CHAVE_PERGUNTAR);
                }}
                onClick={perguntar}
                className={cn(
                  "flex cursor-pointer items-baseline gap-2 rounded-lg px-2 py-1.5 text-sm",
                  iPergunta === atual ? "bg-accent text-accent-foreground" : "",
                )}
              >
                <MessageSquareIcon aria-hidden className="size-3.5 shrink-0 self-center text-muted-foreground" />
                <span className="min-w-0 flex-1 truncate">
                  <span className="font-medium">Perguntar à IA</span>{" "}
                  <span className="text-muted-foreground" data-conteudo>
                    “{texto}”
                  </span>
                </span>
                <kbd className="shrink-0 font-sans text-micro text-muted-foreground">{ATALHO_CONVERSAR}</kbd>
              </div>
            </div>
          )}
          {erroLocal === undefined ? null : (
            <p role="alert" className="px-2 py-3 text-destructive-foreground text-sm">
              {erroLocal.texto}
            </p>
          )}
          {fase === "vazia" ? (
            <p className="px-2 py-3 text-muted-foreground text-sm">
              Digite para buscar também na base: um curso, um campus, uma norma, um assunto dos PPCs ou uma citação
              (“LDB, art. 36”).
            </p>
          ) : fase === "pronta" && resultados === 0 ? (
            <p className="px-2 py-3 text-muted-foreground text-sm">
              {daLista === 0 ? "Nada encontrado. Tente outras palavras." : "Nada na base para esta busca."}
            </p>
          ) : resposta !== null && "erro" in resposta && fase === "falhou" ? (
            <p role="alert" className="px-2 py-3 text-destructive-foreground text-sm">
              Não foi possível buscar: {resposta.erro}
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
