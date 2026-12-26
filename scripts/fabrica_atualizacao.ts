#!/usr/bin/env node
/**
 * A fábrica da atualização (M1.10). Roda no computador de quem publica, nunca no app.
 *
 *   pnpm fabrica gerar-chave --saida ~/.simplifica-fabrica          # uma vez: o par minisign (fora do repositório)
 *   pnpm fabrica canal [--versao 2026.11.20] [--repositorio dono/repo | --manifesto-publicado <beta.json> | --primeira-publicacao]
 *        [--anterior <kb.sqlite>]… [--mesmas-fontes]
 *   pnpm fabrica promover --de beta --para estavel --versao 2026.11.20 --repositorio dono/repo [--primeira-publicacao]
 *        # só o manifesto, os mesmos pacotes; conferido contra o publicado no canal de destino
 *   pnpm fabrica publicar --canal beta --versao 2026.11.20 --repositorio dono/repo [--executar]
 *   pnpm fabrica anunciar-app --canal beta --versao 0.2.0 [--repositorio dono/repo]   # assina os latest*.yml do dist
 *   pnpm fabrica publicar-app --canal beta --versao 0.2.0 --repositorio dono/repo [--executar]
 *   pnpm fabrica propor-novidades --de <kb anterior> --para <kb nova> [--versao 2026.11.20]
 *
 * `canal` (só o beta) escolhe a versão, se não vier `--versao` (a data de hoje, com `.N` se o dia já tem
 * versão guardada), recusa a versão sem mudança nas fontes (`fontes_sha256` igual ao da última
 * guardada; `--mesmas-fontes` publica assim mesmo, para levar só as skills ou o catálogo de tarefas), compila o `kb.sqlite` publicável do commit (`git archive HEAD` numa pasta à parte,
 * nunca o disco: arquivo não rastreado, ignorado ou modificado fica de fora) com `--versao` e `--commit`,
 * sem canal (o canal é do manifesto, não do banco; promover não muda a base) (o build é
 * determinístico: o mesmo commit refaz o mesmo banco), recusa fonte não classificada, empacota a base
 * (zstd 19), os patches das versões anteriores guardadas em `tmp/fabrica/bases/` (ou das dadas em
 * `--anterior`), as skills do app (`catalogo/skills/`, um pacote por skill) e as novidades da versão, põe
 * no manifesto o catálogo de tarefas inteiro (`catalogo/tarefas/*.yaml`) e os nomes das skills retiradas
 * (`catalogo/skills/retiradas.yaml`, só de acréscimos), e assina o manifesto. As guardas comparam com o
 * manifesto publicado do canal (assinado; baixado de `--repositorio` ou lido de `--manifesto-publicado`;
 * sem ele, só com `--primeira-publicacao`, que exige o canal vazio, o 404 do manifesto) e
 * com os registros de `tmp/fabrica/bases/<versao>.json`: a versão nova é maior que a publicada, o commit
 * descende do publicado e não tem data anterior à dele (nem no futuro), as retiradas não encolhem, a versão
 * de uma skill não desce, e a mesma versão tem o mesmo conteúdo. O banco
 * compila num temporário e só vai para `tmp/fabrica/bases/` com o registro, no fim. Saída em
 * `tmp/fabrica/<canal>-<versao>/`.
 *
 * A chave secreta vem do arquivo em `SIMPLIFICA_MINISIGN_CHAVE` (fora do repositório), pelo `Config`
 * (ambiente ou `.env.local` da raiz). A senha é pedida no terminal, sem aparecer; só sem terminal vem de
 * `SIMPLIFICA_MINISIGN_SENHA`. Ela fica `Redacted` até a leitura da chave, e `gerar-chave` não gera chave
 * sem senha. O script se recusa a ler ou gravar chave dentro do checkout.
 *
 * `anunciar-app` está para `publicar-app` como `canal` para `publicar`: assina, com a mesma chave, os
 * `latest*.yml` do `dist` do desktop em `tmp/fabrica/app-<canal>-<versao>/`, e o `publicar-app` só confere e
 * publica, sem chave nem senha.
 *
 * Com `--repositorio`, o que `canal`, `promover` e `anunciar-app` geram é para publicar: a chave tem de estar
 * entre as que o app aceita (`politica-atualizacao.ts`), e o commit do `canal`, na `main` publicada
 * (`origin/main`). O `canal` e o `anunciar-app` sem ele são ensaio: nenhuma das duas conferências se aplica,
 * e tudo fica em `tmp/fabrica/ensaio/`, onde o `promover`, o `publicar` e o `publicar-app` não procuram e a
 * publicação de verdade não vê.
 *
 * `publicar` mostra (ou, com `--executar`, roda) os comandos `gh release` da hospedagem decidida
 * (GitHub Releases do próprio repositório; ver `packages/atualizacao/src/hospedagem.ts`). O `gh` é ferramenta de quem
 * publica; o app só baixa pelos links diretos. Os comandos saem de funções puras
 * (`comandosPublicacao`, `comandosPublicacaoApp`). Uma publicação interrompida se repete com o mesmo
 * comando: o release da versão que já existe se confere e se completa (`retomarRelease`), nunca se troca.
 *
 * As funções de `@simplifica-if/atualizacao` são síncronas e lançam `Error` com o motivo; aqui elas
 * viram `EtapaFalhou`, cuja mensagem diz a etapa e cujo `cause` guarda o motivo, que o ponto de
 * entrada mostra a quem publica.
 */
import * as Config from "effect/Config";
import * as Console from "effect/Console";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Terminal from "effect/Terminal";
import * as Command from "effect/cli/Command";
import * as Flag from "effect/cli/Flag";
import * as Prompt from "effect/cli/Prompt";
import * as ChildProcess from "effect/process/ChildProcess";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";
import { CANAIS_DISTRIBUICAO } from "@simplifica-if/kb/canal";
import { arquivosFonte } from "@simplifica-if/kb/db/fontes";
import { lerPastaSkills } from "@simplifica-if/mcp/skills";
import { contribuidoresParaOCanal } from "@simplifica-if/mcp/contribuidores";
import {
  conferirAbertura,
  conferirAppMinimo,
  conferirContribuidores,
  lerPastaTarefas,
  tarefasParaOCanal,
} from "@simplifica-if/mcp/tarefas";
import {
  APP_MINIMO_PADRAO,
  conferirContraPublicado,
  gerarCanal,
  lerManifestoPublicado,
  promoverManifesto,
  type PublicacaoAnterior,
  type SkillDaFabrica,
} from "@simplifica-if/atualizacao/fabrica";
import { ARQUIVOS_ANUNCIO, assinarAnuncio, conferirAnuncio } from "@simplifica-if/atualizacao/anuncio-app";
import {
  type AnuncioLido,
  feedGitHub,
  lerAnuncio,
  reescreverLatestYml,
  TAG_APP,
  TAG_BASE,
  TAG_CANAL,
  urlPacoteBase,
  validarRepositorio,
  versaoAnunciada,
} from "@simplifica-if/atualizacao/hospedagem";
import { fontesNaoClassificadas } from "@simplifica-if/atualizacao/fontes";
import { lerInfoBanco } from "@simplifica-if/atualizacao/local";
import {
  arquivoManifesto,
  type Canal,
  codificarManifesto,
  atende,
  compararVersoes,
  LIMITE_MANIFESTO,
  type Manifesto,
  problemaDataCommit,
  Semver,
  VersaoBase,
} from "@simplifica-if/atualizacao/manifesto";
import type { ChavePublica } from "@simplifica-if/atualizacao/minisign";
import { sha256, sha512 } from "@simplifica-if/atualizacao/pesado";
import { baixar, conferirManifesto, layerHttp, urlManifesto, urlNoCanal } from "@simplifica-if/atualizacao/remoto";
import {
  escreverChavePublica,
  escreverChaveSecreta,
  estaCifrada,
  gerarChaves,
  idHex,
  lerChavePublica,
  lerChaveSecreta,
  SUFIXO_ASSINATURA,
} from "@simplifica-if/atualizacao/minisign";
import {
  lerNovidades,
  novidadesDaVersao,
  proporNovidades,
  proposta,
  soAcrescimos,
} from "@simplifica-if/atualizacao/novidades";
import {
  ARQUIVO_RETIRADAS,
  lerRetiradas,
  nomesRetirados,
  soAcrescimos as soAcrescimosRetiradas,
} from "@simplifica-if/atualizacao/retiradas";
import { ATUALIZACAO_FABRICA } from "@simplifica-if/motor/politica-atualizacao";
import { RAIZ_PROJETO } from "./config.ts";
import * as Git from "./git.ts";
import { sairCom } from "@simplifica-if/kb/principal";
import { executarPrincipal } from "./principal.ts";

/** As pastas de onde a fábrica lê, extraídas do commit (`git archive`), nunca do disco. */
const PASTAS_DO_COMMIT = ["base-conhecimento", "packages/kb", "catalogo"] as const;

/** Onde ficam, na árvore do commit, as skills do app, a lista de retiradas e os manifestos de tarefa. */
const PASTA_SKILLS = "catalogo/skills";
const PASTA_TAREFAS = "catalogo/tarefas";
const CAMINHO_RETIRADAS = `${PASTA_SKILLS}/${ARQUIVO_RETIRADAS}`;

/* ------------------------------------------------------------------ erros */

/** A chave secreta não está onde deveria; nunca leva o conteúdo nem a senha. */
export class ChaveIndisponivel extends Schema.TaggedError<ChaveIndisponivel>()("ChaveIndisponivel", {
  motivo: Schema.Literals([
    "sem-variavel",
    "dentro-do-repositorio",
    "ja-existe",
    "sem-senha",
    "senhas-diferentes",
    "fora-da-politica",
  ]),
  caminho: Schema.optionalKey(Schema.String),
  /** O id da chave pública, em `fora-da-politica`. */
  id: Schema.optionalKey(Schema.String),
}) {
  override get message(): string {
    switch (this.motivo) {
      case "sem-variavel":
        return "defina SIMPLIFICA_MINISIGN_CHAVE com o caminho da chave secreta (fora do repositório)";
      case "dentro-do-repositorio":
        return "a chave secreta não pode ficar dentro do repositório (use, por exemplo, ~/.simplifica-fabrica)";
      case "ja-existe":
        return `já existe uma chave em ${this.caminho ?? ""}; não sobrescrevo`;
      case "sem-senha":
        return "a chave da fábrica precisa de senha: rode num terminal, que a pede, ou, sem terminal, defina SIMPLIFICA_MINISIGN_SENHA";
      case "senhas-diferentes":
        return "as duas senhas digitadas são diferentes; rode de novo";
      case "fora-da-politica":
        return `a chave ${this.id ?? ""} não está entre as que o app aceita (chavesPublicas, em packages/motor/src/politica-atualizacao.ts): os apps instalados recusariam o que ela assina`;
    }
  }
}

/** Falta o que um passo anterior gera (a saída do canal, o manifesto, os `latest*.yml` do app ou a assinatura deles). */
export class PreRequisitoAusente extends Schema.TaggedError<PreRequisitoAusente>()("PreRequisitoAusente", {
  falta: Schema.String,
  caminho: Schema.String,
  /** O comando ou o passo que gera o que falta. */
  comoGerar: Schema.String,
}) {
  override get message(): string {
    return `sem ${this.falta} em ${this.caminho}; ${this.comoGerar}`;
  }
}

/** Uma conferência recusou o pacote; `itens` diz o quê (nomes de arquivo, de skill ou de entrada). */
export class ConferenciaRecusada extends Schema.TaggedError<ConferenciaRecusada>()("ConferenciaRecusada", {
  conferencia: Schema.Literals([
    "fontes",
    "skills",
    "tarefas",
    "retiradas",
    "novidades",
    "publicado",
    "data",
    "main",
    "release",
    "anuncio",
  ]),
  itens: Schema.Array(Schema.String),
}) {
  override get message(): string {
    switch (this.conferencia) {
      case "publicado":
        return `a versão nova não segue o manifesto publicado do canal:\n  ${this.itens.join("\n  ")}`;
      case "data":
      case "main":
        return this.itens.join("; ");
      case "release":
        return `o release já publicado tem outro conteúdo nestes arquivos, e release publicado não se troca (suba a versão):\n  ${this.itens.join("\n  ")}`;
      case "anuncio":
        return `o anúncio da versão do app não se publica:\n  ${this.itens.join("\n  ")}`;
      case "fontes":
        return `fontes não classificadas como publicáveis entrariam no pacote:\n  ${this.itens.join("\n  ")}`;
      case "skills":
        return `skills do app inválidas:\n  ${this.itens.join("\n  ")}`;
      case "tarefas":
        return `tarefas do catálogo inválidas:\n  ${this.itens.join("\n  ")}`;
      case "retiradas":
        return `${CAMINHO_RETIRADAS} recusado: ${this.itens.join("; ")}`;
      case "novidades":
        return `novidades.yaml não é só de acréscimos: ${this.itens.join("; ")}`;
    }
  }
}

/**
 * A fábrica não tem o manifesto publicado do canal, com que confere as guardas: nenhuma fonte dada
 * (`sem-fonte`), ou o canal ainda não tem manifesto (`canal-vazio`).
 */
export class SemManifestoPublicado extends Schema.TaggedError<SemManifestoPublicado>()("SemManifestoPublicado", {
  motivo: Schema.Literals(["sem-fonte", "canal-vazio"]),
  canal: Schema.String,
  cause: Schema.optionalKey(Schema.Defect()),
}) {
  override get message(): string {
    return this.motivo === "sem-fonte"
      ? `a fábrica confere a versão nova contra o manifesto publicado do canal ${this.canal}: dê --repositorio dono/repo ` +
          `(baixa o manifesto do release canal-${this.canal}) ou --manifesto-publicado <${this.canal}.json> (com o .minisig ao lado); ` +
          "só na primeira publicação, --primeira-publicacao"
      : `o canal ${this.canal} não tem manifesto publicado; se esta é a primeira publicação, --primeira-publicacao`;
  }
}

/**
 * `--primeira-publicacao` pula as guardas contra o canal e só vale quando não há com o que conferir: o
 * canal responde 404 (`canal-publicado`, quando ele tem manifesto) e não veio `--manifesto-publicado`
 * (`com-manifesto-publicado`). Sem `--repositorio`, é ensaio, e não há canal a que perguntar.
 */
export class PrimeiraPublicacaoRecusada extends Schema.TaggedError<PrimeiraPublicacaoRecusada>()(
  "PrimeiraPublicacaoRecusada",
  {
    motivo: Schema.Literals(["canal-publicado", "com-manifesto-publicado"]),
    canal: Schema.String,
    /** A versão publicada no canal. */
    detalhe: Schema.optionalKey(Schema.String),
  },
) {
  override get message(): string {
    switch (this.motivo) {
      case "canal-publicado":
        return `--primeira-publicacao recusada: o canal ${this.canal} já tem manifesto publicado (versão ${this.detalhe ?? "?"}); tire a opção, e a fábrica confere contra ele`;
      case "com-manifesto-publicado":
        return "--primeira-publicacao não vai junto com --manifesto-publicado: com o manifesto publicado, não é a primeira publicação";
    }
  }
}

/**
 * O manifesto dado em `--manifesto-publicado` não é o que o canal publica em `--repositorio`: o canal não
 * tem manifesto (`canal-vazio`) ou tem outro (`outro`, com as duas versões).
 */
export class ManifestoPublicadoDiferente extends Schema.TaggedError<ManifestoPublicadoDiferente>()(
  "ManifestoPublicadoDiferente",
  {
    motivo: Schema.Literals(["canal-vazio", "outro"]),
    canal: Schema.String,
    versaoDada: Schema.String,
    versaoPublicada: Schema.optionalKey(Schema.String),
  },
) {
  override get message(): string {
    return this.motivo === "canal-vazio"
      ? `--manifesto-publicado (versão ${this.versaoDada}) não está publicado: o canal ${this.canal} não tem manifesto`
      : `--manifesto-publicado (versão ${this.versaoDada}) não é o publicado no canal ${this.canal} (versão ${this.versaoPublicada ?? "?"}); dê só --repositorio`;
  }
}

/**
 * O commit do manifesto publicado não está neste clone: sem ele, não se confere que o commit novo descende
 * do publicado nem que os registros só de acréscimos não perderam entradas.
 */
export class CommitPublicadoAusente extends Schema.TaggedError<CommitPublicadoAusente>()("CommitPublicadoAusente", {
  commit: Schema.String,
  canal: Schema.String,
}) {
  override get message(): string {
    return `o commit ${this.commit}, do manifesto publicado do canal ${this.canal}, não está neste clone: rode git fetch (num clone raso, git fetch --unshallow) e tente de novo`;
  }
}

/**
 * O `kb compilar` da árvore do commit não deu o banco: o ponto de entrada não está no commit
 * (`sem-entrada`), ou ele saiu com 0 sem gravar um banco com `meta` legível (`sem-banco`).
 */
export class CompilacaoSemBanco extends Schema.TaggedError<CompilacaoSemBanco>()("CompilacaoSemBanco", {
  motivo: Schema.Literals(["sem-entrada", "sem-banco"]),
  /** O ponto de entrada, relativo à árvore do commit. */
  entrada: Schema.String,
  destino: Schema.String,
}) {
  override get message(): string {
    return this.motivo === "sem-entrada"
      ? `o commit não tem ${this.entrada}, o ponto de entrada do kb compilar que a fábrica roda; publique um commit que o tenha`
      : `o kb compilar (${this.entrada}) saiu sem erro, mas não gravou um banco com meta em ${this.destino}`;
  }
}

/** A base nova tem as mesmas fontes da última versão guardada: não há o que publicar. */
export class BaseSemMudanca extends Schema.TaggedError<BaseSemMudanca>()("BaseSemMudanca", {
  versao: Schema.String,
  anterior: Schema.String,
}) {
  override get message(): string {
    return `a base ${this.versao} tem as mesmas fontes da ${this.anterior}: nada a publicar (para levar só as skills ou o catálogo de tarefas, --mesmas-fontes)`;
  }
}

/**
 * A versão nova de um dia (`hoje` em AAAA-MM-DD): `AAAA.MM.DD`, ou `AAAA.MM.DD.N` com o `N` seguinte
 * quando o dia já tem versão entre as `existentes`. Uma existente de dia posterior a `hoje` (a publicada
 * por quem está noutro fuso, ou com o relógio adiantado) dá o dia: a versão nova passa dela.
 */
export function proximaVersao(hoje: string, existentes: ReadonlyArray<string>): string {
  const diaDe = (versao: string) => (/^\d{4}\.\d{2}\.\d{2}(?:\.\d+)?$/.test(versao) ? versao.slice(0, 10) : "");
  const doDia = existentes.map(diaDe).reduce((maior, dia) => (dia > maior ? dia : maior), hoje.replaceAll("-", "."));
  const numeros = existentes.flatMap((versao) => {
    if (versao === doDia) return [1];
    const resto = versao.startsWith(`${doDia}.`) ? versao.slice(doDia.length + 1) : "";
    return /^\d+$/.test(resto) ? [Number(resto)] : [];
  });
  return numeros.length === 0 ? doDia : `${doDia}.${Math.max(...numeros) + 1}`;
}

/**
 * Uma etapa falhou: um processo (git, tar, kb, gh) que não rodou ou saiu com erro, ou uma função de
 * `@simplifica-if/atualizacao` que lançou. A saída do processo já foi ao terminal ou fica em `cause`.
 */
export class EtapaFalhou extends Schema.TaggedError<EtapaFalhou>()("EtapaFalhou", {
  etapa: Schema.String,
  /** Código de saída do processo, quando ele rodou. */
  codigo: Schema.optionalKey(Schema.Int),
  cause: Schema.optionalKey(Schema.Defect()),
}) {
  override get message(): string {
    return this.codigo === undefined ? `${this.etapa} falhou` : `${this.etapa} falhou (código ${this.codigo})`;
  }
}

/* ------------------------------------------------------------------ comandos gh (puros) */

/** Um comando de publicação. */
export interface ComandoGh {
  readonly args: ReadonlyArray<string>;
  /** O release fixo do canal, criado só na primeira vez. */
  readonly podeJaExistir?: boolean;
  /** O release imutável de uma versão: se já existe (publicação interrompida), confere-se e completa-se. */
  readonly imutavel?: ReleaseImutavel;
}

export interface ReleaseImutavel {
  readonly tag: string;
  readonly repositorio: string;
  /** Os caminhos dos arquivos que ele tem de ter. */
  readonly arquivos: ReadonlyArray<string>;
}

/** O que `gh release view <tag> --json isDraft,assets` responde, só o que interessa. */
const ReleaseNoGitHub = Schema.Struct({
  isDraft: Schema.Boolean,
  assets: Schema.Array(
    Schema.Struct({
      name: Schema.String,
      size: Schema.Int,
      /** `uploaded` quando chegou inteiro; o envio interrompido deixa outro (`starter`). */
      state: Schema.String,
      /** `sha256:<hex>`; os releases antigos não têm. */
      digest: Schema.optionalKey(Schema.NullOr(Schema.String)),
    }),
  ),
});
export type ReleaseNoGitHub = typeof ReleaseNoGitHub.Type;
const decodificarRelease = Schema.decodeUnknownEffect(Schema.fromJsonString(ReleaseNoGitHub));

export interface ArquivoLocal {
  readonly caminho: string;
  readonly nome: string;
  readonly tamanho: number;
  readonly sha256: string;
}

/**
 * Como retomar a publicação de um release que já existe. O rascunho (o `gh` interrompido no meio do envio)
 * nunca foi público: tudo se envia de novo, e ele se publica. No publicado, só entra o que falta ou chegou
 * pela metade (ninguém consegue baixá-lo); arquivo inteiro de mesmo nome e outro conteúdo recusa
 * (`diferentes`), porque alguém já pode ter baixado o primeiro.
 */
export function retomarRelease(
  release: ReleaseImutavel,
  noGitHub: ReleaseNoGitHub,
  locais: ReadonlyArray<ArquivoLocal>,
): { readonly comandos: ReadonlyArray<ReadonlyArray<string>>; readonly diferentes: ReadonlyArray<string> } {
  const repo = ["--repo", release.repositorio];
  const enviar = (arquivos: ReadonlyArray<ArquivoLocal>, ...opcoes: ReadonlyArray<string>) =>
    arquivos.length === 0
      ? []
      : [["gh", "release", "upload", release.tag, ...arquivos.map((arquivo) => arquivo.caminho), ...opcoes, ...repo]];
  if (noGitHub.isDraft) {
    return {
      comandos: [
        ...enviar(locais, "--clobber"),
        ["gh", "release", "edit", release.tag, "--draft=false", "--latest=false", ...repo],
      ],
      diferentes: [],
    };
  }
  const pelaMetade = noGitHub.assets.filter((asset) => asset.state !== "uploaded").map((asset) => asset.name);
  const publicados = new Map(
    noGitHub.assets.filter((asset) => asset.state === "uploaded").map((asset) => [asset.name, asset]),
  );
  const diferentes = locais.filter((local) => {
    const publicado = publicados.get(local.nome);
    if (publicado === undefined) return false;
    const digest = publicado.digest ?? null;
    return publicado.size !== local.tamanho || (digest !== null && digest !== `sha256:${local.sha256}`);
  });
  const faltam = locais.filter((local) => !publicados.has(local.nome));
  const refazer = faltam.some((local) => pelaMetade.includes(local.nome));
  return {
    comandos: diferentes.length > 0 ? [] : enviar(faltam, ...(refazer ? ["--clobber"] : [])),
    diferentes: diferentes.map((local) => local.nome),
  };
}

/** O comando como se digita: partes com espaço entre aspas. */
export const textoComando = (args: ReadonlyArray<string>): string =>
  `$ ${args.map((parte) => (/\s/.test(parte) ? JSON.stringify(parte) : parte)).join(" ")}`;

/**
 * Publicação da base: o release imutável da versão (nunca "latest"; uma promoção, sem pacotes, não o
 * cria de novo), o release fixo do canal e a troca do manifesto nele.
 */
export function comandosPublicacao(opcoes: {
  readonly canal: Canal;
  readonly versao: string;
  readonly repositorio: string;
  /** Caminhos dos pacotes da versão. */
  readonly pacotes: ReadonlyArray<string>;
  /** Caminhos do manifesto e da assinatura dele. */
  readonly manifesto: readonly [string, string];
}): ReadonlyArray<ComandoGh> {
  const repo = ["--repo", opcoes.repositorio];
  const releaseVersao: ReadonlyArray<ComandoGh> =
    opcoes.pacotes.length === 0
      ? []
      : [
          {
            args: [
              "gh",
              "release",
              "create",
              TAG_BASE(opcoes.versao),
              ...opcoes.pacotes,
              ...repo,
              "--title",
              `Base ${opcoes.versao}`,
              "--notes",
              `Base de conhecimento ${opcoes.versao}.`,
              "--latest=false",
            ],
            imutavel: { tag: TAG_BASE(opcoes.versao), repositorio: opcoes.repositorio, arquivos: opcoes.pacotes },
          },
        ];
  return [
    ...releaseVersao,
    {
      args: [
        "gh",
        "release",
        "create",
        TAG_CANAL(opcoes.canal),
        ...repo,
        "--prerelease",
        "--latest=false",
        "--title",
        `Canal ${opcoes.canal}`,
        "--notes",
        "Manifesto do canal. Não apague: o app procura aqui.",
      ],
      podeJaExistir: true,
    },
    { args: ["gh", "release", "upload", TAG_CANAL(opcoes.canal), ...opcoes.manifesto, "--clobber", ...repo] },
  ];
}

/**
 * Se o arquivo de `dist/pacotes` é um instalador desta versão que se publica. O pacote com a base de
 * desenvolvimento se chama `Simplifica-IF-teste-…` (`apps/desktop/scripts/empacotar.ts`) e fica de fora.
 */
export const instaladorPublicavel = (nome: string, versao: string): boolean =>
  nome.startsWith(`Simplifica-IF-${versao}-`) && /\.(dmg|zip|exe|blockmap)$/.test(nome);

/**
 * Publicação do app: os instaladores no release imutável `app-v<versao>` e os anúncios (`latest*.yml`, que
 * apontam para ele, e as assinaturas) no release fixo do canal, onde o app procura.
 */
export function comandosPublicacaoApp(opcoes: {
  readonly canal: Canal;
  readonly versao: string;
  readonly repositorio: string;
  readonly instaladores: ReadonlyArray<string>;
  /** Caminhos dos anúncios e das assinaturas deles. */
  readonly anuncios: ReadonlyArray<string>;
}): ReadonlyArray<ComandoGh> {
  const repo = ["--repo", opcoes.repositorio];
  return [
    {
      args: [
        "gh",
        "release",
        "create",
        TAG_APP(opcoes.versao),
        ...opcoes.instaladores,
        ...repo,
        "--title",
        `Simplifica IF ${opcoes.versao}`,
        "--notes",
        "Instaladores do app.",
        "--latest=false",
      ],
      imutavel: { tag: TAG_APP(opcoes.versao), repositorio: opcoes.repositorio, arquivos: opcoes.instaladores },
    },
    { args: ["gh", "release", "upload", TAG_CANAL(opcoes.canal), ...opcoes.anuncios, "--clobber", ...repo] },
  ];
}

/* ------------------------------------------------------------------ processos e caminhos */

/** Onde a fábrica roda: a raiz do checkout e o executável do Node que compila a base. */
export interface ContextoFabrica {
  readonly raiz: string;
  readonly node: string;
  /** As chaves públicas que o app aceita (a política): a linha base64 de cada uma. */
  readonly chavesPublicas: ReadonlyArray<string>;
  /** O endereço dos canais de um repositório, com `{canal}` (`feedGitHub`; os testes servem uma pasta). */
  readonly feed: (repositorio: string) => string;
}

/** Onde a fábrica grava: o que é para publicar em `tmp/fabrica/`; o ensaio à parte, em `tmp/fabrica/ensaio/`. */
const pastaFabrica = (path: Path.Path, raiz: string, paraPublicar: boolean) =>
  path.join(raiz, "tmp", "fabrica", ...(paraPublicar ? [] : ["ensaio"]));

/** Roda um processo com a saída no terminal; devolve o código de saída. */
const rodarProcesso = Effect.fn("fabrica_atualizacao.rodarProcesso")(function* (
  etapa: string,
  args: ReadonlyArray<string>,
  opcoes: {
    readonly cwd?: string;
    readonly env?: Record<string, string>;
    readonly stdin?: Stream.Stream<Uint8Array>;
  } = {},
) {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const [comando = "", ...resto] = args;
  return yield* Effect.scoped(
    Effect.gen(function* () {
      const processo = yield* spawner.spawn(
        ChildProcess.make(comando, resto, {
          ...(opcoes.cwd === undefined ? {} : { cwd: opcoes.cwd }),
          ...(opcoes.env === undefined ? {} : { env: opcoes.env, extendEnv: true }),
          stdin: opcoes.stdin ?? "inherit",
          stdout: "inherit",
          stderr: "inherit",
        }),
      );
      return Number(yield* processo.exitCode);
    }),
  ).pipe(Effect.catchTags({ PlatformError: (cause) => Effect.fail(new EtapaFalhou({ etapa, cause })) }));
});

/** Como `rodarProcesso`, mas código diferente de zero é `EtapaFalhou`. */
const exigirProcesso = Effect.fn("fabrica_atualizacao.exigirProcesso")(function* (
  etapa: string,
  args: ReadonlyArray<string>,
  opcoes?: Parameters<typeof rodarProcesso>[2],
) {
  const codigo = yield* rodarProcesso(etapa, args, opcoes);
  if (codigo !== 0) return yield* new EtapaFalhou({ etapa, codigo });
});

/** `git <args>` na raiz; o stderr do git fica só no `cause`. */
const git = Effect.fn("fabrica_atualizacao.git")(function* (args: ReadonlyArray<string>, raiz: string) {
  return yield* Git.executar(args, { cwd: raiz }).pipe(
    Effect.catchTags({
      GitFalhou: (cause) => Effect.fail(new EtapaFalhou({ etapa: `git ${cause.subcomando}`, cause })),
    }),
  );
});

/** Uma função síncrona de `@simplifica-if/atualizacao` (ou do kb) que lança com o motivo. */
const etapa = <A>(nome: string, calcular: () => A): Effect.Effect<A, EtapaFalhou> =>
  Effect.try({ try: calcular, catch: (cause) => new EtapaFalhou({ etapa: nome, cause }) });

/** `~/` no começo vira a pasta do usuário (`HOME`); o resto fica como veio. */
const expandir = Effect.fn("fabrica_atualizacao.expandir")(function* (caminho: string) {
  const path = yield* Path.Path;
  if (!caminho.startsWith("~/")) return path.resolve(caminho);
  return path.join(yield* Config.String("HOME"), caminho.slice(2));
});

const dentroDoRepositorio = (path: Path.Path, raiz: string, caminho: string) => {
  const relativo = path.relative(raiz, path.resolve(caminho));
  return !relativo.startsWith("..") && !path.isAbsolute(relativo);
};

/** Se há um terminal a quem pedir a senha. Os testes o fixam, para não depender de onde rodam. */
export const TemTerminal = Context.Reference<boolean>("simplifica-if/scripts/fabrica_atualizacao/TemTerminal", {
  defaultValue: () => process.stdin.isTTY === true,
});

/** Pede a senha no terminal, sem mostrá-la. Desistir (Ctrl+C) é `sem-senha`. */
const pedirSenha = Effect.fn("fabrica_atualizacao.pedirSenha")(function* (mensagem: string) {
  return yield* Prompt.Hidden({
    message: mensagem,
    validate: (senha) => (senha === "" ? Effect.fail("a senha não pode ser vazia") : Effect.succeed(senha)),
  }).pipe(Effect.catchIf(Terminal.isQuitError, () => Effect.fail(new ChaveIndisponivel({ motivo: "sem-senha" }))));
});

/**
 * A senha da chave: a que `pedir` lê do terminal ou, sem terminal, a de `SIMPLIFICA_MINISIGN_SENHA`. Com
 * terminal, a variável não vale: a da principal, no `.env.local`, cifraria também a reserva, sem aviso.
 */
const senhaDaChave = Effect.fn("fabrica_atualizacao.senhaDaChave")(function* <E, R>(
  pedir: Effect.Effect<Redacted.Redacted, E, R>,
) {
  if (yield* TemTerminal) return yield* pedir;
  const variavel = yield* Config.option(Config.Redacted("SIMPLIFICA_MINISIGN_SENHA"));
  if (Option.isNone(variavel)) return yield* new ChaveIndisponivel({ motivo: "sem-senha" });
  return variavel.value;
});

/* ------------------------------------------------------------------ etapas */

/**
 * Extrai as fontes do commit numa pasta à parte e liga o `node_modules` do checkout (o `kb` roda dela):
 * a base sai do que está no commit, como o build reproduzível promete.
 */
export const arvoreDoCommit = Effect.fn("fabrica_atualizacao.arvoreDoCommit")(function* (
  commit: string,
  destino: string,
  raiz: string,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  yield* fs.remove(destino, { recursive: true, force: true });
  yield* fs.makeDirectory(destino, { recursive: true });
  const arquivo = yield* Git.executarBytes(["archive", "--format=tar", commit, "--", ...PASTAS_DO_COMMIT], {
    cwd: raiz,
  }).pipe(Effect.catchTags({ GitFalhou: (cause) => Effect.fail(new EtapaFalhou({ etapa: "git archive", cause })) }));
  yield* exigirProcesso("tar", ["tar", "-x", "-C", destino], { stdin: Stream.make(arquivo) });
  for (const pasta of ["node_modules", "packages/kb/node_modules"]) {
    const origem = path.join(raiz, ...pasta.split("/"));
    const alvo = path.join(destino, ...pasta.split("/"));
    if ((yield* fs.exists(origem)) && (yield* fs.exists(path.dirname(alvo)))) yield* fs.symlink(origem, alvo);
  }
  return destino;
});

/** O ponto de entrada do `kb compilar` só com o `packages/kb`, relativo à árvore do commit. */
export const ENTRADA_COMPILAR = "packages/kb/src/cli/compilar-principal.ts";

/**
 * Compila o `kb.sqlite` com o `kb` da árvore do commit e a raiz nela, sem `--canal` (o canal é do
 * manifesto, não do banco). Confere que o banco saiu, com o `meta`: um compilador que sai com 0 sem
 * gravar nada é recusado aqui, e não adiante, ao empacotar.
 */
export const compilarBase = Effect.fn("fabrica_atualizacao.compilarBase")(function* (opcoes: {
  readonly node: string;
  readonly arvore: string;
  readonly destino: string;
  readonly versao: string;
  readonly commit: string;
}) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const entrada = path.join(opcoes.arvore, ...ENTRADA_COMPILAR.split("/"));
  if (!(yield* fs.exists(entrada))) {
    return yield* new CompilacaoSemBanco({ motivo: "sem-entrada", entrada: ENTRADA_COMPILAR, destino: opcoes.destino });
  }
  yield* exigirProcesso(
    "kb compilar",
    [opcoes.node, entrada, "--destino", opcoes.destino, "--versao", opcoes.versao, "--commit", opcoes.commit],
    { cwd: opcoes.arvore, env: { KB_SQLITE: opcoes.destino } },
  );
  const info = (yield* fs.exists(opcoes.destino)) ? lerInfoBanco(opcoes.destino) : null;
  if (info === null) {
    return yield* new CompilacaoSemBanco({ motivo: "sem-banco", entrada: ENTRADA_COMPILAR, destino: opcoes.destino });
  }
  return info;
});

/** As chaves públicas que o app aceita, lidas da política. */
const chavesDoApp = (chavesPublicas: ReadonlyArray<string>) =>
  etapa("ler as chaves públicas da política", () => chavesPublicas.map(lerChavePublica));

/**
 * Lê a chave secreta de `SIMPLIFICA_MINISIGN_CHAVE` e devolve também as chaves com que se confere o que já
 * está publicado: ela e as da política. O publicado pode ser de outra chave (a principal, quando a
 * reserva assume). `paraPublicar`: a chave tem de estar na política.
 */
const lerChave = Effect.fn("fabrica_atualizacao.lerChave")(function* (
  { raiz, chavesPublicas }: ContextoFabrica,
  paraPublicar: boolean,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const variavel = yield* Config.option(Config.String("SIMPLIFICA_MINISIGN_CHAVE"));
  if (Option.isNone(variavel)) return yield* new ChaveIndisponivel({ motivo: "sem-variavel" });
  const caminho = yield* expandir(variavel.value);
  if (dentroDoRepositorio(path, raiz, caminho))
    return yield* new ChaveIndisponivel({ motivo: "dentro-do-repositorio" });
  const texto = yield* fs.readFileString(caminho);
  const cifrada = yield* etapa("ler a chave secreta", () => estaCifrada(texto));
  const senha = cifrada ? yield* senhaDaChave(pedirSenha(`Senha da chave ${variavel.value}`)) : undefined;
  const chave = yield* etapa("ler a chave secreta", () =>
    lerChaveSecreta(texto, senha === undefined ? undefined : Redacted.value(senha)),
  );
  const aceitas = yield* chavesDoApp(chavesPublicas);
  const naPolitica = aceitas.some((aceita) => escreverChavePublica(aceita) === escreverChavePublica(chave));
  if (paraPublicar && !naPolitica) {
    return yield* new ChaveIndisponivel({ motivo: "fora-da-politica", id: idHex(chave.id) });
  }
  return { chave, chaves: naPolitica ? aceitas : [chave, ...aceitas] };
});

/**
 * Gera o par minisign em `saida` (fora do repositório), cifrado com a senha (pedida duas vezes no
 * terminal), sem sobrescrever uma chave existente. A senha se resolve antes de gravar qualquer arquivo.
 * `custo` é o do scrypt: sem ele, o do minisign, de propósito caro (1 GiB); só os testes dão um menor.
 */
export const gerarChave = Effect.fn("fabrica_atualizacao.gerarChave")(function* (
  saida: string,
  raiz: string,
  custo?: { readonly opslimit: number; readonly memlimit: number },
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const pasta = yield* expandir(saida);
  if (dentroDoRepositorio(path, raiz, pasta)) return yield* new ChaveIndisponivel({ motivo: "dentro-do-repositorio" });
  const secreta = path.join(pasta, "simplifica-fabrica.key");
  if (yield* fs.exists(secreta)) return yield* new ChaveIndisponivel({ motivo: "ja-existe", caminho: secreta });
  const senha = yield* senhaDaChave(
    Effect.gen(function* () {
      const primeira = yield* pedirSenha("Senha da chave nova");
      const segunda = yield* pedirSenha("A mesma senha, de novo");
      if (Redacted.value(primeira) !== Redacted.value(segunda)) {
        return yield* new ChaveIndisponivel({ motivo: "senhas-diferentes" });
      }
      return primeira;
    }),
  );
  const chave = gerarChaves();
  const texto = escreverChaveSecreta(chave, { ...custo, senha: Redacted.value(senha) });
  yield* fs.makeDirectory(pasta, { recursive: true, mode: 0o700 });
  yield* fs.writeFileString(secreta, texto, { mode: 0o600 });
  const publica = escreverChavePublica(chave);
  yield* fs.writeFileString(path.join(pasta, "simplifica-fabrica.pub"), publica);
  yield* Console.log(`chave secreta: ${secreta} (cifrada com a senha)`);
  yield* Console.log("chave pública (vai para chavesPublicas, em packages/motor/src/politica-atualizacao.ts):");
  yield* Console.log(publica.split("\n")[1]);
});

/** As skills do app do commit (`catalogo/skills`), cada uma com os arquivos que vão no pacote. */
export const skillsDoApp = Effect.fn("fabrica_atualizacao.skillsDoApp")(function* (arvore: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const origem = path.join(arvore, ...PASTA_SKILLS.split("/"));
  if (!(yield* fs.exists(origem))) return [];
  const pasta = yield* lerPastaSkills(origem, { estrito: true });
  const recusadas = [
    ...pasta.invalidas.map((erro) => erro.message),
    ...pasta.foraDoApp.map((nome) => `skill ${nome}: sem o bloco simplifica: no SKILL.md`),
  ];
  if (recusadas.length > 0) return yield* new ConferenciaRecusada({ conferencia: "skills", itens: recusadas });
  return yield* Effect.forEach(
    pasta.skills,
    Effect.fnUntraced(function* (skill) {
      // por skill: o span é o de `skillsDoApp`
      const arquivos = yield* Effect.forEach(["SKILL.md", ...skill.manifesto.arquivos], (caminho) =>
        Effect.map(fs.readFile(path.join(skill.pasta, ...caminho.split("/"))), (conteudo) => ({ caminho, conteudo })),
      );
      return {
        nome: skill.nome,
        versao: skill.manifesto.versao ?? "0.1.0",
        appMinimo: skill.manifesto.app_minimo ?? "0.1.0",
        baseMinima: skill.manifesto.base_minima ?? "2000.01.01",
        arquivos,
      } satisfies SkillDaFabrica;
    }),
  );
});

/**
 * O catálogo de tarefas do commit, pronto para o manifesto: todos os `catalogo/tarefas/*.yaml`, lidos em
 * modo estrito. A fábrica recusa o manifesto inválido, a tarefa que cita skill fora das publicadas ou
 * módulo que o app não tem e a de `app_minimo` menor que o da skill que cita: o que o `validar_base.ts`
 * recusa não se publica.
 */
export const tarefasDoCatalogo = Effect.fn("fabrica_atualizacao.tarefasDoCatalogo")(function* (
  arvore: string,
  skills: ReadonlyArray<Pick<SkillDaFabrica, "nome" | "appMinimo">>,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const origem = path.join(arvore, ...PASTA_TAREFAS.split("/"));
  if (!(yield* fs.exists(origem))) return { tarefas: [], contribuidores: [] };
  const pasta = yield* lerPastaTarefas(origem, { estrito: true });
  const appMinimos = new Map(skills.map((skill) => [skill.nome, skill.appMinimo] as const));
  const porId = new Map(pasta.contribuidores.map((item) => [item.id, item] as const));
  const recusadas = [
    ...pasta.contribuidoresInvalidos.map((erro) => erro.message),
    ...pasta.invalidas.map((erro) => erro.message),
    ...pasta.tarefas.flatMap((tarefa) => {
      const erros: Array<string> = [];
      const contribuidores = conferirContribuidores(tarefa, porId);
      if (contribuidores.erros !== undefined) erros.push(...contribuidores.erros);
      const { ausente } = conferirAbertura(tarefa, appMinimos);
      if (ausente !== undefined) {
        erros.push(`tarefa ${tarefa.id}: cita ${ausente.tipo} que não existe: ${ausente.nome}`);
      } else {
        const appMinimo = conferirAppMinimo(tarefa, (nome) => appMinimos.get(nome));
        if (appMinimo !== undefined) erros.push(appMinimo);
      }
      return erros;
    }),
  ];
  if (recusadas.length > 0) return yield* new ConferenciaRecusada({ conferencia: "tarefas", itens: recusadas });
  return {
    tarefas: tarefasParaOCanal(pasta.tarefas),
    contribuidores: contribuidoresParaOCanal(pasta.contribuidores),
  };
});

/**
 * O registro de uma versão gerada (`tmp/fabrica/bases/<versao>.json`): o commit e as skills que ela levou,
 * com as versões no padrão do manifesto (`VersaoBase`, `Semver`): uma versão malformada faria a guarda de
 * versão comparar com `NaN` e passar.
 */
const VersaoGuardada = Schema.fromJsonString(
  Schema.Struct({
    versao: VersaoBase,
    commit: Schema.String,
    /** Ausente nos registros de antes da guarda de versão. */
    skills: Schema.optionalKey(
      Schema.Array(
        Schema.Struct({
          nome: Schema.String,
          versao: Semver,
          sha256: Schema.String.check(
            Schema.isPattern(/^[0-9a-f]{64}$/, { message: "esperava sha256 em hexadecimal" }),
          ),
        }),
      ),
    ),
  }),
);
const decodificarVersaoGuardada = Schema.decodeUnknownEffect(VersaoGuardada);

/** Um registro de versão gerada, já lido. */
export type RegistroVersao = typeof VersaoGuardada.Type;

/**
 * Os registros das versões estritamente anteriores a `versao`, da menor à maior pela ordem de versões
 * (`compararVersoes`, não a do nome do arquivo: `2026.11.20.2` vem depois de `2026.11.20`). O último é a
 * versão gerada imediatamente antes.
 */
export const registrosAnteriores = (
  registros: ReadonlyArray<RegistroVersao>,
  versao: string,
): ReadonlyArray<RegistroVersao> =>
  registros
    .filter((registro) => compararVersoes(registro.versao, versao) < 0)
    .sort((a, b) => compararVersoes(a.versao, b.versao));

/** Os registros das versões já geradas (`tmp/fabrica/bases/*.json`), sem ordem. */
const versoesGuardadas = Effect.fn("fabrica_atualizacao.versoesGuardadas")(function* (bases: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const nomes = (yield* fs.exists(bases))
    ? (yield* fs.readDirectory(bases)).filter((nome) => nome.endsWith(".json"))
    : [];
  return yield* Effect.forEach(nomes, (nome) =>
    fs.readFileString(path.join(bases, nome)).pipe(
      Effect.flatMap(decodificarVersaoGuardada),
      Effect.catchTags({
        SchemaError: (cause) =>
          Effect.fail(
            new EtapaFalhou({
              etapa: `ler o registro ${path.join(bases, nome)} (malformado: corrija ou apague o registro e o .sqlite da versão)`,
              cause,
            }),
          ),
      }),
    ),
  );
});

/**
 * Os nomes das skills retiradas do commit (`catalogo/skills/retiradas.yaml`; sem o arquivo, nenhuma). O
 * arquivo só ganhou entradas desde cada commit anterior dado (o do manifesto publicado e o da última versão
 * gerada); um commit que o git não tem, ou sem o arquivo, não tem o que conferir. A skill retirada que
 * continua no catálogo é recusada em `gerarCanal`.
 */
export const skillsRetiradas = Effect.fn("fabrica_atualizacao.skillsRetiradas")(function* (
  arvore: string,
  raiz: string,
  commitsAnteriores: ReadonlyArray<string>,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const arquivo = path.join(arvore, ...CAMINHO_RETIRADAS.split("/"));
  if (!(yield* fs.exists(arquivo))) return [];
  const texto = yield* fs.readFileString(arquivo);
  const atual = yield* etapa(`ler ${CAMINHO_RETIRADAS}`, () => lerRetiradas(texto));
  const problemas: string[] = [];
  for (const commit of commitsAnteriores) {
    const antes = Option.flatMap(
      yield* Git.tentar(["show", `${commit}:${CAMINHO_RETIRADAS}`], { cwd: raiz }),
      Option.liftThrowable(lerRetiradas),
    );
    if (Option.isSome(antes)) problemas.push(...soAcrescimosRetiradas(antes.value, atual));
  }
  if (problemas.length > 0) {
    return yield* new ConferenciaRecusada({ conferencia: "retiradas", itens: [...new Set(problemas)] });
  }
  return nomesRetirados(atual);
});

/** As novidades conferidas: o arquivo só ganhou entradas desde cada commit anterior dado. */
const novidades = Effect.fn("fabrica_atualizacao.novidades")(function* (
  arvore: string,
  raiz: string,
  versao: string,
  commitsAnteriores: ReadonlyArray<string>,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const texto = yield* fs.readFileString(path.join(arvore, "base-conhecimento", "novidades.yaml"));
  const atual = yield* etapa("ler novidades.yaml", () => lerNovidades(texto));
  for (const commit of commitsAnteriores) {
    // O commit anterior pode não ter o arquivo (ou o git não o ter): aí não há o que conferir.
    const antes = Option.flatMap(
      yield* Git.tentar(["show", `${commit}:base-conhecimento/novidades.yaml`], { cwd: raiz }),
      Option.liftThrowable(lerNovidades),
    );
    if (Option.isSome(antes)) {
      const problemas = soAcrescimos(antes.value, atual);
      if (problemas.length > 0) return yield* new ConferenciaRecusada({ conferencia: "novidades", itens: problemas });
    }
  }
  const itens = novidadesDaVersao(atual, versao);
  if (itens.length === 0) yield* Console.warn(`aviso: novidades.yaml não tem entradas da versão ${versao}`);
  return itens;
});

/** O texto do manifesto ou do anúncio que está em `url`, sem conferir a assinatura; `None` se responde 404. */
const baixarSemConferir = Effect.fn("fabrica_atualizacao.baixarSemConferir")(function* (
  url: string,
  oQue = "o manifesto publicado",
) {
  return yield* baixar(url, LIMITE_MANIFESTO).pipe(
    Effect.map((dados) => Option.some(dados.toString("utf8"))),
    Effect.provide(layerHttp()),
    Effect.catchTags({
      FalhaDownload: (cause) =>
        cause.categoria === "status" && cause.status === 404
          ? Effect.succeed(Option.none<string>())
          : Effect.fail(new EtapaFalhou({ etapa: `baixar ${oQue}`, cause })),
    }),
  );
});

/**
 * Baixa o manifesto publicado de `url` com a assinatura conferida; `None` só se o manifesto responde 404
 * (o canal vazio). O manifesto no ar com a assinatura que falta (404 do `.minisig`) é erro, não canal vazio.
 */
const baixarPublicado = Effect.fn("fabrica_atualizacao.baixarPublicado")(function* (
  url: string,
  chaves: ReadonlyArray<ChavePublica>,
  canal: Canal,
) {
  if (Option.isNone(yield* baixarSemConferir(url))) return Option.none<Manifesto>();
  return yield* conferirManifesto({ urlManifesto: url, canal, chaves }).pipe(
    Effect.asSome,
    Effect.provide(layerHttp()),
    Effect.catchTags({
      FalhaDownload: (cause) =>
        Effect.fail(new EtapaFalhou({ etapa: "baixar o manifesto publicado e a assinatura dele", cause })),
      ManifestoRecusado: (cause) => Effect.fail(new EtapaFalhou({ etapa: "conferir o manifesto publicado", cause })),
    }),
  );
});

/**
 * O manifesto publicado do canal, a referência das guardas da fábrica, com a assinatura conferida pelas
 * chaves da fábrica:
 *
 * - com `url` (o release fixo do canal, de `--repositorio`), sempre baixado: `--primeira-publicacao` só
 *   passa se o canal responde 404, e um `arquivo` dado tem de ser o mesmo que o canal publica;
 * - com `arquivo` (`--manifesto-publicado`, com o `.minisig` ao lado), lido dele; não vai junto com
 *   `--primeira-publicacao`;
 * - sem nenhum dos dois, só o ensaio de uma primeira publicação (`Option.none()`).
 */
export const manifestoPublicado = Effect.fn("fabrica_atualizacao.manifestoPublicado")(function* (opcoes: {
  readonly arquivo: Option.Option<string>;
  readonly url: Option.Option<string>;
  readonly primeiraPublicacao: boolean;
  readonly chaves: ReadonlyArray<ChavePublica>;
  readonly canal: Canal;
}) {
  const fs = yield* FileSystem.FileSystem;
  if (opcoes.primeiraPublicacao && Option.isSome(opcoes.arquivo)) {
    return yield* new PrimeiraPublicacaoRecusada({ motivo: "com-manifesto-publicado", canal: opcoes.canal });
  }
  const baixado = Option.isSome(opcoes.url)
    ? Option.some(yield* baixarPublicado(opcoes.url.value, opcoes.chaves, opcoes.canal))
    : Option.none<Option.Option<Manifesto>>();
  if (Option.isSome(opcoes.arquivo)) {
    const arquivo = yield* expandir(opcoes.arquivo.value);
    const texto = yield* fs.readFileString(arquivo);
    const assinatura = yield* fs.readFileString(`${arquivo}${SUFIXO_ASSINATURA}`);
    const manifesto = yield* etapa("ler o manifesto publicado", () =>
      lerManifestoPublicado({ texto, assinatura, chaves: opcoes.chaves, canal: opcoes.canal }),
    );
    if (Option.isSome(baixado)) {
      const publicado = baixado.value;
      if (Option.isNone(publicado)) {
        return yield* new ManifestoPublicadoDiferente({
          motivo: "canal-vazio",
          canal: opcoes.canal,
          versaoDada: manifesto.versao,
        });
      }
      if (codificarManifesto(publicado.value) !== codificarManifesto(manifesto)) {
        return yield* new ManifestoPublicadoDiferente({
          motivo: "outro",
          canal: opcoes.canal,
          versaoDada: manifesto.versao,
          versaoPublicada: publicado.value.versao,
        });
      }
    }
    return Option.some(manifesto);
  }
  if (Option.isSome(baixado)) {
    const publicado = baixado.value;
    if (Option.isSome(publicado) && opcoes.primeiraPublicacao) {
      return yield* new PrimeiraPublicacaoRecusada({
        motivo: "canal-publicado",
        canal: opcoes.canal,
        detalhe: publicado.value.versao,
      });
    }
    if (Option.isNone(publicado) && !opcoes.primeiraPublicacao) {
      return yield* new SemManifestoPublicado({ motivo: "canal-vazio", canal: opcoes.canal });
    }
    return publicado;
  }
  if (opcoes.primeiraPublicacao) return Option.none<Manifesto>();
  return yield* new SemManifestoPublicado({ motivo: "sem-fonte", canal: opcoes.canal });
});

/** Se `commit` contém `ancestral` (é ele ou descende dele). */
const contem = Effect.fn("fabrica_atualizacao.contem")(function* (commit: string, ancestral: string, raiz: string) {
  return yield* Git.executar(["merge-base", "--is-ancestor", ancestral, commit], { cwd: raiz }).pipe(
    Effect.as(true),
    Effect.catchTags({
      GitFalhou: (cause) =>
        cause.codigo === 1
          ? Effect.succeed(false)
          : Effect.fail(new EtapaFalhou({ etapa: "git merge-base --is-ancestor", cause })),
    }),
  );
});

/** O nome inteiro: uma branch ou tag local chamada `origin/main` não o encobre. */
const ORIGIN_MAIN = "refs/remotes/origin/main";

/**
 * O commit que se publica está na `main` do GitHub (`origin/main`). O de uma branch não serve: o rebase do
 * PR troca o SHA dele, e a publicação seguinte, da `main`, não descenderia do publicado.
 */
const conferirNaMain = Effect.fn("fabrica_atualizacao.conferirNaMain")(function* (commit: string, raiz: string) {
  const recusar = (problema: string) => new ConferenciaRecusada({ conferencia: "main", itens: [problema] });
  const main = yield* Git.tentar(["rev-parse", "--verify", "--quiet", ORIGIN_MAIN], { cwd: raiz });
  if (Option.isNone(main)) return yield* recusar("não achei a origin/main neste clone: rode git fetch origin main");
  if (!(yield* contem(ORIGIN_MAIN, commit, raiz))) {
    return yield* recusar(
      `o commit ${commit} não está na origin/main: publique da main atualizada (git fetch origin; o commit entra por PR)`,
    );
  }
});

/**
 * O commit novo descende do commit do manifesto publicado (`git merge-base --is-ancestor`): a versão nova
 * não saiu de um ramo que perdeu o que já foi publicado. Recusa com `CommitPublicadoAusente` se o commit
 * publicado não está neste clone, em vez de pular a conferência.
 */
export const conferirDescendencia = Effect.fn("fabrica_atualizacao.conferirDescendencia")(function* (
  publicado: Manifesto,
  commit: string,
  raiz: string,
) {
  const existe = yield* Git.tentar(["cat-file", "-e", `${publicado.commit}^{commit}`], { cwd: raiz });
  if (Option.isNone(existe)) {
    return yield* new CommitPublicadoAusente({ commit: publicado.commit, canal: publicado.canal });
  }
  if (!(yield* contem(commit, publicado.commit, raiz))) {
    return yield* new ConferenciaRecusada({
      conferencia: "publicado",
      itens: [
        `o commit ${commit} não descende do ${publicado.commit}, o do manifesto publicado (versão ${publicado.versao}): publique de um commit que contém o publicado`,
      ],
    });
  }
});

const canal = Effect.fn("fabrica_atualizacao.canal")(function* (
  contexto: ContextoFabrica,
  opcoes: {
    /** Sem ela, a de hoje (`proximaVersao`). */
    readonly versao: Option.Option<string>;
    /** Publica mesmo com as fontes iguais às da última versão guardada (só skills ou tarefas novas). */
    readonly mesmasFontes: boolean;
    readonly repositorio: Option.Option<string>;
    /** O manifesto publicado do canal num arquivo (no lugar de baixá-lo de `repositorio`). */
    readonly manifestoPublicado: Option.Option<string>;
    /** Sem manifesto publicado com que conferir: só na primeira publicação do canal. */
    readonly primeiraPublicacao: boolean;
    readonly anteriores: ReadonlyArray<string>;
    readonly appMinimo: string;
  },
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const { raiz } = contexto;
  const canalNovo: Canal = "beta";
  const commit = (yield* git(["rev-parse", "--short", "HEAD"], raiz)).trim();
  const dataCommit = (yield* git(["show", "-s", "--format=%cI", "HEAD"], raiz)).trim();
  const problemaData = problemaDataCommit(dataCommit, DateTime.toEpochMillis(yield* DateTime.now));
  if (problemaData !== undefined) return yield* new ConferenciaRecusada({ conferencia: "data", itens: [problemaData] });
  const paraPublicar = Option.isSome(opcoes.repositorio);
  if (paraPublicar) yield* conferirNaMain(commit, raiz);
  if ((yield* git(["status", "--porcelain", "--", ...PASTAS_DO_COMMIT], raiz)).trim() !== "") {
    yield* Console.warn(`aviso: há mudanças fora do commit nas fontes; a base sai do commit ${commit}, sem elas`);
  }
  const pasta = pastaFabrica(path, raiz, paraPublicar);
  const arvore = yield* arvoreDoCommit(commit, path.join(pasta, "arvore"), raiz);
  const naoClassificadas = fontesNaoClassificadas(yield* etapa("listar as fontes", () => arquivosFonte(arvore)));
  if (naoClassificadas.length > 0) {
    return yield* new ConferenciaRecusada({ conferencia: "fontes", itens: naoClassificadas });
  }
  const { chave, chaves } = yield* lerChave(contexto, paraPublicar);
  const publicado = yield* manifestoPublicado({
    arquivo: opcoes.manifestoPublicado,
    url: Option.map(opcoes.repositorio, (repositorio) => urlManifesto(contexto.feed(repositorio), canalNovo)),
    primeiraPublicacao: opcoes.primeiraPublicacao,
    chaves,
    canal: canalNovo,
  });
  if (Option.isSome(publicado)) yield* conferirDescendencia(publicado.value, commit, raiz);
  const bases = path.join(pasta, "bases");
  yield* fs.makeDirectory(bases, { recursive: true });
  const existentes = (yield* fs.readDirectory(bases))
    .filter((nome) => nome.endsWith(".sqlite"))
    .map((nome) => nome.slice(0, -".sqlite".length));
  // A versão nova passa também da publicada: a geração de outro computador não se repete aqui, e uma
  // publicada de data posterior ao dia local (outro fuso, relógio atrasado) dá o `.N` seguinte dela.
  const versao = Option.isSome(opcoes.versao)
    ? opcoes.versao.value
    : proximaVersao(DateTime.formatIsoDate(DateTime.setZone(yield* DateTime.now, DateTime.zoneMakeLocal())), [
        ...existentes,
        ...Option.toArray(Option.map(publicado, (manifesto) => manifesto.versao)),
      ]);
  if (Option.isSome(publicado)) {
    // A versão e a data antes de compilar; `gerarCanal` confere de novo, com as retiradas do commit.
    const contra = conferirContraPublicado(
      { versao, dataCommit, skillsRetiradas: publicado.value.skills_retiradas },
      publicado.value,
    );
    if (contra.length > 0) return yield* new ConferenciaRecusada({ conferencia: "publicado", itens: contra });
  }
  const saida = path.join(pasta, `${canalNovo}-${versao}`);
  yield* fs.remove(saida, { recursive: true, force: true });
  // O banco compila num temporário e só vai para `bases/`, com o registro, quando tudo passou: uma recusa
  // não deixa em `bases/` uma versão que nunca saiu (a geração seguinte pularia a versão e faria patch dela).
  const compilando = path.join(pasta, "compilando");
  yield* fs.remove(compilando, { recursive: true, force: true });
  yield* fs.makeDirectory(compilando, { recursive: true });
  const banco = path.join(compilando, `${versao}.sqlite`);
  const gerar = Effect.gen(function* () {
    yield* Console.log(`compilando a base ${versao} do commit ${commit}…`);
    const compilado = yield* compilarBase({ node: contexto.node, arvore, destino: banco, versao, commit });
    // As três versões anteriores guardadas, além das dadas.
    const guardadas = (yield* fs.readDirectory(bases))
      .filter((nome) => nome.endsWith(".sqlite") && nome !== `${versao}.sqlite`)
      .map((nome) => path.join(bases, nome))
      .filter((caminho) => {
        const info = lerInfoBanco(caminho);
        return info !== null && compararVersoes(info.versao, versao) < 0;
      })
      .sort((a, b) => compararVersoes(lerInfoBanco(a)!.versao, lerInfoBanco(b)!.versao))
      .slice(-3);
    const ultima = guardadas.length === 0 ? null : lerInfoBanco(guardadas.at(-1)!);
    if (!opcoes.mesmasFontes && ultima !== null && ultima.fontesSha256 === compilado.fontesSha256) {
      return yield* new BaseSemMudanca({ versao, anterior: ultima.versao });
    }
    const dadas = yield* Effect.forEach(opcoes.anteriores, expandir);
    const anteriores = [...new Set([...dadas, ...guardadas])];
    yield* Console.log(`empacotando (zstd 19; patches de ${anteriores.length} versões anteriores)…`);
    // As versões geradas antes desta (neste computador) e o manifesto publicado do canal: os commits dos
    // dois conferem os registros só de acréscimos, e as skills, a guarda de versão.
    const registros = registrosAnteriores(yield* versoesGuardadas(bases), versao);
    const commitsAnteriores = [
      ...new Set([
        ...Option.toArray(Option.map(publicado, (manifesto) => manifesto.commit)),
        ...registros.slice(-1).map((registro) => registro.commit),
      ]),
    ];
    const publicacoes: ReadonlyArray<PublicacaoAnterior> = registros.map((registro) => ({
      versao: registro.versao,
      origem: "registro-local",
      skills: registro.skills ?? [],
    }));
    const skills = yield* skillsDoApp(arvore);
    const { tarefas, contribuidores } = yield* tarefasDoCatalogo(arvore, skills);
    const retiradas = yield* skillsRetiradas(arvore, raiz, commitsAnteriores);
    const itens = yield* novidades(arvore, raiz, versao, commitsAnteriores);
    const gerado = yield* etapa("gerar o canal", () =>
      gerarCanal({
        saida,
        canal: canalNovo,
        commit,
        dataCommit,
        banco,
        anteriores,
        skills,
        publicacoes,
        ...(Option.isSome(publicado) ? { publicado: publicado.value } : {}),
        skillsRetiradas: retiradas,
        tarefas,
        contribuidores,
        appMinimo: opcoes.appMinimo,
        novidades: itens,
        chave,
        ...(Option.isNone(opcoes.repositorio) ? {} : { urlPacotes: urlPacoteBase(versao) }),
      }),
    );
    yield* fs.rename(banco, path.join(bases, `${versao}.sqlite`));
    yield* fs.writeFileString(
      path.join(bases, `${versao}.json`),
      // @effect-diagnostics-next-line globalJsonInEffect:off -- objeto de cadeias montado aqui; não há como falhar
      `${JSON.stringify({ versao: versao, commit, canal: canalNovo, skills: gerado.skillsPublicadas }, null, 2)}\n`,
    );
    yield* Console.log(
      `catálogo: ${tarefas.length} tarefas, ${skills.length} skills, ${retiradas.length} skills retiradas`,
    );
    for (const arquivo of gerado.arquivos) {
      const bytes = Number((yield* fs.stat(path.join(saida, arquivo))).size);
      yield* Console.log(`  ${arquivo}  ${(bytes / 1024 / 1024).toFixed(2)} MB`);
    }
    yield* Console.log(`saída: ${saida}`);
  });
  yield* gerar.pipe(
    Effect.onError(() =>
      Effect.all([
        fs.remove(compilando, { recursive: true, force: true }),
        fs.remove(saida, { recursive: true, force: true }),
      ]).pipe(Effect.ignore),
    ),
    Effect.ensuring(fs.remove(arvore, { recursive: true, force: true }).pipe(Effect.ignore)),
  );
  yield* fs.remove(compilando, { recursive: true, force: true });
});

/**
 * Promove uma versão do beta ao estável: os mesmos pacotes já publicados (o release `base-<versao>`), o
 * mesmo catálogo de tarefas e as mesmas skills retiradas, que vão dentro do manifesto; só o manifesto do
 * estável, conferido e assinado de novo. Nada se recompila.
 */
const promover = Effect.fn("fabrica_atualizacao.promover")(function* (
  contexto: ContextoFabrica,
  opcoes: {
    readonly de: Canal;
    readonly para: Canal;
    readonly versao: string;
    /** Só se promove o que é para publicar: os pacotes são os do release do beta, com o endereço no manifesto. */
    readonly repositorio: string;
    /** O canal de destino ainda não tem manifesto publicado. */
    readonly primeiraPublicacao: boolean;
  },
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const pasta = pastaFabrica(path, contexto.raiz, true);
  const origem = path.join(pasta, `${opcoes.de}-${opcoes.versao}`);
  const nome = arquivoManifesto(opcoes.de);
  if (!(yield* fs.exists(path.join(origem, nome)))) {
    return yield* new PreRequisitoAusente({
      falta: `o manifesto ${nome}`,
      caminho: origem,
      comoGerar: `gere antes: pnpm fabrica canal --versao ${opcoes.versao} --repositorio ${opcoes.repositorio}`,
    });
  }
  const texto = yield* fs.readFileString(path.join(origem, nome));
  const assinatura = yield* fs.readFileString(path.join(origem, `${nome}${SUFIXO_ASSINATURA}`));
  const { chave, chaves } = yield* lerChave(contexto, true);
  // A referência é o manifesto publicado do canal de destino: a versão promovida é mais nova que ele, de
  // commit que descende do dele, e não tira retirada.
  const publicado = yield* manifestoPublicado({
    arquivo: Option.none(),
    url: Option.some(urlManifesto(contexto.feed(opcoes.repositorio), opcoes.para)),
    primeiraPublicacao: opcoes.primeiraPublicacao,
    chaves,
    canal: opcoes.para,
  });
  const origemManifesto = yield* etapa("ler o manifesto a promover", () =>
    lerManifestoPublicado({ texto, assinatura, chaves, canal: opcoes.de }),
  );
  if (Option.isSome(publicado)) yield* conferirDescendencia(publicado.value, origemManifesto.commit, contexto.raiz);
  const agora = DateTime.toDateUtc(yield* DateTime.now);
  const { manifesto, arquivos } = yield* etapa("promover o manifesto", () =>
    promoverManifesto({
      texto,
      assinatura,
      de: opcoes.de,
      para: opcoes.para,
      chave,
      chaves,
      agora,
      ...(Option.isSome(publicado) ? { publicado: publicado.value } : {}),
    }),
  );
  const saida = path.join(pasta, `${opcoes.para}-${opcoes.versao}`);
  yield* fs.remove(saida, { recursive: true, force: true });
  yield* fs.makeDirectory(saida, { recursive: true });
  for (const [arquivo, conteudo] of arquivos) yield* fs.writeFileString(path.join(saida, arquivo), conteudo);
  yield* Console.log(`manifesto ${arquivoManifesto(manifesto.canal)} da versão ${manifesto.versao} em ${saida}`);
  yield* Console.log(
    `publique com: pnpm fabrica publicar --canal ${opcoes.para} --versao ${opcoes.versao} --repositorio ${opcoes.repositorio}`,
  );
});

/** O release no GitHub, ou `None` se ele não existe ou o `gh` não respondeu (o `create` seguinte diz por quê). */
const lerRelease = Effect.fn("fabrica_atualizacao.lerRelease")(function* (release: ReleaseImutavel) {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const args = ["release", "view", release.tag, "--repo", release.repositorio, "--json", "isDraft,assets"];
  const [saida, codigo] = yield* Effect.scoped(
    Effect.gen(function* () {
      const processo = yield* spawner.spawn(
        ChildProcess.make("gh", args, { stdin: "ignore", stdout: "pipe", stderr: "ignore" }),
      );
      return yield* Effect.all([Stream.mkString(Stream.decodeText(processo.stdout)), processo.exitCode], {
        concurrency: "unbounded",
      });
    }),
  ).pipe(
    Effect.catchTags({ PlatformError: (cause) => Effect.fail(new EtapaFalhou({ etapa: "gh release view", cause })) }),
  );
  if (Number(codigo) !== 0) return Option.none<ReleaseNoGitHub>();
  return yield* decodificarRelease(saida).pipe(
    Effect.asSome,
    Effect.catchTags({
      SchemaError: (cause) => Effect.fail(new EtapaFalhou({ etapa: "ler o release publicado", cause })),
    }),
  );
});

/** Completa o release imutável que já existe (`retomarRelease`); devolve `false` se ele não existe. */
const completarRelease = Effect.fn("fabrica_atualizacao.completarRelease")(function* (release: ReleaseImutavel) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const noGitHub = yield* lerRelease(release);
  if (Option.isNone(noGitHub)) return false;
  yield* Console.log(`  (o release ${release.tag} já existe: confiro e completo)`);
  const locais = yield* Effect.forEach(
    release.arquivos,
    Effect.fnUntraced(function* (caminho) {
      // por arquivo: o span é o de `completarRelease`
      const dados = yield* fs.readFile(caminho);
      return { caminho, nome: path.basename(caminho), tamanho: dados.length, sha256: yield* sha256(dados) };
    }),
  );
  const { comandos, diferentes } = retomarRelease(release, noGitHub.value, locais);
  if (diferentes.length > 0) return yield* new ConferenciaRecusada({ conferencia: "release", itens: diferentes });
  for (const args of comandos) {
    yield* Console.log(textoComando(args));
    yield* exigirProcesso(args.slice(0, 3).join(" "), args);
  }
  return true;
});

/**
 * Mostra cada comando e, com `executar`, roda. O release do canal que já existe não é falha, e o de uma
 * versão se completa (`completarRelease`): repetir uma publicação interrompida a termina.
 */
const executarComandos = Effect.fn("fabrica_atualizacao.executarComandos")(function* (
  comandos: ReadonlyArray<ComandoGh>,
  executar: boolean,
) {
  for (const comando of comandos) {
    yield* Console.log(textoComando(comando.args));
    if (!executar) continue;
    if (comando.imutavel !== undefined && (yield* completarRelease(comando.imutavel))) continue;
    const nome = comando.args.slice(0, 3).join(" ");
    const codigo = yield* rodarProcesso(nome, comando.args);
    if (codigo === 0) continue;
    if (!comando.podeJaExistir) return yield* new EtapaFalhou({ etapa: nome, codigo });
    yield* Console.log("  (o release do canal já existe)");
  }
  if (!executar) yield* Console.log("\n(só mostrei os comandos; rode de novo com --executar para publicar)");
});

/** A versão de um manifesto, de qualquer formato; `None` se não é JSON inteiro ou não a tem. */
const lerVersao = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Struct({ versao: VersaoBase })));

/**
 * O manifesto que vai ao canal, conferido antes de qualquer `gh`: assinado por chave que o app aceita, do
 * canal e da versão pedidos e, com `executar`, não mais velho que o que o canal já publica (repetir o
 * comando de uma versão antiga tiraria a nova do ar). Do que está no canal só interessa a versão, sem a
 * assinatura: a troca que caiu no meio deixa manifesto e assinatura que não se conferem, e é repetindo o
 * `publicar` que ela se conserta.
 */
const conferirPublicacao = Effect.fn("fabrica_atualizacao.conferirPublicacao")(function* (
  contexto: ContextoFabrica,
  opcoes: {
    readonly canal: Canal;
    readonly versao: string;
    readonly repositorio: string;
    readonly executar: boolean;
    readonly texto: string;
    readonly assinatura: string;
  },
) {
  const { canal, texto, assinatura } = opcoes;
  const recusar = (problema: string) => new ConferenciaRecusada({ conferencia: "publicado", itens: [problema] });
  const chaves = yield* chavesDoApp(contexto.chavesPublicas);
  const { versao } = yield* etapa("conferir o manifesto a publicar", () =>
    lerManifestoPublicado({ texto, assinatura, chaves, canal }),
  );
  if (versao !== opcoes.versao)
    return yield* recusar(`o manifesto gerado é da versão ${versao}, não da ${opcoes.versao}`);
  if (!opcoes.executar) return;
  const noAr = yield* baixarSemConferir(urlManifesto(contexto.feed(opcoes.repositorio), canal));
  if (Option.isNone(noAr)) return;
  const publicado = lerVersao(noAr.value);
  if (Option.isNone(publicado)) {
    yield* Console.log(`o manifesto no canal ${canal} está ilegível (envio que caiu no meio?): vai ser trocado`);
    return;
  }
  if (compararVersoes(versao, publicado.value.versao) < 0) {
    return yield* recusar(
      `o canal ${canal} já publica a ${publicado.value.versao}, mais nova que a ${versao}; para tirar do ar uma versão ruim, ` +
        'veja "Desfazer uma publicação ruim" em packages/atualizacao/README.md',
    );
  }
});

const publicar = Effect.fn("fabrica_atualizacao.publicar")(function* (
  contexto: ContextoFabrica,
  opcoes: { readonly canal: Canal; readonly versao: string; readonly repositorio: string; readonly executar: boolean },
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const saida = path.join(pastaFabrica(path, contexto.raiz, true), `${opcoes.canal}-${opcoes.versao}`);
  if (!(yield* fs.exists(saida))) {
    return yield* new PreRequisitoAusente({
      falta: "a saída do canal",
      caminho: saida,
      comoGerar: `rode antes: pnpm fabrica ${opcoes.canal === "beta" ? "canal" : `promover --de beta --para ${opcoes.canal}`} --versao ${opcoes.versao} --repositorio ${opcoes.repositorio}`,
    });
  }
  const manifesto = arquivoManifesto(opcoes.canal);
  const assinatura = `${manifesto}${SUFIXO_ASSINATURA}`;
  yield* conferirPublicacao(contexto, {
    ...opcoes,
    texto: yield* fs.readFileString(path.join(saida, manifesto)),
    assinatura: yield* fs.readFileString(path.join(saida, assinatura)),
  });
  const pacotes = (yield* fs.readDirectory(saida))
    .filter((nome) => nome !== manifesto && nome !== assinatura)
    .sort()
    .map((nome) => path.join(saida, nome));
  const comandos = comandosPublicacao({
    canal: opcoes.canal,
    versao: opcoes.versao,
    repositorio: opcoes.repositorio,
    pacotes,
    manifesto: [path.join(saida, manifesto), path.join(saida, assinatura)],
  });
  yield* executarComandos(comandos, opcoes.executar);
});

/** Onde o `dist` do desktop deixa os instaladores e os `latest*.yml`. */
const pastaPacotes = (path: Path.Path, raiz: string) => path.join(raiz, "apps", "desktop", "dist", "pacotes");

const instaladoresDoDisco = Effect.fn("fabrica_atualizacao.instaladoresDoDisco")(function* (
  pacotes: string,
  versao: string,
) {
  const fs = yield* FileSystem.FileSystem;
  if (!(yield* fs.exists(pacotes))) return [];
  return (yield* fs.readDirectory(pacotes)).filter((nome) => instaladorPublicavel(nome, versao)).sort();
});

/**
 * Os instaladores do disco são os que os anúncios citam: o sha512 de cada um bate, e nenhum fica sem
 * anúncio (o do outro sistema, gerado depois do `anunciar-app`: publicado assim, ele iria ao release
 * imutável sem ninguém o receber). O `.blockmap` não se cita: acompanha o instalador, e o que se baixa com
 * ele passa pelo sha512 do instalador.
 */
const conferirInstaladores = Effect.fn("fabrica_atualizacao.conferirInstaladores")(function* (
  pacotes: string,
  instaladores: ReadonlyArray<string>,
  anunciados: AnuncioLido["instaladores"],
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const diferentes = yield* Effect.filter(
    anunciados.filter(({ nome }) => instaladores.includes(nome)),
    Effect.fnUntraced(function* (anunciado) {
      // por arquivo: o span é o de `conferirInstaladores`
      return (yield* sha512(yield* fs.readFile(path.join(pacotes, anunciado.nome)))) !== anunciado.sha512;
    }),
  );
  const nomes = new Set(anunciados.map(({ nome }) => nome));
  const problemas = [
    ...anunciados
      .filter(({ nome }) => !instaladores.includes(nome))
      .map(({ nome }) => `${nome} não está em ${pacotes}`),
    ...diferentes.map(({ nome }) => `${nome} não é o do anúncio (o sha512 é outro): refaça o dist e o anunciar-app`),
    ...instaladores
      .filter((nome) => !nomes.has(nome.replace(/\.blockmap$/, "")))
      .map((nome) => `${nome} não está em nenhum anúncio: rode o anunciar-app de novo`),
  ];
  if (problemas.length > 0) return yield* new ConferenciaRecusada({ conferencia: "anuncio", itens: problemas });
});

/**
 * O canal não anuncia, para o mesmo sistema, uma versão mais nova que esta. Do que está no ar só interessa a
 * versão, sem a assinatura, como em `conferirPublicacao`: a troca que caiu no meio se conserta repetindo o
 * `publicar-app`, e os anúncios de antes da assinatura não a têm.
 */
const conferirNoCanal = Effect.fn("fabrica_atualizacao.conferirNoCanal")(function* (
  feed: string,
  canal: Canal,
  versao: string,
  nome: string,
) {
  const noAr = yield* baixarSemConferir(urlNoCanal(feed, canal, nome), `o ${nome} publicado`);
  if (Option.isNone(noAr)) return;
  const publicada = versaoAnunciada(noAr.value);
  if (publicada === undefined) {
    yield* Console.log(`o ${nome} no canal ${canal} está ilegível (envio que caiu no meio?): vai ser trocado`);
    return;
  }
  if (!atende(publicada, versao)) {
    return yield* new ConferenciaRecusada({
      conferencia: "anuncio",
      itens: [
        `o ${nome} do canal ${canal} já é da ${publicada}, mais nova que a ${versao}; para tirar do ar uma versão ruim, ` +
          'veja "Desfazer uma publicação ruim" em packages/atualizacao/README.md',
      ],
    });
  }
});

const pastaDoAnuncio = (path: Path.Path, raiz: string, canal: Canal, versao: string, paraPublicar: boolean) =>
  path.join(pastaFabrica(path, raiz, paraPublicar), `app-${canal}-${versao}`);

/**
 * Assina o anúncio de uma versão do app: os `latest*.yml` de `apps/desktop/dist/pacotes` (de
 * `pnpm --filter @simplifica-if/desktop dist`, em cada sistema; no macOS, com `--assinar`), reescritos para o
 * release imutável `app-v<versao>`, com o canal dentro, e conferidos contra os instaladores do disco. Tudo se
 * confere antes de pedir a senha e de mexer na pasta de saída, que pode guardar os que estão no ar.
 */
const anunciarApp = Effect.fn("fabrica_atualizacao.anunciarApp")(function* (
  contexto: ContextoFabrica,
  opcoes: {
    readonly canal: Canal;
    readonly versao: string;
    /** Sem ele, é ensaio: aceita chave fora da política e grava em `tmp/fabrica/ensaio/`. */
    readonly repositorio: Option.Option<string>;
  },
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const { canal, versao } = opcoes;
  const pacotes = pastaPacotes(path, contexto.raiz);
  const nomes = yield* Effect.filter(ARQUIVOS_ANUNCIO, (nome) => fs.exists(path.join(pacotes, nome)));
  if (nomes.length === 0) {
    return yield* new PreRequisitoAusente({
      falta: "latest*.yml",
      caminho: pacotes,
      comoGerar: "rode o dist (sem --dir) antes",
    });
  }
  const instaladores = yield* instaladoresDoDisco(pacotes, versao);
  const anuncios = yield* Effect.forEach(
    nomes,
    Effect.fnUntraced(function* (nome) {
      // por anúncio: o span é o de `anunciarApp`
      const original = yield* fs.readFileString(path.join(pacotes, nome));
      const texto = yield* etapa(`reescrever ${nome}`, () =>
        reescreverLatestYml(original, { versao, canal, arquivo: nome, instaladores }),
      );
      const lido = yield* etapa(`ler ${nome}`, () => lerAnuncio(texto));
      return { nome, texto, instaladores: lido.instaladores };
    }),
  );
  yield* conferirInstaladores(
    pacotes,
    instaladores,
    anuncios.flatMap((anuncio) => anuncio.instaladores),
  );
  const paraPublicar = Option.isSome(opcoes.repositorio);
  if (Option.isSome(opcoes.repositorio)) {
    const feed = contexto.feed(opcoes.repositorio.value);
    for (const { nome } of anuncios) yield* conferirNoCanal(feed, canal, versao, nome);
  }
  const { chave } = yield* lerChave(contexto, paraPublicar);
  const saida = pastaDoAnuncio(path, contexto.raiz, canal, versao, paraPublicar);
  yield* fs.remove(saida, { recursive: true, force: true });
  yield* fs.makeDirectory(saida, { recursive: true });
  for (const { nome, texto } of anuncios) {
    yield* fs.writeFileString(path.join(saida, nome), texto);
    yield* fs.writeFileString(
      path.join(saida, `${nome}${SUFIXO_ASSINATURA}`),
      assinarAnuncio(texto, versao, { canal, arquivo: nome }, chave),
    );
  }
  yield* Console.log(`anúncio da ${versao} no canal ${canal} (${nomes.join(", ")}) em ${saida}`);
  if (Option.isSome(opcoes.repositorio)) {
    yield* Console.log(
      `publique com: pnpm fabrica publicar-app --canal ${canal} --versao ${versao} --repositorio ${opcoes.repositorio.value}`,
    );
  }
});

/**
 * Publica o que o `anunciar-app` assinou, sem chave nem senha: confere cada anúncio como o app o confere
 * (chave da política, canal, arquivo), a versão, os instaladores do disco e, com `executar`, que o canal não
 * tem versão mais nova. Os instaladores vão para o release imutável `app-v<versao>`, e os anúncios, com as
 * assinaturas, para o release fixo do canal, onde o app procura. Uma queda se conserta repetindo o comando.
 */
const publicarApp = Effect.fn("fabrica_atualizacao.publicarApp")(function* (
  contexto: ContextoFabrica,
  opcoes: { readonly canal: Canal; readonly versao: string; readonly repositorio: string; readonly executar: boolean },
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const { canal, versao, repositorio } = opcoes;
  const saida = pastaDoAnuncio(path, contexto.raiz, canal, versao, true);
  const nomes = yield* Effect.filter(ARQUIVOS_ANUNCIO, (nome) => fs.exists(path.join(saida, nome)));
  const semAssinatura = yield* Effect.filter(nomes, (nome) =>
    Effect.map(fs.exists(path.join(saida, `${nome}${SUFIXO_ASSINATURA}`)), (existe) => !existe),
  );
  if (nomes.length === 0 || semAssinatura.length > 0) {
    return yield* new PreRequisitoAusente({
      falta: "o anúncio assinado do app",
      caminho: saida,
      comoGerar: `rode antes: pnpm fabrica anunciar-app --canal ${canal} --versao ${versao} --repositorio ${repositorio}`,
    });
  }
  const chaves = yield* chavesDoApp(contexto.chavesPublicas);
  const lidos = yield* Effect.forEach(
    nomes,
    Effect.fnUntraced(function* (nome) {
      // por anúncio: o span é o de `publicarApp`
      const texto = yield* fs.readFileString(path.join(saida, nome));
      const assinatura = yield* fs.readFileString(path.join(saida, `${nome}${SUFIXO_ASSINATURA}`));
      const lido = yield* etapa("conferir o anúncio a publicar", () =>
        conferirAnuncio({ texto, assinatura, chaves, canal, arquivo: nome, interpretar: lerAnuncio }),
      );
      if (lido.versao !== versao) {
        return yield* new ConferenciaRecusada({
          conferencia: "anuncio",
          itens: [`o ${nome} assinado é da versão ${lido.versao}, não da ${versao}`],
        });
      }
      return lido;
    }),
  );
  const pacotes = pastaPacotes(path, contexto.raiz);
  const instaladores = yield* instaladoresDoDisco(pacotes, versao);
  yield* conferirInstaladores(
    pacotes,
    instaladores,
    lidos.flatMap((lido) => lido.instaladores),
  );
  if (opcoes.executar) {
    for (const nome of nomes) yield* conferirNoCanal(contexto.feed(repositorio), canal, versao, nome);
  }
  const comandos = comandosPublicacaoApp({
    canal,
    versao,
    repositorio,
    instaladores: instaladores.map((nome) => path.join(pacotes, nome)),
    anuncios: nomes.flatMap((nome) => [path.join(saida, nome), path.join(saida, `${nome}${SUFIXO_ASSINATURA}`)]),
  });
  yield* executarComandos(comandos, opcoes.executar);
});

const proporNovidadesDe = Effect.fn("fabrica_atualizacao.proporNovidades")(function* (opcoes: {
  readonly de: string;
  readonly para: string;
  readonly versao: Option.Option<string>;
}) {
  const versao = Option.getOrElse(opcoes.versao, () => lerInfoBanco(opcoes.para)?.versao ?? "AAAA.MM.DD");
  const itens = yield* etapa("comparar as bases", () => proporNovidades(opcoes.de, opcoes.para));
  const hoje = DateTime.formatIsoDateUtc(yield* DateTime.now);
  yield* Console.log(
    `# ${itens.length} entradas propostas de ${opcoes.de} para ${opcoes.para}; revise o texto antes de colar.`,
  );
  yield* Console.log(proposta(versao, hoje, itens));
});

/* ------------------------------------------------------------------ linha de comando */

const flagCanal = (nome: string, padrao: Canal) =>
  Flag.ChoiceWithValue(
    nome,
    CANAIS_DISTRIBUICAO.map((canal) => [canal, canal] as const),
  ).pipe(Flag.withDefault(padrao));

const flagVersao = Flag.String("versao");

const flagVersaoApp = flagVersao.pipe(
  Flag.withDescription("X.Y.Z (a do apps/desktop/package.json)"),
  Flag.filter(
    (versao) => /^\d+\.\d+\.\d+$/.test(versao),
    () => "--versao no formato X.Y.Z",
  ),
);

const repositorioValido = (repositorio: string): boolean => {
  try {
    validarRepositorio(repositorio);
    return true;
  } catch {
    return false;
  }
};

const flagRepositorio = Flag.String("repositorio").pipe(
  Flag.withDescription("repositório do GitHub dos releases (dono/repo)"),
  Flag.filter(repositorioValido, (repositorio) => `--repositorio no formato dono/repo: ${repositorio}`),
);

const flagExecutar = Flag.Boolean("executar").pipe(
  Flag.withDescription("roda os comandos gh (sem ele, só os mostra)"),
  Flag.withDefault(false),
);

export const comandoFabrica = (contexto: ContextoFabrica) =>
  Command.make("fabrica").pipe(
    Command.withDescription("A fábrica da atualização: chave, canal, promoção e publicação da base e do app."),
    Command.withSubcommands([
      Command.make(
        "gerar-chave",
        { saida: Flag.String("saida").pipe(Flag.withDescription("pasta fora do repositório")) },
        ({ saida }) => gerarChave(saida, contexto.raiz),
      ).pipe(Command.withDescription("gera o par minisign (uma vez)")),
      Command.make(
        "canal",
        {
          canal: flagCanal("canal", "beta").pipe(
            Flag.filter(
              (canalDado) => canalDado === "beta",
              () =>
                "uma versão nova entra pelo beta; para o estável, use: pnpm fabrica promover --de beta --para estavel",
            ),
          ),
          versao: flagVersao.pipe(
            Flag.withDescription("AAAA.MM.DD (padrão: a de hoje, com .N se o dia já tem versão)"),
            Flag.filter(
              (versao) => /^\d{4}\.\d{2}\.\d{2}(\.\d+)?$/.test(versao),
              () => "--versao no formato AAAA.MM.DD",
            ),
            Flag.optional,
          ),
          mesmasFontes: Flag.Boolean("mesmas-fontes").pipe(
            Flag.withDescription("publica mesmo sem mudança nas fontes da base (só skills ou tarefas novas)"),
            Flag.withDefault(false),
          ),
          repositorio: flagRepositorio.pipe(Flag.optional),
          anterior: Flag.String("anterior").pipe(
            Flag.withDescription("kb.sqlite de uma versão anterior (um patch de cada)"),
            Flag.atLeast(0),
          ),
          appMinimo: Flag.String("app-minimo").pipe(Flag.withDefault(APP_MINIMO_PADRAO)),
          manifestoPublicado: Flag.String("manifesto-publicado").pipe(
            Flag.withDescription(
              "o manifesto publicado do canal (beta.json, com o .minisig ao lado), no lugar de baixá-lo de --repositorio",
            ),
            Flag.optional,
          ),
          primeiraPublicacao: Flag.Boolean("primeira-publicacao").pipe(
            Flag.withDescription("o canal ainda não tem manifesto publicado: gera sem conferir contra ele"),
            Flag.withDefault(false),
          ),
        },
        ({ versao, mesmasFontes, repositorio, anterior, appMinimo, manifestoPublicado, primeiraPublicacao }) =>
          canal(contexto, {
            versao,
            mesmasFontes,
            repositorio,
            manifestoPublicado,
            primeiraPublicacao,
            anteriores: anterior,
            appMinimo,
          }),
      ).pipe(Command.withDescription("compila, empacota e assina uma versão nova da base no beta")),
      Command.make(
        "promover",
        {
          de: flagCanal("de", "beta"),
          para: flagCanal("para", "estavel"),
          versao: flagVersao,
          repositorio: flagRepositorio,
          primeiraPublicacao: Flag.Boolean("primeira-publicacao").pipe(
            Flag.withDescription("o canal de destino ainda não tem manifesto publicado"),
            Flag.withDefault(false),
          ),
        },
        (opcoes) => promover(contexto, opcoes),
      ).pipe(
        Command.withDescription("promove uma versão a outro canal (só o manifesto), conferida contra o publicado nele"),
      ),
      Command.make(
        "publicar",
        { canal: flagCanal("canal", "beta"), versao: flagVersao, repositorio: flagRepositorio, executar: flagExecutar },
        (opcoes) => publicar(contexto, opcoes),
      ).pipe(Command.withDescription("mostra ou roda os comandos gh que publicam a base")),
      Command.make(
        "anunciar-app",
        { canal: flagCanal("canal", "beta"), versao: flagVersaoApp, repositorio: flagRepositorio.pipe(Flag.optional) },
        (opcoes) => anunciarApp(contexto, opcoes),
      ).pipe(
        Command.withDescription(
          "assina os latest*.yml do dist do app (sem --repositorio, um ensaio com qualquer chave)",
        ),
      ),
      Command.make(
        "publicar-app",
        {
          canal: flagCanal("canal", "beta"),
          versao: flagVersaoApp,
          repositorio: flagRepositorio,
          executar: flagExecutar,
        },
        (opcoes) => publicarApp(contexto, opcoes),
      ).pipe(Command.withDescription("confere o anúncio assinado e mostra ou roda os comandos gh que publicam o app")),
      Command.make(
        "propor-novidades",
        {
          de: Flag.String("de").pipe(Flag.withDescription("kb.sqlite anterior")),
          para: Flag.String("para").pipe(Flag.withDescription("kb.sqlite novo")),
          versao: flagVersao.pipe(Flag.optional),
        },
        proporNovidadesDe,
      ).pipe(Command.withDescription("propõe entradas de novidades.yaml pela diferença entre duas bases")),
    ]),
  );

/**
 * Para `EtapaFalhou`, mostra também o motivo de quem lançou: as funções de `@simplifica-if/atualizacao`
 * dizem o que está errado no manifesto, no yml ou na chave, sem conteúdo de segredo; o `GitFalhou` e o
 * erro da plataforma dizem só o comando e o código. A saída dos processos já foi ao terminal.
 */
const relatarEtapa = Effect.fn("fabrica_atualizacao.relatarEtapa")(function* (erro: EtapaFalhou) {
  const motivo = erro.cause instanceof Error ? `: ${erro.cause.message}` : "";
  yield* Console.error(`fabrica_atualizacao: ${erro.message}${motivo}`);
  return yield* sairCom(1);
});

if (import.meta.main) {
  executarPrincipal(
    "fabrica_atualizacao",
    Command.run(
      comandoFabrica({
        raiz: RAIZ_PROJETO,
        node: process.execPath,
        chavesPublicas: ATUALIZACAO_FABRICA.chavesPublicas,
        feed: feedGitHub,
      }),
      { version: "1.0.0" },
    ).pipe(Effect.catchTags({ EtapaFalhou: relatarEtapa })),
  );
}
