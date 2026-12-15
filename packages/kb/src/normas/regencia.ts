// @effect-diagnostics nodeBuiltinImport:off -- carregador síncrono de regencia.yaml, usado pela compilação do banco, pela validação da base e pela curadoria
/**
 * Regência (`base-conhecimento/regencia.yaml`): quais normas regem cada classe de cursos, com a regra
 * ancorada na norma. As regras conferidas (`confirmado_em`) entram no `kb.sqlite` (tabela `regencia`);
 * a sem conferência é rascunho, que só a curadoria vê (`kb regencia`, que lê este arquivo).
 *
 * - `regenciaDoYaml(texto)` / `carregarRegencia(raiz)`: o contrato (Effect Schema, chave desconhecida é erro);
 * - `regenciaConfirmada(normas)`: só as regras conferidas, o que vai para o banco;
 * - `linhasDasRegras(texto)`: a linha de cada regra no arquivo, a proveniência gravada no banco;
 * - `validarRegencia(raiz, ...)`: norma no registro e sem repetição, evidência no texto da base (a mesma
 *   conferência de `relacoes.yaml`), valores do alcance (e a marca `eja`) existentes no cadastro de cursos e transições
 *   de `transicoes.yaml` da própria norma.
 *
 * O cálculo sobre um curso é `normasQueRegemEm` (`regencia-curso.ts`), puro.
 */
import * as Schema from "effect/Schema";
import * as NodeFS from "node:fs";
import { isMap, isSeq, LineCounter, parse, parseDocument } from "yaml";
import { CAMINHOS, noCheckout } from "../caminhos.ts";
import { caminhoTexto, problemas } from "../esquema/mensagens.ts";
import { indiceDispositivos } from "./estrutura.ts";
import { carregarRegistro, type Registro } from "./registro.ts";
import { esquemaEvidencia, idAto, problemaDaEvidencia, textoNaoVazio } from "./relacoes.ts";
import type { Transicao } from "./vigencia.ts";

/** Os campos do cadastro do curso que o alcance de uma regra pode exigir, nesta ordem. */
export const CAMPOS_ALCANCE = ["nivel", "forma_oferta", "modalidade"] as const;
export type CampoAlcance = (typeof CAMPOS_ALCANCE)[number];

const valoresDoCampo = Schema.optionalKey(Schema.Array(textoNaoVazio).check(Schema.isMinLength(1), Schema.isUnique()));
const data = Schema.String.check(Schema.isPattern(/^\d{4}-\d{2}-\d{2}$/));

export const esquemaRegra = Schema.Struct({
  /**
   * Campo omitido vale qualquer valor; `{}` é todo curso. `eja: true` (texto no YAML failsafe) exige o
   * curso marcado `eja: true` no cadastro; sem a marca, o curso não é de EJA (decidível, nunca indeterminado).
   */
  alcance: Schema.Struct({
    nivel: valoresDoCampo,
    forma_oferta: valoresDoCampo,
    modalidade: valoresDoCampo,
    eja: Schema.optionalKey(Schema.Literal("true")),
  }),
  /** O que o cadastro não diz: mostrado ("rege se…"), nunca avaliado. */
  condicao: Schema.optionalKey(textoNaoVazio),
  /** IDs de `transicoes.yaml`, da própria norma, que valem para este alcance. */
  transicoes: Schema.optionalKey(Schema.Array(textoNaoVazio).check(Schema.isUnique())),
  evidencia: esquemaEvidencia,
  /** Conferência humana no texto; sem ela, a regra é rascunho. */
  confirmado_em: Schema.optionalKey(data),
  nota: Schema.optionalKey(textoNaoVazio),
});
export type RegraRegencia = typeof esquemaRegra.Type;

export const esquemaNormaRegencia = Schema.Struct({
  norma: idAto,
  regras: Schema.Array(esquemaRegra).check(Schema.isMinLength(1)),
});
export type NormaRegencia = typeof esquemaNormaRegencia.Type;

export const esquemaRegencia = Schema.Array(esquemaNormaRegencia);
const decodificarRegencia = Schema.decodeUnknownSync(esquemaRegencia, { onExcessProperty: "error", errors: "all" });

export function caminhoRegencia(raiz: string): string {
  return noCheckout(raiz, CAMINHOS.regencia);
}

/**
 * Contrato de `regencia.yaml` sobre o texto do arquivo (YAML `failsafe`: todo escalar é texto). Fora
 * do contrato, lança o `Schema.SchemaError` (texto em português por `esquema/mensagens.ts`).
 */
export function regenciaDoYaml(texto: string): NormaRegencia[] {
  return [...decodificarRegencia(parse(texto, { schema: "failsafe", uniqueKeys: true }) ?? [])];
}

/** Lê `regencia.yaml` e aplica o contrato; sem o arquivo, nenhuma regra. */
export function carregarRegencia(raiz: string): NormaRegencia[] {
  const arquivo = caminhoRegencia(raiz);
  return NodeFS.existsSync(arquivo) ? regenciaDoYaml(NodeFS.readFileSync(arquivo, "utf-8")) : [];
}

/** Só as regras conferidas (`confirmado_em`), na ordem do arquivo; a norma que fica sem regra sai. */
export function regenciaConfirmada(normas: ReadonlyArray<NormaRegencia>): NormaRegencia[] {
  return normas.flatMap((norma) => {
    const regras = norma.regras.filter((regra) => regra.confirmado_em !== undefined);
    return regras.length === 0 ? [] : [{ ...norma, regras }];
  });
}

/**
 * A linha (desde 1) de cada regra de `regencia.yaml`, por norma e regra, na ordem do arquivo. O texto
 * já passou pelo contrato (`regenciaDoYaml`).
 */
export function linhasDasRegras(texto: string): number[][] {
  const contador = new LineCounter();
  const documento = parseDocument(texto, { schema: "failsafe", lineCounter: contador });
  const normas = documento.contents;
  if (!isSeq(normas)) return [];
  return normas.items.map((norma) => {
    const regras = isMap(norma) ? norma.get("regras", true) : undefined;
    if (!isSeq(regras)) return [];
    return regras.items.map((regra) => {
      const inicio = (regra as { range?: readonly number[] | null }).range?.[0] ?? 0;
      return contador.linePos(inicio).line;
    });
  });
}

/** Lê `regencia.yaml` com a linha de cada regra (`linhasDasRegras`); sem o arquivo, nada. */
export function carregarRegenciaComLinhas(raiz: string): { normas: NormaRegencia[]; linhas: number[][] } {
  const arquivo = caminhoRegencia(raiz);
  if (!NodeFS.existsSync(arquivo)) return { normas: [], linhas: [] };
  const texto = NodeFS.readFileSync(arquivo, "utf-8");
  return { normas: regenciaDoYaml(texto), linhas: linhasDasRegras(texto) };
}

/** O cadastro de um curso, nos campos do alcance (`null` ou ausente: vazio no cadastro) e a marca `eja`. */
export type CadastroAlcance = { readonly [campo in CampoAlcance]?: string | null | undefined } & {
  readonly eja?: boolean | undefined;
};

/**
 * Validação semântica de `regencia.yaml` (ou de `texto`, no lugar do arquivo): a norma no registro
 * (base ou stub) e sem repetição, a evidência no texto da base, cada valor do alcance presente em
 * algum curso do cadastro (`cursos`) e cada transição em `transicoes` e da própria norma. Devolve as
 * mensagens de erro.
 */
export function validarRegencia(
  raiz: string,
  fontes: {
    readonly cursos: ReadonlyArray<CadastroAlcance>;
    readonly transicoes: ReadonlyArray<Transicao>;
    readonly registro?: Registro;
    readonly texto?: string;
  },
): string[] {
  let normas: NormaRegencia[];
  try {
    normas = fontes.texto === undefined ? carregarRegencia(raiz) : regenciaDoYaml(fontes.texto);
  } catch (erro) {
    if (Schema.isSchemaError(erro)) {
      return problemas(erro.issue).map((p) => `regencia.yaml: ${caminhoTexto(p.caminho)}: ${p.mensagem}`);
    }
    return [`regencia.yaml: ${(erro as Error).message.split("\n")[0]}`];
  }
  const registro = fontes.registro ?? carregarRegistro(raiz);
  const indice = indiceDispositivos(raiz);
  const existentes = new Map(
    CAMPOS_ALCANCE.map((campo) => [
      campo,
      new Set(fontes.cursos.flatMap((curso) => (curso[campo] ? [curso[campo]] : []))),
    ]),
  );
  const algumEja = fontes.cursos.some((curso) => curso.eja === true);
  const transicoes = new Map(fontes.transicoes.map((t) => [t.id, t]));
  const erros: string[] = [];
  const vistas = new Set<string>();
  normas.forEach((item, i) => {
    const rotulo = `regencia.yaml: ${i} (${item.norma})`;
    const entrada = registro.obter(item.norma);
    if (!entrada || entrada.situacao === "externo") erros.push(`${rotulo}: norma fora da base e dos stubs`);
    if (vistas.has(item.norma)) erros.push(`${rotulo}: norma repetida`);
    vistas.add(item.norma);
    item.regras.forEach((regra, j) => {
      const rotuloRegra = `${rotulo}: regras.${j}`;
      for (const campo of CAMPOS_ALCANCE) {
        for (const valor of regra.alcance[campo] ?? []) {
          if (!existentes.get(campo)!.has(valor)) {
            erros.push(`${rotuloRegra}: alcance.${campo} "${valor}" não existe no cadastro de cursos`);
          }
        }
      }
      if (regra.alcance.eja !== undefined && !algumEja) {
        erros.push(`${rotuloRegra}: alcance.eja: nenhum curso do cadastro tem eja: true`);
      }
      for (const id of regra.transicoes ?? []) {
        const transicao = transicoes.get(id);
        if (!transicao) erros.push(`${rotuloRegra}: transição ${id} não existe em transicoes.yaml`);
        else if (transicao.norma !== item.norma) {
          erros.push(`${rotuloRegra}: transição ${id} é da ${transicao.norma}, não desta norma`);
        }
      }
      const evidencia = problemaDaEvidencia(regra.evidencia, raiz, indice);
      if (evidencia !== null) erros.push(`${rotuloRegra}: ${evidencia}`);
    });
  });
  return erros;
}
