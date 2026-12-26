// @effect-diagnostics nodeBuiltinImport:off -- processo principal do Electron, sem runtime Effect (ver README)
/**
 * A atualização do próprio app, no fluxo do T3 Code (`apps/desktop/src/updates/DesktopUpdates.ts`), com o
 * download automático: o app procura sozinho, baixa em segundo plano, e a pessoa só clica em "Reiniciar
 * para atualizar". Nada se instala sem esse clique, nem ao sair: no Windows, um instalador iniciado
 * enquanto o computador desliga pode parar no meio.
 *
 * Aqui ficam o estado, os horários e a ordem dos passos, sem Electron; quem fala com o `electron-updater`
 * é `atualizadorEletron.ts`. O servidor só para depois de `preparar`, que é o que mais pode falhar (no
 * macOS, a assinatura), e volta se a instalação não começar.
 */
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import type { EstadoAtualizacaoApp } from "@simplifica-if/contratos-app/ponte";

/** A primeira procura espera o app abrir; as seguintes, de hora em hora. */
export const ESPERA_PRIMEIRA_MS = 15_000;
export const INTERVALO_MS = 60 * 60_000;
/** Depois de o computador acordar, a rede leva um pouco a voltar. */
export const ESPERA_AO_ACORDAR_MS = 30_000;
/** Pedida a instalação, o app fecha em instantes; passado isto, ela não começou. */
export const ESPERA_INSTALAR_MS = 60_000;

export type CanalApp = "beta" | "estavel";

/** O que se usa do `electron-updater`. */
export interface Atualizador {
  /** A versão mais nova que a instalada, anunciada e assinada no `canal`, ou `undefined`. */
  procurar(canal: CanalApp): Promise<string | undefined>;
  /** Baixa e confere a versão achada na última procura. */
  baixar(aoAvancar: (percentual: number) => void): Promise<void>;
  /** O arquivo da versão baixada segue no disco (um antivírus pode tê-lo apagado). */
  baixada(): boolean;
  /** Confere que a versão baixada pode ser instalada, com o app ainda de pé. */
  preparar(): Promise<void>;
  /** Instala, fecha o app e o reabre; se a instalação não começar, chama `aoFalhar` e não fecha o app. */
  instalar(aoFalhar: (erro: unknown) => void): void;
}

export interface DependenciasAtualizacaoApp {
  /** `undefined`: este app não se atualiza. */
  readonly atualizador: Atualizador | undefined;
  /** O canal em uso, lido a cada procura: a pessoa o troca na tela. */
  readonly canal: () => CanalApp;
  readonly aoMudar: (estado: EstadoAtualizacaoApp) => void;
  /** Grava onde a pessoa estava e encerra o servidor; rejeita se o app já está saindo. */
  readonly encerrar: () => Promise<void>;
  /** Desfaz `encerrar`: o app continua aberto. Termina com o servidor de volta (ou o erro dele à vista). */
  readonly retomar: () => Promise<void>;
  readonly registrar: (mensagem: string) => void;
  readonly agora: () => Date;
  /** Agenda `acao` depois de `ms`; devolve o cancelamento. */
  readonly adiar: (acao: () => void, ms: number) => () => void;
}

export interface AtualizacaoApp {
  estado(): EstadoAtualizacaoApp;
  /** Agenda a primeira procura. */
  iniciar(): void;
  /** O computador acordou: os horários agendados podem ter passado. */
  aoAcordar(): void;
  /** Procura e, com versão nova, baixa. Uma pronta do canal em uso fica, salvo se não instalou. Nunca rejeita. */
  procurar(): Promise<void>;
  /** Instala a versão pronta e reabre o app. Nunca rejeita: a falha fica no estado. */
  reiniciar(): Promise<void>;
}

const texto = (erro: unknown): string => (erro instanceof Error ? erro.message : String(erro));

export function criarAtualizacaoApp(dependencias: DependenciasAtualizacaoApp): AtualizacaoApp {
  const { atualizador, registrar } = dependencias;
  let estado: EstadoAtualizacaoApp =
    atualizador === undefined ? { fase: "desligada" } : { fase: "em-dia", conferidaEm: null };
  /** O canal de onde veio a versão pronta: trocado, ela não vale mais. */
  let canalDaPronta: CanalApp | undefined;
  let emCurso: Promise<void> | undefined;
  let cancelarProxima = () => {};

  const mudar = (novo: EstadoAtualizacaoApp) => {
    estado = novo;
    dependencias.aoMudar(novo);
  };

  const agendar = (ms: number) => {
    cancelarProxima();
    cancelarProxima = dependencias.adiar(() => void procurar(), ms);
  };

  /** Uma procura e o download; devolve `false` se o canal mudou no meio e é preciso procurar de novo. */
  const conferir = async (nativo: Atualizador): Promise<boolean> => {
    const canal = dependencias.canal();
    mudar({ fase: "procurando" });
    const versao = await nativo.procurar(canal);
    if (dependencias.canal() !== canal) return false;
    if (versao === undefined) {
      mudar({ fase: "em-dia", conferidaEm: dependencias.agora().toISOString() });
      return true;
    }
    registrar(`atualização do app: baixando a versão ${versao}`);
    mudar({ fase: "baixando", versao, percentual: 0 });
    await nativo.baixar((valor) => {
      const percentual = Math.min(100, Math.max(0, Math.floor(valor)));
      // Um aviso por ponto percentual, não um por pedaço baixado.
      if (estado.fase === "baixando" && percentual > estado.percentual) mudar({ fase: "baixando", versao, percentual });
    });
    if (dependencias.canal() !== canal) return false;
    canalDaPronta = canal;
    registrar(`atualização do app: a versão ${versao} está pronta`);
    mudar({ fase: "pronta", versao, falha: null });
    return true;
  };

  const procurar = (): Promise<void> => {
    if (atualizador === undefined || estado.fase === "reiniciando") return Promise.resolve();
    if (emCurso !== undefined) return emCurso;
    // Uma pronta que não instalou pode já ter sido corrigida por outra versão.
    if (estado.fase === "pronta" && estado.falha === null && canalDaPronta === dependencias.canal()) {
      agendar(INTERVALO_MS);
      return Promise.resolve();
    }
    // Chegando aqui pronta e do canal em uso, ela não instalou: sem rede para achar outra, continua valendo.
    const anterior = estado.fase === "pronta" ? estado : undefined;
    emCurso = (async () => {
      try {
        while (!(await conferir(atualizador))) registrar("atualização do app: o canal mudou; procurando de novo");
      } catch (erro) {
        registrar(`atualização do app: falhou: ${texto(erro)}`);
        // Começado outro download, o arquivo da anterior já não está garantido.
        const vale = estado.fase === "procurando" && canalDaPronta === dependencias.canal();
        mudar(anterior !== undefined && vale ? anterior : { fase: "erro", detalhe: texto(erro) });
      } finally {
        emCurso = undefined;
        agendar(INTERVALO_MS);
      }
    })();
    return emCurso;
  };

  const falhar = (versao: string, erro: unknown) => {
    registrar(`atualização do app: a versão ${versao} não foi instalada: ${texto(erro)}`);
    mudar({ fase: "pronta", versao, falha: texto(erro) });
    // Um horário que venceu durante o "Reiniciando…" não procurou nem agendou o seguinte.
    agendar(INTERVALO_MS);
  };

  const reiniciar = async (): Promise<void> => {
    if (atualizador === undefined || estado.fase !== "pronta") return;
    // O canal trocado em outra janela: a versão pronta é do canal antigo.
    if (canalDaPronta !== dependencias.canal()) return procurar();
    const { versao } = estado;
    if (!atualizador.baixada()) {
      // Baixa de novo com a pílula à vista, em vez de esperar o download atrás de "Reiniciando…".
      falhar(versao, new Error("o arquivo baixado não está mais neste computador"));
      return procurar();
    }
    registrar(`atualização do app: instalando a versão ${versao}`);
    mudar({ fase: "reiniciando", versao });
    try {
      await atualizador.preparar();
      await dependencias.encerrar();
    } catch (erro) {
      falhar(versao, erro);
      return;
    }
    let desistiu = false;
    const desistir = (erro: unknown) => {
      if (desistiu) return;
      desistiu = true;
      cancelarEspera();
      // O botão só volta com o servidor de pé: um clique no meio encerraria um servidor ainda subindo.
      void dependencias
        .retomar()
        .catch((outro: unknown) => registrar(`atualização do app: o servidor não voltou: ${texto(outro)}`))
        .then(() => falhar(versao, erro));
    };
    const cancelarEspera = dependencias.adiar(
      () => desistir(new Error("a instalação não começou a tempo")),
      ESPERA_INSTALAR_MS,
    );
    try {
      atualizador.instalar(desistir);
    } catch (erro) {
      desistir(erro);
    }
  };

  return {
    estado: () => estado,
    iniciar: () => {
      if (atualizador !== undefined) agendar(ESPERA_PRIMEIRA_MS);
    },
    aoAcordar: () => {
      if (atualizador !== undefined && emCurso === undefined) agendar(ESPERA_AO_ACORDAR_MS);
    },
    procurar,
    reiniciar,
  };
}

/**
 * O feed do app no canal, a mesma pasta do manifesto da base (`latest-mac.yml` e `latest.yml`), ou
 * `undefined` se o modelo não serve: só `https`, ou `http` nesta máquina (os testes). A assinatura do anúncio
 * impede uma versão falsa, mas não que alguém no caminho sirva um anúncio antigo e segure a pessoa nele.
 */
export function feedDoApp(modelo: string | null | undefined, canal: CanalApp): string | undefined {
  if (modelo === null || modelo === undefined || !URL.canParse(modelo)) return undefined;
  const url = new URL(modelo.replaceAll("{canal}", canal));
  const local = url.protocol === "http:" && ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname);
  if (url.protocol !== "https:" && !local) return undefined;
  return url.href.endsWith("/") ? url.href : `${url.href}/`;
}

/** O canal que o servidor gravou (`atualizacao.json`, `@simplifica-if/atualizacao/local`), ou o padrão. */
export function canalGravado(pasta: string | undefined, padrao: CanalApp): CanalApp {
  if (pasta === undefined) return padrao;
  try {
    const lido: unknown = JSON.parse(NodeFS.readFileSync(NodePath.join(pasta, "atualizacao.json"), "utf-8"));
    const canal = typeof lido === "object" && lido !== null && "canal" in lido ? lido.canal : undefined;
    return canal === "beta" || canal === "estavel" ? canal : padrao;
  } catch {
    return padrao;
  }
}
