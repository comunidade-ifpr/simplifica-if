/**
 * `@simplifica-if/mcp/contribuidores`: o cadastro único de quem escreve e mantém as tarefas do app
 * (`catalogo/contribuidores.yaml`). As tarefas citam o contribuidor pelo `id`, e a interface mostra o
 * mini cartão (iniciais, nome, descrição profissional/lotação e e-mail institucional, quando houver).
 */
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Schema from "effect/Schema";
import { formatarErro } from "@simplifica-if/kb/esquema/mensagens";
import { parse, YAMLParseError } from "yaml";

export const ARQUIVO_CONTRIBUIDORES = "contribuidores.yaml";

const SLUG = /^[a-z0-9][a-z0-9-]*$/;
const USUARIO_GITHUB = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
const EMAIL_INSTITUCIONAL = /^[A-Za-z0-9._%+-]+@ifpr\.edu\.br$/i;

const texto = Schema.String.check(Schema.isMinLength(1));
const slug = Schema.String.check(Schema.isPattern(SLUG, { message: "esperava letras minúsculas, dígitos e hífen" }));

export const TIPOS_CONTRIBUIDOR = ["pessoa", "unidade"] as const;
export type TipoContribuidor = (typeof TIPOS_CONTRIBUIDOR)[number];

/**
 * Um contribuidor do catálogo (`catalogo/contribuidores.yaml`): pessoa física ou unidade/setor.
 * O catálogo é público: só e-mail institucional (`@ifpr.edu.br`) é aceito.
 */
export const Contribuidor = Schema.Struct({
  /** Permanente: citado em `mantenedor` e `autoria` das tarefas. */
  id: slug,
  nome: texto,
  tipo: Schema.Literals(TIPOS_CONTRIBUIDOR),
  /** Cargo, atuação ou unidade/campus (ex.: "Professor · Campus Paranaguá"). */
  descricao: texto,
  /** Apenas e-mail institucional (`@ifpr.edu.br`). */
  email: Schema.optionalKey(
    Schema.String.check(
      Schema.isPattern(EMAIL_INSTITUCIONAL, { message: "esperava um e-mail institucional (@ifpr.edu.br)" }),
    ),
  ),
  /** Usuário do GitHub, sem `@`; obrigatório quando o contribuidor é `mantenedor` de alguma tarefa. */
  github: Schema.optionalKey(
    Schema.String.check(Schema.isPattern(USUARIO_GITHUB, { message: "esperava um usuário do GitHub, sem @" })),
  ),
});
export type Contribuidor = typeof Contribuidor.Type;

/** Um registro de contribuidor que não entra no catálogo. */
export class ErroContribuidor extends Schema.TaggedError<ErroContribuidor>()("ErroContribuidor", {
  arquivo: Schema.String,
  detalhe: Schema.String,
  cause: Schema.optionalKey(Schema.Defect()),
}) {
  override get message(): string {
    return `contribuidores (${this.arquivo}): ${this.detalhe}`;
  }
}

export interface OpcoesLeituraContribuidores {
  readonly estrito?: boolean;
}

const decodificar = Schema.decodeUnknownResult(Contribuidor, { errors: "all" });
const decodificarEstrito = Schema.decodeUnknownResult(Contribuidor, { errors: "all", onExcessProperty: "error" });

function posicaoNoYaml(cause: unknown): string {
  const inicio = cause instanceof YAMLParseError ? cause.linePos?.[0] : undefined;
  return inicio === undefined ? "" : ` (linha ${inicio.line}, coluna ${inicio.col})`;
}

export interface ListaContribuidores {
  /** Em ordem alfabética do `id`. */
  readonly contribuidores: ReadonlyArray<Contribuidor>;
  readonly invalidos: ReadonlyArray<ErroContribuidor>;
}

/**
 * Lê uma lista de contribuidores já desserializada (do YAML ou do manifesto do canal), no modo tolerante
 * ou estrito. Um registro inválido ou de `id` repetido vai para `invalidos` sem derrubar os outros.
 */
export function decodificarContribuidores(
  itens: ReadonlyArray<unknown>,
  arquivo: string,
  opcoes: OpcoesLeituraContribuidores = {},
): ListaContribuidores {
  const porId = new Map<string, Contribuidor>();
  const invalidos: Array<ErroContribuidor> = [];
  const fn = opcoes.estrito === true ? decodificarEstrito : decodificar;
  for (const [indice, item] of itens.entries()) {
    const lido = fn(item);
    if (lido._tag === "Failure") {
      invalidos.push(
        new ErroContribuidor({
          arquivo,
          detalhe: `item nº ${indice + 1} inválido\n${formatarErro(lido.failure)
            .split("\n")
            .map((linha) => `  ${linha}`)
            .join("\n")}`,
        }),
      );
      continue;
    }
    if (porId.has(lido.success.id)) {
      invalidos.push(new ErroContribuidor({ arquivo, detalhe: `id "${lido.success.id}" repetido` }));
      continue;
    }
    porId.set(lido.success.id, lido.success);
  }
  return {
    contribuidores: [...porId.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)),
    invalidos,
  };
}

/** Lê o texto YAML de `contribuidores.yaml` (uma lista de contribuidores). */
export const lerTextoContribuidores = Effect.fn("contribuidores.lerTextoContribuidores")(function* (
  textoYaml: string,
  arquivo: string = ARQUIVO_CONTRIBUIDORES,
  opcoes: OpcoesLeituraContribuidores = {},
): Effect.fn.Return<ListaContribuidores, ErroContribuidor> {
  const yaml = yield* Effect.try({
    try: () => parse(textoYaml) as unknown,
    catch: (cause) => new ErroContribuidor({ arquivo, detalhe: `não é YAML válido${posicaoNoYaml(cause)}`, cause }),
  });
  if (!Array.isArray(yaml)) {
    return yield* new ErroContribuidor({ arquivo, detalhe: "esperava uma lista de contribuidores" });
  }
  return decodificarContribuidores(yaml, arquivo, opcoes);
});

/**
 * Lê `contribuidores.yaml` no caminho dado. Se o arquivo não existir, devolve lista vazia (sem erro);
 * se existir e for ilegível ou inválido, falha com `ErroContribuidor` ou devolve em `invalidos`.
 */
export const lerArquivoContribuidores = Effect.fn("contribuidores.lerArquivoContribuidores")(function* (
  caminho: string,
  opcoes: OpcoesLeituraContribuidores = {},
) {
  const fs = yield* FileSystem.FileSystem;
  const existe = yield* fs.exists(caminho).pipe(Effect.orElseSucceed(() => false));
  if (!existe) return { contribuidores: [], invalidos: [] } satisfies ListaContribuidores;
  const conteudo = yield* fs
    .readFileString(caminho)
    .pipe(
      Effect.mapError(
        (cause) => new ErroContribuidor({ arquivo: caminho, detalhe: "não foi possível ler o arquivo", cause }),
      ),
    );
  return yield* lerTextoContribuidores(conteudo, caminho, opcoes);
});

/** Os contribuidores vindos do manifesto do canal, no modo tolerante. */
export const lerContribuidoresDoCanal = (itens: ReadonlyArray<unknown>): ListaContribuidores =>
  decodificarContribuidores(itens, "catálogo baixado", {});

const codificar = Schema.encodeSync(Contribuidor);

/** Os contribuidores como vão no manifesto do canal: objetos JSON em ordem de `id`. */
export const contribuidoresParaOCanal = (contribuidores: ReadonlyArray<Contribuidor>) =>
  [...contribuidores].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)).map((item) => codificar(item));
