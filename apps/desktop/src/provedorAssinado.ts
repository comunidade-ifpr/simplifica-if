// @effect-diagnostics globalDate:off -- processo principal do Electron, sem runtime Effect (ver README)
/**
 * O provider do `electron-updater` que só acredita num anúncio assinado pela fábrica
 * (`@simplifica-if/atualizacao/anuncio-app`). Troca só a leitura do anúncio: o texto conferido é o mesmo que
 * se interpreta, e dele saem a versão oferecida e o sha512 com que o `electron-updater` confere o arquivo
 * baixado, inteiro ou em partes. O resto (qual arquivo do anúncio serve a este sistema, o blockmap) é o do
 * `GenericProvider`.
 */
import { conferirAnuncio } from "@simplifica-if/atualizacao/anuncio-app";
import { type ChavePublica, SUFIXO_ASSINATURA } from "@simplifica-if/atualizacao/minisign";
import type { AppUpdater, UpdateInfo } from "electron-updater";
import { GenericProvider } from "electron-updater/out/providers/GenericProvider.js";
import { parseUpdateInfo, type ProviderRuntimeOptions } from "electron-updater/out/providers/Provider.js";

export interface FeedAssinado {
  /** A pasta do canal, terminada em `/`. */
  readonly url: string;
  readonly canal: string;
  readonly chaves: ReadonlyArray<ChavePublica>;
}

class ProvedorAssinado extends GenericProvider {
  readonly #feed: FeedAssinado;

  constructor(feed: FeedAssinado, atualizador: AppUpdater, opcoes: ProviderRuntimeOptions) {
    // Um intervalo por pedido: o GitHub Releases recusa vários (501), e o download parcial viraria o do
    // arquivo inteiro. Num provider `custom`, o `useMultipleRangeRequest` do feed não vale: só este.
    super({ provider: "generic", url: feed.url }, atualizador, { ...opcoes, isUseMultipleRangeRequest: false });
    this.#feed = feed;
  }

  /** Lança, com o motivo, se o anúncio não tem assinatura ou ela não vale para este canal e este sistema. */
  override async getLatestVersion(): Promise<UpdateInfo> {
    // `latest` sempre: o nosso canal é a pasta do feed, não o nome do yml.
    const arquivo = `${this.getDefaultChannelName()}.yml`;
    const url = this.#semCache(arquivo);
    const texto = (await this.httpRequest(url)) ?? "";
    const assinatura = await this.httpRequest(this.#semCache(`${arquivo}${SUFIXO_ASSINATURA}`)).catch(
      (erro: unknown) => {
        if ((erro as { readonly statusCode?: unknown }).statusCode !== 404) throw erro;
        throw new Error(`${arquivo} recusado: sem assinatura`, { cause: erro });
      },
    );
    return conferirAnuncio({
      ...this.#feed,
      arquivo,
      texto,
      assinatura: assinatura ?? "",
      interpretar: (conferido) => parseUpdateInfo(conferido, arquivo, url),
    });
  }

  /** Como o `GenericProvider` pede o anúncio: a consulta nova passa por cima de um cache no caminho. */
  #semCache(arquivo: string): URL {
    const url = new URL(arquivo, this.#feed.url);
    url.search = `noCache=${Date.now().toString(32)}`;
    return url;
  }
}

/** O feed para o `setFeedURL`. */
export const feedAssinado = (feed: FeedAssinado) => ({
  provider: "custom" as const,
  updateProvider: class extends ProvedorAssinado {
    constructor(_opcoes: unknown, atualizador: AppUpdater, opcoes: ProviderRuntimeOptions) {
      super(feed, atualizador, opcoes);
    }
  },
});
