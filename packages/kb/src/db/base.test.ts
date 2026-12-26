// @effect-diagnostics nodeBuiltinImport:off -- confere o banco com as APIs síncronas de arquivos e roda o executável (node:crypto, node:child_process)
/**
 * O `kb.sqlite` compilado da base real (num diretório temporário, pelo `Compilador`): determinismo,
 * recall da busca de seções, coerência com os gabaritos da avaliação, literalidade das respostas e
 * igualdade entre o banco e a API de arquivos (dispositivos, correspondência, relações,
 * marcos, vigência, transições e regência: o rascunho fica fora do banco).
 *
 * As fontes normativas remontadas das tabelas (`FontesNormativas.layer`) e o que os serviços tiram
 * delas são conferidos contra os carregadores síncronos dos arquivos (os da compilação) e contra o
 * que se lê dos arquivos no próprio teste: é a volta da compilação. Sem o repositório: o tipo de
 * `layerSomenteLeitura` não exige `FileSystem`, e todas as consultas rodam sobre ela numa cópia do
 * banco num diretório vazio, também num executável (Node SEA). Compila três vezes (cerca de 10 s
 * cada; a terceira com `versao`, `commit` e `canal`).
 */
import * as NodeChildProcess from "node:child_process";
import * as NodeCrypto from "node:crypto";
import * as NodePath from "node:path";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { describe, expect, expectTypeOf, layer, vi } from "@effect/vitest";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import type * as SqlClient from "effect/sql/SqlClient";
import * as TestClock from "effect/testing/TestClock";
import { build as empacotar } from "vite-plus/pack";
import * as BaseKb from "../BaseKb.ts";
import * as Compilador from "../Compilador.ts";
import * as Cursos from "../Cursos.ts";
import * as FontesNormativas from "../FontesNormativas.ts";
import * as Impacto from "../Impacto.ts";
import * as Layers from "../layers.ts";
import * as Normas from "../Normas.ts";
import * as PacoteRevisaoPpc from "../PacoteRevisaoPpc.ts";
import * as Ppcs from "../Ppcs.ts";
import { INDICADORES } from "../adequacao/art71.ts";
import { criarCheckoutMinimo } from "../testes/checkout-minimo.ts";
import { avaliarBusca } from "../avaliacao/busca-secoes.ts";
import { lerSinonimos } from "../busca/sinonimos.ts";
import { carregarCorrespondencias } from "../normas/correspondencia.ts";
import { descendentes, indiceDispositivos, listarNormas } from "../normas/estrutura.ts";
import { obterDispositivo as obterDispositivoArquivos } from "../normas/estrutura.ts";
import { atosComVigencia } from "../normas/fontes-db.ts";
import { raizRepositorio } from "../caminhos.ts";
import { analisarFrontMatter } from "../normas/front-matter.ts";
import { metadadosDoIdNorma } from "../normas/ids.ts";
import { caminhoStubs, carregarRegistro, lerRegistroStubs } from "../normas/registro.ts";
import { carregarRegencia, regenciaConfirmada } from "../normas/regencia.ts";
import { normasQueRegemEm } from "../normas/regencia-curso.ts";
import { carregarRelacoes, sucessorasDe } from "../normas/relacoes.ts";
import {
  carregarFonteVigencia,
  carregarTransicoes,
  dataReferencia,
  derivarLinha,
  efeitoDaRelacao,
  inicioVigencia,
  statusEm,
  transicoesAplicaveis,
} from "../normas/vigencia.ts";
import {
  carregarIndicePpcs,
  citacoesDoArquivo,
  cobreDispositivo,
  lerTextoSecao,
  normasCitadasDoArquivo,
  ocorrenciaGravada,
  relatorioCitacoes,
} from "../ppcs/citacoes.ts";
import { palavrasDeCampi } from "../ppcs/secoes.ts";
import { lerTopicosFichas, lerTopicosSecoes } from "../ppcs/topicos.ts";
import { consultasDoExecutavel, NORMAS, PPC, todasAsConsultas } from "../testes/consultas.ts";
import * as PpcAvulso from "./ppc-avulso.ts";
import { tabelasCorrespondencia, transicoesDosAtos, vigenciaNaData } from "./consultas-normas.ts";
import { VERSAO_ESQUEMA } from "./esquema.ts";
import * as Sql from "./sql.ts";

const raiz = raizRepositorio();
const vigenciaArquivos = carregarFonteVigencia(raiz);
/** Registro e léxico do checkout, para o banco do PPC avulso. */
const doCheckout = () => ({ registro: carregarRegistro(raiz), sinonimos: lerSinonimos(raiz) });
/** Instante do relógio de teste durante as compilações: vira o mtime de cada banco. */
const INSTANTE = DateTime.toEpochMillis(DateTime.makeUnsafe("2026-11-13T12:00:00Z"));
const FICHAS_DA_ANALISE = "base-conhecimento/revisao-ppc/fichas/";

/**
 * A regência do checkout mínimo: uma regra conferida e uma em rascunho na mesma norma, e uma norma só
 * com rascunho. Só a conferida chega ao banco.
 */
const REGENCIA_MINIMA = `- norma: br/lei/2020/1
  regras:
    - alcance: { nivel: [médio] }
      confirmado_em: "2026-12-15"
      transicoes: [teste-art1]
      evidencia: { em: "br/lei/2020/1#art1", trecho: "teste mínimo" }
    - alcance: { nivel: [superior] }
      condicao: o curso for de teste
      evidencia: { em: "br/lei/2020/1#art1", trecho: "teste mínimo" }

- norma: br/lei/2020/2
  regras:
    - alcance: {}
      evidencia: { em: "br/lei/2020/1#art1", trecho: "teste mínimo" }
      nota: Só rascunho.
`;

/* ------------------------------------------------------------------ layers */

/** O banco compilado da base real (`a`) e bancos mínimos para determinismo/meta (`sa`, `sb`, `sc`). */
class Compilados extends Context.Service<
  Compilados,
  { readonly a: string; readonly sa: string; readonly sb: string; readonly sc: string }
>()("@simplifica-if/kb/db/base.test/Compilados") {}

const layerCompilados = Layer.effect(
  Compilados,
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const compilador = yield* Compilador.Compilador;
    const dir = yield* fs.makeTempDirectoryScoped({ prefix: "kb-base-" });
    const minimo = path.join(dir, "minimo");
    yield* criarCheckoutMinimo(minimo);
    yield* fs.writeFileString(path.join(minimo, "base-conhecimento/regencia.yaml"), REGENCIA_MINIMA);
    const [a, sa, sb, sc] = ["a", "sa", "sb", "sc"].map((nome) => path.join(dir, `${nome}.sqlite`)) as [
      string,
      string,
      string,
      string,
    ];
    // relógio de teste parado: o instante lido antes das fontes é conhecido
    yield* TestClock.setTime(INSTANTE);
    yield* compilador.compilar({ raiz, destino: a });
    yield* compilador.compilar({ raiz: minimo, destino: sa });
    yield* compilador.compilar({ raiz: minimo, destino: sb });
    yield* compilador.compilar({ raiz: minimo, destino: sc, versao: "2026.11.13", commit: "0123abcd", canal: "beta" });
    return { a, sa, sb, sc };
  }),
);

/** O `SqlClient` (só leitura) do banco `a`. */
const layerSqlA = Layer.unwrap(Effect.map(Compilados, (c) => BaseKb.layerSqlite({ caminho: c.a })));

/** Contexto dos testes: os serviços de consulta sobre o `SqlClient` do banco `a`. */
const layerTeste = Layers.layerConsultas.pipe(
  Layer.provideMerge(FontesNormativas.layer),
  Layer.provideMerge(layerSqlA),
  Layer.provideMerge(layerCompilados),
  Layer.provideMerge(Compilador.layer),
  Layer.provideMerge(NodeServices.layer),
);

/* ------------------------------------------------------------------ apoio */

/** Saída igual byte a byte (JSON, com a ordem das chaves), não só igualdade estrutural. */
const mesmoJson = (banco: unknown, arquivos: unknown) => expect(JSON.stringify(banco)).toBe(JSON.stringify(arquivos));

const lerTexto = (relativo: string) =>
  Effect.flatMap(FileSystem.FileSystem, (fs) => fs.readFileString(NodePath.join(raiz, relativo)));
const lerJson = (relativo: string) => Effect.map(lerTexto(relativo), (texto) => JSON.parse(texto) as unknown);
const linhasDe = (relativo: string) => Effect.map(lerTexto(relativo), (texto) => texto.split("\n"));

const sha256 = (arquivo: string) =>
  Effect.flatMap(FileSystem.FileSystem, (fs) =>
    Effect.map(fs.readFile(arquivo), (bytes) => NodeCrypto.createHash("sha256").update(bytes).digest("hex")),
  );

/** Véspera de uma data AAAA-MM-DD, em UTC. */
const vesperaDe = (data: string): string =>
  DateTime.formatIsoDateUtc(DateTime.subtract(DateTime.makeUnsafe(`${data}T00:00:00Z`), { days: 1 }));

const Texto = Schema.String;
const linhasSecoes = Sql.todas(
  Schema.Struct({
    id: Texto,
    tipo: Texto,
    titulo: Texto,
    linha_inicio: Schema.Number,
    linha_fim: Schema.Number,
    linha_texto: Schema.Number,
    texto: Texto,
  }),
);
const linhasCitacoes = Sql.todas(
  Schema.Struct({
    linha: Schema.Number,
    trecho: Texto,
    norma_id: Schema.NullOr(Texto),
    regra: Texto,
    secao_tipo: Schema.NullOr(Texto),
    papel: Texto,
  }),
);
const linhasRegenciaBanco = Sql.todas(
  Schema.Struct({
    norma_id: Texto,
    indice: Schema.Number,
    ordem: Schema.Number,
    alcance_json: Texto,
    transicoes_json: Schema.NullOr(Texto),
    confirmado_em: Texto,
    linha: Schema.Number,
  }),
);
const primeiroMarco = Sql.primeira(Schema.Struct({ vigente: Texto, normas_json: Texto }));
const linhasVigencias = Sql.todas(Schema.Struct({ de: Schema.NullOr(Texto) }));

/** Seções de um PPC, sem o prefixo do ID (o PPC avulso tem outro). */
const secoesDe = (ppcId: string) =>
  Effect.map(
    linhasSecoes(
      "SELECT id, tipo, titulo, linha_inicio, linha_fim, linha_texto, texto FROM secoes WHERE ppc_id = ? ORDER BY linha_inicio",
      [ppcId],
    ),
    (secoes) => secoes.map((s) => ({ ...s, id: s.id.slice(s.id.indexOf("#") + 1) })),
  );
const citacoesDe = (ppcId: string) =>
  linhasCitacoes(
    "SELECT linha, trecho, norma_id, regra, secao_tipo, papel FROM citacoes WHERE ppc_id = ? ORDER BY ordem",
    [ppcId],
  );

const servicos = Effect.all({
  normas: Normas.Normas,
  ppcs: Ppcs.Ppcs,
  cursos: Cursos.Cursos,
  impacto: Impacto.Impacto,
  pacote: PacoteRevisaoPpc.PacoteRevisaoPpc,
});

/* ------------------------------------------------------------------ testes */

// O layer sem nome monta os bancos num `beforeEach` preso ao sinal do teste: quem limita a montagem (três
// compilações da base, cerca de um minuto num runner lento) é o tempo do teste, não o `timeout` do layer.
// Com os 60 s do padrão, a montagem interrompida recomeçava a cada teste e a suíte passava de 30 min na CI.
vi.setConfig({ testTimeout: 300_000 });

layer(layerTeste, { timeout: "300 seconds" })((it) => {
  describe("kb.sqlite da base", () => {
    it.effect("dois builds sobre as mesmas fontes dão o mesmo arquivo", () =>
      Effect.gen(function* () {
        const { sa, sb } = yield* Compilados;
        expect(yield* sha256(sa)).toBe(yield* sha256(sb));
      }),
    );

    it.effect("o mtime do banco é o instante lido antes das fontes, não o do fim da compilação", () =>
      Effect.gen(function* () {
        // fonte editada durante a compilação fica mais nova que o banco e força a recompilação seguinte
        const fs = yield* FileSystem.FileSystem;
        const { a, sc } = yield* Compilados;
        for (const banco of [a, sc]) {
          const info = yield* fs.stat(banco);
          expect(Option.map(info.mtime, (d) => d.getTime())).toEqual(Option.some(INSTANTE));
        }
      }),
    );

    it.effect("recall@10 da busca de seções ≥ 0,8 (modo completo)", () =>
      Effect.gen(function* () {
        const resultado = yield* avaliarBusca({ raiz });
        expect(resultado.consultas).toBeGreaterThanOrEqual(20);
        expect(resultado.recall.completo).toBeGreaterThanOrEqual(0.8);
      }),
    );

    it.effect("respostas trazem texto literal e proveniência", () =>
      Effect.gen(function* () {
        const { normas, ppcs } = yield* servicos;
        const secoes = yield* ppcs.buscarSecoes("acompanhamento de egressos", { cnct: "tecnico-em-informatica" });
        expect(secoes.length).toBe(10);
        for (const s of secoes) {
          const linhas = yield* linhasDe(s.path);
          expect(s.trecho.length).toBeGreaterThan(0);
          for (const t of s.trecho) expect(linhas[t.linha - 1]).toBe(t.texto);
        }
        const [artigo] = (yield* normas.buscar("Resolução CNE/CP nº 2/2026, art. 28")).resultados;
        expect(artigo!.origem).toBe("citacao-resolvida");
        expect(artigo!.dispositivo!.id).toBe("br/cne-cp/res/2026/2#art28");
        expect(artigo!.dispositivo!.subordinados.length).toBeGreaterThan(10);
        const linhasNorma = yield* linhasDe(artigo!.dispositivo!.path);
        expect(linhasNorma[artigo!.dispositivo!.linha_inicio - 1]).toContain("Art. 28");
        const [inciso] = (yield* normas.buscar("Res. CNE/CP 2/2026, art. 28, inciso VII")).resultados;
        expect(inciso!.dispositivo!.id).toBe("br/cne-cp/res/2026/2#art28-vii");
        expect(inciso!.dispositivo!.caput.length).toBe(1);
        const textuais = (yield* normas.buscar("estágio supervisionado carga horária")).resultados;
        expect(textuais.length).toBe(10);
        for (const r of textuais.filter((x) => x.dispositivo)) {
          const d = r.dispositivo!;
          expect(d.id).toMatch(/^[a-z-]+(\/[\w-]+)+#[\w-]+$/);
          const linhasD = yield* linhasDe(d.path);
          const trecho = linhasD.slice(d.linha_inicio - 1, d.linha_fim).join("\n");
          expect(trecho).toContain(d.rotulo);
        }
        const divergencias = yield* ppcs.divergencias({ nivel: "médio" });
        for (const p of divergencias.ppcs) {
          for (const f of p.fatos.filter((x) => x.status_curadoria === "extraido")) {
            const linha = (yield* linhasDe(f.path))[f.linha - 1]!;
            expect(linha).toContain(f.trecho_fonte);
          }
        }
      }),
    );

    it.effect("pacote-revisao-ppc de uma ficha é menor que o PPC inteiro e traz o artigo citado", () =>
      Effect.gen(function* () {
        const { pacote: servico } = yield* servicos;
        const pacote = yield* servico.montar("progressao-formativa", PPC);
        expect(pacote.fichas_ids).toEqual(["progressao-formativa"]);
        expect(pacote.tamanho.caracteres).toBeLessThan(pacote.tamanho.caracteres_ppc_inteiro);
        const dcn = pacote.normas.find((n) => n.ref === "br/cne-cp/res/2026/2");
        // a ficha cita o art. 9º e o inciso VII do art. 28: o inciso vem com o caput do artigo, não o artigo inteiro
        expect(dcn?.dispositivos.map((d) => d.id)).toEqual([
          "br/cne-cp/res/2026/2#art9",
          "br/cne-cp/res/2026/2#art28-vii",
        ]);
        expect(dcn?.dispositivos[1]!.caput?.[0]).toContain("Art. 28");
        expect(pacote.marcos.map((m) => m.marco)).toContain("dcn_ept");
        expect(pacote.transicoes.map((t) => t.id)).toContain("dcnept-2026-art71");
        for (const t of pacote.transicoes) expect(t.texto).not.toBeNull();
        expect(pacote.secoes.some((s) => s.tipo === "matriz_curricular")).toBe(true);
      }),
    );

    it.effect(
      "pacote-revisao-ppc isola concepção de metodologias, inclui seção mista e usa fallback quando falta o tipo",
      () =>
        Effect.gen(function* () {
          const { pacote: servico } = yield* servicos;
          const fichas = yield* servico.fichas(["concepcao-ept", "metodologias-integracao"]);
          const ident05 = fichas.filter((f) => f.id === "concepcao-ept");
          const curr08 = fichas.filter((f) => f.id === "metodologias-integracao");

          // 1. PPC com seções distintas: concepcao-ept recebe só concepção, sem vazar metodologias
          const mdSeparado = [
            "## 3 CONCEPÇÃO DO CURSO",
            "A concepção do curso articula trabalho como princípio educativo e formação integral na EPT.",
            "## 5.2 METODOLOGIAS E ESTRATÉGIAS PEDAGÓGICAS",
            "As metodologias adotam projetos integradores e mencionam a Resolução CNE/CEB nº 06/2012.",
          ].join("\n");
          const separado = yield* servico.abrirAvulso(mdSeparado);
          const pIdent = yield* separado.pacote(ident05);
          const pCurr = yield* separado.pacote(curr08);
          expect(pIdent.secoes.map((s) => s.tipo)).toEqual(["concepcao_pedagogica"]);
          expect(pCurr.secoes.map((s) => s.tipo)).toEqual(["metodologias"]);

          // 2. PPC com título misto: ambos os critérios recebem a seção mista
          const mdMisto = [
            "## 5.1 PRESSUPOSTOS PEDAGÓGICOS E ORIENTAÇÕES METODOLÓGICAS",
            "O curso articula formação integral, trabalho como princípio educativo e metodologias ativas.",
          ].join("\n");
          const misto = yield* servico.abrirAvulso(mdMisto);
          expect((yield* misto.pacote(ident05)).secoes.map((s) => s.titulo)).toEqual([
            "5.1 PRESSUPOSTOS PEDAGÓGICOS E ORIENTAÇÕES METODOLÓGICAS",
          ]);
          expect((yield* misto.pacote(curr08)).secoes.map((s) => s.titulo)).toEqual([
            "5.1 PRESSUPOSTOS PEDAGÓGICOS E ORIENTAÇÕES METODOLÓGICAS",
          ]);

          // 3. PPC sem seção classificada como metodologias: fallback pelas consultas encontra o texto
          const mdSemTipo = [
            "## 4 ORGANIZAÇÃO CURRICULAR",
            "A proposta curricular desenvolve projetos integradores e metodologias ativas ao longo do curso.",
          ].join("\n");
          const semTipo = yield* servico.abrirAvulso(mdSemTipo);
          const pFallback = yield* semTipo.pacote(curr08);
          expect(pFallback.secoes.length).toBeGreaterThan(0);
          expect(pFallback.secoes[0]!.motivo.some((m) => m.startsWith("busca:metodologias-integracao:"))).toBe(true);
        }),
    );
  });

  describe("PPC fora da base (abrirPpcAvulso)", () => {
    const AMOSTRA = [
      "curitiba/tecnico-em-enfermagem/2023",
      "jacarezinho/tecnico-em-eletromecanica/2017",
      "campo-largo/administracao-proeja/2018",
      "paranagua/tecnico-em-informatica/2024",
      "arapongas/tecnico-em-melhoria-de-processos/2021",
      "ivaipora/tecnico-em-agropecuaria-integrado-ao-ensino-medio/2024",
    ];

    it.effect("o Markdown segmentado em memória dá as mesmas seções e citações do kb.sqlite", () =>
      Effect.gen(function* () {
        const { pacote } = yield* servicos;
        const palavras = palavrasDeCampi(yield* pacote.nomesDeCampi);
        for (const chave of AMOSTRA) {
          const md = yield* lerTexto(`base-conhecimento/institucional/ifpr/ppcs/${chave}.md`);
          yield* Effect.scoped(
            Effect.gen(function* () {
              const avulso = yield* PpcAvulso.abrirPpcAvulso(md, {
                ppcId: "ppc:avulso",
                palavrasCampi: palavras,
                ...doCheckout(),
              });
              const noAvulso = Effect.provide(avulso);
              expect(yield* noAvulso(secoesDe("ppc:avulso"))).toEqual(yield* secoesDe(`ppc:${chave}`));
              expect(yield* noAvulso(citacoesDe("ppc:avulso"))).toEqual(yield* citacoesDe(`ppc:${chave}`));
            }),
          );
        }
      }),
    );

    it.effect(
      "o pacote avulso de um tópico tem as normas, marcos, transições e seções do tópico do pacote da base",
      () =>
        Effect.gen(function* () {
          const { pacote: servico } = yield* servicos;
          const md = yield* lerTexto(
            "base-conhecimento/institucional/ifpr/ppcs/curitiba/tecnico-em-enfermagem/2023.md",
          );
          const avulso = yield* servico.abrirAvulso(md);
          const base = yield* servico.montar("estagio_tfc", PPC);
          const fichas = yield* servico.fichas(base.fichas_ids);
          const pacote = yield* avulso.pacote(fichas);
          expect(pacote.fichas_ids).toEqual(base.fichas_ids);
          expect(pacote.normas).toEqual(base.normas);
          expect(pacote.marcos).toEqual(base.marcos);
          expect(pacote.transicoes).toEqual(base.transicoes);
          const doEscopo = (secoes: readonly { id: string; motivo: string[] }[]) =>
            secoes
              .filter((s) => s.motivo.some((m) => m.startsWith("escopo:")))
              .map((s) => s.id.slice(s.id.indexOf("#")));
          expect(doEscopo(pacote.secoes)).toEqual(doEscopo(base.secoes));
          expect(pacote.secoes.every((s) => s.texto.length > 0)).toBe(true);
        }),
    );

    it.effect("o banco em memória do PPC avulso fecha com o escopo de quem o abriu, não com a layer", () =>
      Effect.gen(function* () {
        const { pacote: servico } = yield* servicos;
        const md = yield* lerTexto("base-conhecimento/institucional/ifpr/ppcs/curitiba/tecnico-em-enfermagem/2023.md");
        const fichas = yield* servico.fichas(["progressao-formativa"]);
        const avulso = yield* Effect.scoped(servico.abrirAvulso(md));
        const erro = yield* Effect.flip(avulso.pacote(fichas));
        expect(Sql.ehFalhaNaConsulta(erro)).toBe(true);
      }),
    );

    it.effect("a estrutura segmenta o texto que o banco recebeu: com `titulosNivel1` e CRLF, as seções do pacote", () =>
      Effect.gen(function* () {
        const { pacote: servico } = yield* servicos;
        const original = yield* lerTexto(
          "base-conhecimento/institucional/ifpr/ppcs/curitiba/tecnico-em-enfermagem/2023.md",
        );
        // o primeiro nível em `#`, como o normalizador do `packages/ppc` o põe, e as quebras de linha do Word
        const md = original.replace(/^## /gm, "# ").replace(/\n/g, "\r\n");
        const base = yield* servico.montar("estagio_tfc", PPC);
        const fichas = yield* servico.fichas(base.fichas_ids);
        const avulso = yield* servico.abrirAvulso(md, { titulosNivel1: true, todasAsSecoes: true });
        const pacote = yield* avulso.pacote(fichas);
        const { secoes } = avulso.estrutura();
        const chave = (s: { tipo: string; titulo: string; inicio: number; fim: number }) =>
          `${s.tipo}|${s.titulo}|${s.inicio}|${s.fim}`;
        const daEstrutura = new Set(
          secoes.map((s) => chave({ tipo: s.tipo, titulo: s.titulo, inicio: s.linhaInicio, fim: s.linhaFim })),
        );
        expect(pacote.secoes.length).toBeGreaterThan(0);
        for (const s of pacote.secoes)
          expect(daEstrutura, s.id).toContain(
            chave({ tipo: s.tipo, titulo: s.titulo, inicio: s.linha_inicio, fim: s.linha_fim }),
          );
        // e são as seções do Markdown como na base, com `##`
        const comoNaBase = yield* servico.abrirAvulso(original);
        expect(secoes.map((s) => [s.tipo, s.linhaInicio, s.linhaFim])).toEqual(
          comoNaBase.estrutura().secoes.map((s) => [s.tipo, s.linhaInicio, s.linhaFim]),
        );
      }),
    );
  });

  describe("tabelas normativas: o banco dá o mesmo resultado que a API de arquivos", () => {
    it.effect("todos os dispositivos (pelo ID do ato e pelo ID do arquivo) e os descendentes", () =>
      Effect.gen(function* () {
        const { normas } = yield* servicos;
        const indice = indiceDispositivos(raiz);
        expect(indice.size).toBeGreaterThan(4000);
        for (const [id, disp] of indice) {
          expect((yield* normas.dispositivo(id))?.disp).toEqual(disp);
        }
        for (const id of ["br/cne-cp/res/2026/2#art28", "br/lei/1996/9394#art36", "br/cne-cp/res/2021/1#art20"]) {
          expect((yield* normas.dispositivo(id))?.disp).toEqual(obterDispositivoArquivos(id, raiz)!);
          expect((yield* normas.descendentes(id)).map((d) => d.disp)).toEqual(descendentes(id, raiz));
        }
        expect(yield* normas.dispositivo("br/cne-cp/res/2026/2#art999")).toBeUndefined();
      }),
    );

    it.effect("correspondência 1/2021 → 2/2026: artigos cobertos, Q07 e Q23 da avaliação", () =>
      Effect.gen(function* () {
        const { normas } = yield* servicos;
        const dcn2021 = "br/cne-cp/res/2021/1";
        expect((yield* normas.correspondencia(dcn2021)).length).toBe(65);
        const [art20] = yield* normas.correspondencia(`${dcn2021}#art20`);
        expect(art20!.item).toMatchObject({ tipo: "parcial", destino: ["#art22"] });
        const [art26par1] = yield* normas.correspondencia(`${dcn2021}#art26-par1`);
        expect(art26par1!.item.destino).toEqual(["#art29-par2", "#art29-par3"]);
        const [herdado] = yield* normas.correspondencia(`${dcn2021}#art5-par1`);
        expect(herdado!.herdado_de).toBe("#art5");
        const tabelas = carregarCorrespondencias(raiz);
        // herança: todo dispositivo sem item próprio, com um ancestral na tabela, herda o item do ancestral
        // mais próximo
        const origens = new Set(
          tabelas.filter((t) => t.origem === dcn2021).flatMap((t) => t.itens.map((i) => i.origem)),
        );
        const indice = indiceDispositivos(raiz);
        let herdados = 0;
        for (const [id, disp] of indice) {
          if (!id.startsWith(`${dcn2021}#`)) continue;
          const sufixo = id.slice(dcn2021.length);
          if (origens.has(sufixo)) continue;
          let ancestral: string | null = null;
          for (
            let pai = disp.pai;
            pai !== null;
            pai = indice.get(`${dcn2021}${pai.slice(pai.indexOf("#"))}`)?.pai ?? null
          ) {
            const sufixoPai = pai.slice(pai.indexOf("#"));
            if (origens.has(sufixoPai)) {
              ancestral = sufixoPai;
              break;
            }
          }
          if (ancestral === null) continue;
          const resultado = yield* normas.correspondencia(id);
          expect(resultado.length, id).toBeGreaterThan(0);
          for (const r of resultado) expect([r.herdado_de, r.item.origem], id).toEqual([ancestral, ancestral]);
          herdados++;
        }
        expect(herdados).toBeGreaterThan(50);
        // o alinhamento do modo Comparar sobre o banco, pedido num sentido ou no outro
        const alinhamento = (yield* normas.alinhamento("br/cne-cp/res/2026/2", dcn2021))!;
        expect(yield* normas.alinhamento(dcn2021, "br/cne-cp/res/2026/2")).toEqual(alinhamento);
        expect(alinhamento.origem).toBe(dcn2021);
        expect(alinhamento.linhas.find((l) => l.origem.id === `${dcn2021}#art10`)?.destinos[0]?.tambem).toEqual([
          { id: `${dcn2021}#art11`, rotulo: "Art. 11" },
        ]);
        expect(alinhamento.novos.length).toBeGreaterThan(0);
        expect(yield* normas.alinhamento(dcn2021, "br/lei/1996/9394")).toBeNull();
        expect(yield* tabelasCorrespondencia()).toEqual(tabelas);
        for (const origem of new Set(tabelas.map((t) => t.origem))) {
          expect(yield* normas.tabelasDeCorrespondencia(origem)).toEqual(tabelas.filter((t) => t.origem === origem));
        }
      }),
    );

    it.effect("relações e marcos derivados", () =>
      Effect.gen(function* () {
        const fontes = yield* FontesNormativas.FontesNormativas;
        expect(fontes.relacoes).toEqual(carregarRelacoes(raiz));
        const { marcos } = (yield* lerJson("base-conhecimento/revisao-ppc/marcos-normativos.json")) as {
          marcos: { id: string; linha: string[] }[];
        };
        for (const m of marcos) {
          const linha = (yield* primeiroMarco("SELECT vigente, normas_json FROM revisao_ppc_marcos WHERE id = ?", [
            m.id,
          ]))!;
          const derivado = derivarLinha(m.linha, dataReferencia(raiz), vigenciaArquivos);
          expect(linha.vigente).toBe(derivado.vigente);
          expect(JSON.parse(linha.normas_json)).toMatchObject(derivado);
        }
      }),
    );

    it.effect("vigência de cada ato em cada data em que o status pode mudar (e na véspera)", () =>
      Effect.gen(function* () {
        const atos = atosComVigencia(raiz);
        expect(atos.length).toBeGreaterThan(60);
        const relacoes = carregarRelacoes(raiz);
        for (const ato of atos) {
          const datas = new Set(["1990-01-01", "2026-11-01", "2026-11-12", dataReferencia(raiz), "2030-01-01"]);
          // as datas dos intervalos gravados e, independentemente deles, as que statusEm compara
          const intervalos = yield* linhasVigencias("SELECT de FROM vigencias WHERE alvo = ?", [ato]);
          const inicio = inicioVigencia(ato, vigenciaArquivos);
          const efeitos = relacoes.filter((r) => r.alvo === ato).map((r) => efeitoDaRelacao(r, vigenciaArquivos));
          const comparadas = [inicio, ...efeitos].map((e) => e.data);
          for (const de of [...intervalos.map((i) => i.de), ...comparadas]) {
            if (!de) continue;
            datas.add(de).add(vesperaDe(de));
          }
          for (const data of datas) {
            const arquivo = statusEm(ato, data, vigenciaArquivos);
            const banco = yield* vigenciaNaData(ato, data);
            expect({ ato, data, status: banco?.status }).toEqual({ ato, data, status: arquivo.status });
          }
        }
      }),
    );

    it.effect("regras de transição (datas e situação) em várias datas", () =>
      Effect.gen(function* () {
        const atos = [...new Set(carregarTransicoes(raiz).flatMap((t) => [t.norma, t.norma_anterior ?? t.norma]))];
        for (const ato of atos) {
          for (const data of ["2021-01-01", "2026-11-01", dataReferencia(raiz), "2028-11-14", "2035-01-01"]) {
            const banco = (yield* transicoesDosAtos([ato], data)).map((t) => [t.id, t.inicio_em, t.fim_em, t.situacao]);
            const arquivo = transicoesAplicaveis(ato, data, vigenciaArquivos).map((t) => [
              t.id,
              t.inicio_em,
              t.fim_em,
              t.situacao,
            ]);
            expect(banco).toEqual(arquivo);
          }
        }
      }),
    );

    it.effect("vigência no dia (VigenciaNoDia hoje): a consulta sem data usa o relógio, não a data_referencia", () =>
      Effect.gen(function* () {
        const { a } = yield* Compilados;
        const status = Effect.gen(function* () {
          const normas = yield* Normas.Normas;
          return (yield* normas.vigencia("ifpr/proens/in/2021/1")).status;
        });
        const naReferencia = Layers.layerSomenteLeitura({ caminho: a });
        const noDia = naReferencia.pipe(Layer.provide(FontesNormativas.layerVigenciaHoje));
        // antes da revogação pela IN PROENS/IFPR nº 2/2025 (efeito em 01/06/2025). `local`: sem ele, as
        // layers já construídas pelo teste (na data_referencia) seriam reaproveitadas.
        yield* TestClock.setTime(Date.parse("2025-05-01T12:00:00"));
        expect(yield* Effect.provide(status, noDia, { local: true })).not.toMatch(/revogada/);
        expect(yield* Effect.provide(status, naReferencia, { local: true })).toMatch(/revogada/);
      }),
    );

    it.effect("listar: o status é o calculado na data, não o registrado no stub", () =>
      Effect.gen(function* () {
        const { normas } = yield* servicos;
        const stub = (yield* normas.listar).find((n) => n.id === "br/cne-cp/res/2022/1");
        // stubs.yaml a registra revogada pelo art. 74 da Res. CNE/CP nº 2/2026, que aguarda publicação
        expect(stub?.status_vigencia).toBe("vigente");
      }),
    );

    it.effect("citação resolvida respeita --vigentes e --situacao, com aviso", () =>
      Effect.gen(function* () {
        const { normas } = yield* servicos;
        const citacao = "Resolução CNE/CP nº 1/2021, art. 20";
        expect((yield* normas.buscar(citacao)).resultados[0]!.dispositivo!.id).toBe("br/cne-cp/res/2021/1#art20");
        // a Res. CNE/CP nº 2/2026, que a revogará, aguarda publicação: a 1/2021 segue vigente
        expect((yield* normas.buscar(citacao, { vigentes: true })).resultados[0]!.dispositivo!.id).toBe(
          "br/cne-cp/res/2021/1#art20",
        );
        // revogada em 01/06/2025 pela IN PROENS/IFPR nº 2/2025
        const revogada = "ifpr/proens/in/2021/1#art1";
        const vigentes = yield* normas.buscar(revogada, { vigentes: true });
        expect(vigentes.resultados).toEqual([]);
        expect(vigentes.avisos.join("\n")).toMatch(/ifpr\/proens\/in\/2021\/1.*vigente/);
        // antes da revogação, passa
        const antes = yield* normas.buscar(revogada, { vigentes: true, em: "2025-01-01" });
        expect(antes.resultados[0]!.dispositivo!.id).toBe(revogada);
        const situacao = yield* normas.buscar(citacao, { situacao: "stub" });
        expect(situacao.resultados).toEqual([]);
        expect(situacao.avisos.join("\n")).toContain("situação base");
        // dispositivo revogado de norma em vigor
        const revogado = yield* normas.buscar("br/lei/1996/9394#art20", { vigentes: true });
        expect(revogado.resultados).toEqual([]);
        expect(revogado.avisos.join("\n")).toContain("revogado");
        const ldb = yield* normas.buscar("Lei 9.394/1996, art. 3º", { vigentes: true });
        expect(ldb.resultados[0]!.dispositivo!.id).toBe("br/lei/1996/9394#art3");
      }),
    );

    it.effect("ID de norma desconhecido devolve aviso, não busca textual", () =>
      Effect.gen(function* () {
        const { normas } = yield* servicos;
        const r = yield* normas.buscar("br/naoexiste/x");
        expect(r.resultados).toEqual([]);
        expect(r.avisos).toEqual(["ID desconhecido: br/naoexiste/x não está entre as normas da base"]);
        expect((yield* normas.buscar("ifpr/consup/res/1900/1#art1")).avisos[0]).toContain("ID desconhecido");
      }),
    );

    it.effect("FTS dos dispositivos acha o texto com o caput herdado", () =>
      Effect.gen(function* () {
        const { normas } = yield* servicos;
        const { resultados } = yield* normas.buscar("carga horária do estágio profissional supervisionado", {
          limite: 5,
        });
        expect(resultados.some((r) => r.dispositivo?.id.startsWith("br/cne-cp/res/2026/2#art37"))).toBe(true);
      }),
    );
  });

  describe("o banco reproduz os arquivos: fontes remontadas das tabelas contra os carregadores síncronos", () => {
    it.effect("léxico, tópicos, registro, datas, relações, transições, consolidado e meta", () =>
      Effect.gen(function* () {
        const banco = yield* FontesNormativas.FontesNormativas;
        // o Map é consultado por chave: a ordem de inserção (ID no banco, arquivo no checkout) não conta
        const ordenado = <V>(mapa: ReadonlyMap<string, V>) =>
          [...mapa].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
        mesmoJson(banco.sinonimos, lerSinonimos(raiz));
        mesmoJson(banco.topicosSecoes, lerTopicosSecoes(raiz));
        mesmoJson(
          banco.topicosFichas.map(({ fichas: _, ...t }) => t),
          lerTopicosFichas(raiz),
        );
        mesmoJson(banco.registro.entradas, carregarRegistro(raiz).entradas);
        mesmoJson(ordenado(banco.datas), ordenado(vigenciaArquivos.datas));
        mesmoJson(banco.relacoes, vigenciaArquivos.relacoes);
        mesmoJson(banco.transicoes, vigenciaArquivos.transicoes);
        expect(banco.regencia).toEqual(regenciaConfirmada(carregarRegencia(raiz)));
        mesmoJson(banco.consolidado, vigenciaArquivos.consolidado);
        expect(banco.dataReferencia).toBe(dataReferencia(raiz));
        const { meta } = yield* BaseKb.BaseKb;
        expect(meta.versao_esquema).toBe(VERSAO_ESQUEMA);
        expect(meta.linhas["versao_esquema"]).toBe(String(VERSAO_ESQUEMA));
        expect(meta.data_referencia).toBe(dataReferencia(raiz));
        expect([meta.versao, meta.commit, meta.canal]).toEqual([null, null, null]);
        expect(["versao", "commit", "canal"].filter((c) => c in meta.linhas)).toEqual([]);
      }),
    );

    it.effect("citacoes: as gravadas no banco são as que o resolvedor acha nos Markdown dos PPCs", () =>
      Effect.gen(function* () {
        const registro = carregarRegistro(raiz);
        const { ppcs } = yield* servicos;
        // uma única passada pelo resolvedor nos PPCs vigentes (em vez de 8×)
        const porPpc = carregarIndicePpcs(raiz)
          .filter((ppc) => ppc.vigente)
          .map((ppc) => ({ ppc, citacoes: citacoesDoArquivo(ppc.path, registro, raiz) }));
        for (const id of NORMAS) {
          const [ato, dispositivo] = id.split("#") as [string, string | undefined];
          for (const confianca of [undefined, 0.9]) {
            const minimo = confianca ?? 0;
            const esperado = porPpc.flatMap(({ ppc, citacoes }) => {
              const ocorrencias = citacoes
                .filter((c) => c.id === ato && c.confianca >= minimo)
                .filter((c) => {
                  if (!dispositivo) return true;
                  return cobreDispositivo(c.dispositivos ?? (c.dispositivoId ? [c.dispositivoId] : []), dispositivo);
                })
                .map((c) =>
                  ocorrenciaGravada({
                    linha: c.linha,
                    trecho: c.trecho,
                    regra: c.regra,
                    confianca: c.confianca,
                    dispositivos: c.dispositivos ?? (c.dispositivoId ? [c.dispositivoId] : []),
                  }),
                );
              if (ocorrencias.length === 0) return [];
              return [
                {
                  ppc: ppc.id,
                  campus: ppc.campus_nome,
                  curso: ppc.curso_nome,
                  nivel: ppc.nivel,
                  tipo_oferta: ppc.tipo_oferta,
                  path: ppc.path,
                  ocorrencias,
                },
              ];
            });
            const opcoes = confianca === undefined ? {} : { confiancaMinima: confianca };
            mesmoJson(yield* ppcs.relatorioCitacoes(id, opcoes), relatorioCitacoes(id, esperado, registro));
          }
        }
      }),
    );

    it.effect("norma: metadados iguais aos do front matter e do stubs.yaml", () =>
      Effect.gen(function* () {
        const { normas } = yield* servicos;
        const nulo = (valor: unknown) => (valor === undefined ? null : valor);
        for (const norma of listarNormas(raiz)) {
          const caminho = `base-conhecimento/${norma.path}`;
          const { meta: item } = analisarFrontMatter(yield* lerTexto(caminho), caminho);
          mesmoJson(yield* normas.ficha(String(item["id"])), {
            id: item["id"],
            situacao: "base",
            titulo: item["title"],
            tipo_documento: nulo(item["tipo_documento"]),
            numero: item["numero"] === undefined ? null : String(item["numero"]),
            ano: nulo(item["ano"]),
            orgao: nulo(item["orgao"]),
            jurisdicao: nulo(item["jurisdicao"]),
            assinada_em: nulo(item["assinada_em"]),
            publicada_em: nulo(item["publicada_em"]),
            status_vigencia: nulo(item["status_vigencia"]),
            ementa: nulo(item["ementa"]),
            fonte_url: nulo(item["fonte_url"]),
            fonte_referencia: nulo(item["fonte_referencia"]),
            path: caminho,
            pontos_chave: item["pontos_chave"] ?? [],
            notas_da_fonte: item["notas_da_fonte"] ?? [],
          });
        }
        const stubs = lerRegistroStubs(caminhoStubs(raiz));
        const vazio = { tipo_documento: null, numero: null, ano: null, orgao: null, jurisdicao: null };
        const semEditoriais = { pontos_chave: [], notas_da_fonte: [] };
        for (const s of stubs.normas) {
          // o stub não registra tipo, número, ano nem órgão: saem do ID
          const doId = metadadosDoIdNorma(s.id)!;
          mesmoJson(yield* normas.ficha(s.id), {
            id: s.id,
            situacao: "stub",
            titulo: s.title,
            tipo_documento: doId.tipo_documento,
            numero: doId.numero,
            ano: doId.ano,
            orgao: doId.orgao,
            jurisdicao: doId.jurisdicao,
            assinada_em: s.assinada_em ?? null,
            publicada_em: s.publicada_em ?? null,
            status_vigencia: s.status_vigencia,
            ementa: s.ementa,
            fonte_url: s.fonte_url ?? null,
            fonte_referencia: s.fonte_referencia ?? null,
            path: null,
            ...semEditoriais,
          });
        }
        for (const s of stubs.externos) {
          mesmoJson(yield* normas.ficha(s.id), {
            id: s.id,
            situacao: "externo",
            titulo: s.title,
            ...vazio,
            assinada_em: null,
            publicada_em: null,
            status_vigencia: null,
            ementa: s.descricao,
            fonte_url: s.fonte_url ?? null,
            fonte_referencia: s.fonte_referencia ?? null,
            path: null,
            ...semEditoriais,
          });
        }
        expect((yield* normas.ficha("br/cne-cp/res/2021/1#art20"))?.id).toBe("br/cne-cp/res/2021/1");
        expect(yield* normas.ficha("br/lei/1900/1")).toBeNull();
      }),
    );

    it.effect("sucessoras de cada ato: a regra de sucessorasDe sobre relacoes.yaml", () =>
      Effect.gen(function* () {
        const relacoes = carregarRelacoes(raiz);
        const { normas } = yield* servicos;
        for (const ato of atosComVigencia(raiz)) {
          mesmoJson(yield* normas.sucessoras(ato), sucessorasDe(ato, relacoes));
        }
        expect(yield* normas.sucessoras("br/cne-cp/res/2021/1#art20")).toEqual(["br/cne-cp/res/2026/2"]);
      }),
    );

    it.effect(
      "conteúdo da revisão de PPC: os arquivos de base-conhecimento/revisao-ppc; os critérios por norma saem deles, e o impacto não os traz",
      () =>
        Effect.gen(function* () {
          const fs = yield* FileSystem.FileSystem;
          const fontes = yield* FontesNormativas.FontesNormativas;
          const { arquivos } = yield* fontes.conteudoRevisaoPpc();
          // referência independente: as fichas, os marcos e a taxonomia lidos da pasta, em ordem de caminho
          const fichas = (yield* fs.readDirectory(NodePath.join(raiz, FICHAS_DA_ANALISE)))
            .filter((nome) => nome.endsWith(".json"))
            .map((nome) => `${FICHAS_DA_ANALISE}${nome}`);
          const esperados = [
            ...fichas,
            "base-conhecimento/revisao-ppc/marcos-normativos.json",
            "base-conhecimento/revisao-ppc/topicos.json",
          ].sort();
          expect(arquivos.map((a) => a.arquivo)).toEqual(esperados);
          for (const { arquivo, texto } of arquivos) mesmoJson(JSON.parse(texto), yield* lerJson(arquivo));

          const { impacto, normas, pacote } = yield* servicos;
          let atingidos = 0;
          for (const id of NORMAS) {
            const r = yield* impacto.daNorma(id);
            expect(yield* normas.sucessoras(id)).toEqual(r.sucessoras);
            // os critérios da revisão de PPC não são base: o impacto não os traz
            expect(Object.keys(r)).not.toContain("arquivos");
            const { criterios } = yield* pacote.criterios({ norma: id });
            expect(criterios.every((c) => c.path.startsWith(FICHAS_DA_ANALISE))).toBe(true);
            atingidos += criterios.length;
          }
          expect(atingidos).toBeGreaterThan(0);
        }),
    );

    it.effect("adequacao-art71: todo curso alcançado tem um indicador, e as citações chegam aos PPCs", () =>
      Effect.gen(function* () {
        const relatorio = yield* Effect.flatMap(servicos, (s) => s.cursos.adequacaoArt71);
        const soma = INDICADORES.reduce((total, indicador) => total + relatorio.totais[indicador], 0);
        expect(soma).toBe(relatorio.total);
        expect(relatorio.cursos.every((c) => c.situacao === "ativo" || c.situacao === "em_oferta")).toBe(true);
        // se as citações não casassem com o `markdown_path` dos cursos, todo curso ficaria sem PPC
        expect(relatorio.totais["sem-ppc-convertido"]).toBeLessThan(relatorio.total);
        const enfermagem = relatorio.cursos.find((c) => c.curso === "curso:curitiba/tecnico-em-enfermagem");
        expect(enfermagem).toMatchObject({
          ppc: "institucional/ifpr/ppcs/curitiba/tecnico-em-enfermagem/2023.md",
          indicador: "cita-so-antecessora",
          dcn_mais_recente: "br/cne-cp/res/2021/1",
          alcance: { tipo: "rege" },
        });
        expect(enfermagem!.dcn_citadas.map((d) => d.id)).toContain("br/cne-cp/res/2021/1");
        // a cadeia vem da regência: a do técnico passa pela 6/2012, a da tecnologia pela 3/2002
        const cadeias = new Set(relatorio.cursos.map((c) => `${c.nivel}: ${c.cadeia.join(" > ")}`));
        expect([...cadeias].sort()).toEqual([
          "médio: br/cne-cp/res/2026/2 > br/cne-cp/res/2021/1 > br/cne-ceb/res/2012/6 > br/cne-ceb/res/1999/4",
          "superior: br/cne-cp/res/2026/2 > br/cne-cp/res/2021/1 > br/cne-cp/res/2002/3",
        ]);
        expect(relatorio.por_dcn.reduce((total, d) => total + d.cursos, 0)).toBe(
          relatorio.totais["cita-cne-cp-2-2026"] + relatorio.totais["cita-so-antecessora"],
        );
      }),
    );

    it.effect("regência de cada curso: o banco (Cursos.regencia) dá o mesmo que o regencia.yaml sem o rascunho", () =>
      Effect.gen(function* () {
        const { cursos } = yield* servicos;
        // sem rascunho no arquivo, os dois caminhos leem as mesmas regras; com ele, o banco não o tem
        const regencia = regenciaConfirmada(carregarRegencia(raiz));
        const fonte = { ...vigenciaArquivos, regencia };
        const cadastro = yield* cursos.cadastroParaRegencia(regencia.map((n) => n.norma));
        expect(cadastro.length).toBeGreaterThan(0);
        for (const em of [dataReferencia(raiz), "2029-01-01"]) {
          for (const { curso, citacoes } of cadastro) {
            mesmoJson(yield* cursos.regencia(curso.id, { em }), normasQueRegemEm(curso, citacoes, em, fonte));
          }
        }
        expect(yield* cursos.regencia("curso:nao/existe")).toBeNull();
      }),
    );

    it.effect("normas citadas por um PPC (ficha_curso): iguais às dos arquivos e às contagens de citacoes", () =>
      Effect.gen(function* () {
        const { ppcs } = yield* servicos;
        const indice = (yield* lerJson("base-conhecimento/institucional/ifpr/ppcs/index.json")) as {
          items: { id: string; path: string }[];
        };
        const registro = carregarRegistro(raiz);
        const amostra = [PPC, ...indice.items.filter((_, i) => i % 25 === 0).map((item) => item.id)];
        for (const ppc of amostra) {
          const item = indice.items.find((i) => i.id === ppc)!;
          const banco = yield* ppcs.normasCitadas(ppc);
          mesmoJson(banco, normasCitadasDoArquivo(item.path, registro, raiz));
          expect(yield* ppcs.normasCitadas(`ppc:${ppc}`)).toEqual(banco);
        }
        for (const norma of (yield* ppcs.normasCitadas(PPC))!) {
          const citante = (yield* ppcs.citacoesDaNorma(norma.id)).find((p) => p.ppc === PPC);
          expect(citante?.ocorrencias.length).toBe(norma.ocorrencias);
        }
        expect(yield* ppcs.normasCitadas("curitiba/nao-existe")).toBeNull();
      }),
    );

    it.effect("seção por ID (ler_secao): a do índice de seções, com o texto lido do Markdown", () =>
      Effect.gen(function* () {
        const { ppcs } = yield* servicos;
        const md = `institucional/ifpr/ppcs/${PPC}.md`;
        const indice = (yield* lerJson("base-conhecimento/institucional/ifpr/ppcs/index.json")) as {
          secoes: { paths: Record<string, string> };
        };
        const doIndice: {
          id: string;
          section_kind: string;
          heading: string;
          linha_inicio: number;
          linha_fim: number;
        }[] = [];
        for (const arquivo of Object.values(indice.secoes.paths)) {
          for (const linha of yield* linhasDe(`base-conhecimento/${arquivo}`)) {
            if (!linha.trim()) continue;
            const secao = JSON.parse(linha) as (typeof doIndice)[number] & { path: string };
            if (secao.path === md) doIndice.push(secao);
          }
        }
        doIndice.sort((a, b) => a.linha_inicio - b.linha_inicio || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
        expect(doIndice.length).toBeGreaterThan(10);
        expect((yield* ppcs.indiceSecoesDoPpc(PPC)).map((s) => s.id)).toEqual(doIndice.map((s) => s.id));
        const cache = new Map<string, readonly string[]>();
        for (const [i, esperada] of doIndice.entries()) {
          const lida = (yield* ppcs.lerSecao(esperada.id))!;
          expect({
            tipo: lida.tipo,
            titulo: lida.titulo,
            path: lida.path,
            linha_inicio: lida.linha_inicio,
            linha_fim: lida.linha_fim,
            anterior: lida.anterior,
            proxima: lida.proxima,
          }).toEqual({
            tipo: esperada.section_kind,
            titulo: esperada.heading,
            path: `base-conhecimento/${md}`,
            linha_inicio: esperada.linha_inicio,
            linha_fim: esperada.linha_fim,
            anterior: doIndice[i - 1]?.id ?? null,
            proxima: doIndice[i + 1]?.id ?? null,
          });
          expect(lida.texto).toBe(lerTextoSecao({ path: md, ...esperada }, { raiz, cache }));
          // o texto vai de linha_texto a linha_fim, linha a linha
          if (lida.texto) expect(lida.texto.split("\n").length).toBe(lida.linha_fim - lida.linha_texto + 1);
        }
        expect(yield* ppcs.lerSecao(`${PPC}#nao-existe`)).toBeNull();
      }),
    );

    it.effect("fatos de PPC por campus: o mesmo recorte do filtro sobre todos", () =>
      Effect.gen(function* () {
        const { ppcs } = yield* servicos;
        const todos = yield* ppcs.fatos();
        mesmoJson(
          yield* ppcs.fatos({ campus: "curitiba" }),
          todos.filter((p) => p.ppc.startsWith("ppc:curitiba/")),
        );
        const divergencias = yield* ppcs.divergencias({ nivel: "médio", campus: "curitiba" });
        expect(divergencias.ppcs.every((p) => p.ppc.startsWith("ppc:curitiba/") && p.nivel === "médio")).toBe(true);
        // sem campus, igual ao comando da CLI
        mesmoJson(yield* ppcs.divergencias({}), yield* ppcs.divergencias());
      }),
    );

    it.effect("regência: só a regra conferida entra no banco, com a posição e a linha no arquivo", () =>
      Effect.gen(function* () {
        const { sa } = yield* Compilados;
        const linhas = yield* linhasRegenciaBanco(
          "SELECT norma_id, indice, ordem, alcance_json, transicoes_json, confirmado_em, linha FROM regencia ORDER BY ordem, indice",
        ).pipe(Effect.provide(Layer.fresh(BaseKb.layerSqlite({ caminho: sa }))));
        expect(linhas).toEqual([
          {
            norma_id: "br/lei/2020/1",
            indice: 0,
            ordem: 0,
            alcance_json: '{"nivel":["médio"]}',
            transicoes_json: '["teste-art1"]',
            confirmado_em: "2026-12-15",
            linha: 3,
          },
        ]);
      }),
    );

    it.effect("meta: versao, commit e canal só quando informados no build", () =>
      Effect.gen(function* () {
        const { sa, sc } = yield* Compilados;
        const semVersao = yield* Effect.provide(
          BaseKb.BaseKb,
          Layer.fresh(BaseKb.layer.pipe(Layer.provide(BaseKb.layerSqlite({ caminho: sa })))),
        );
        const comVersao = yield* Effect.provide(
          BaseKb.BaseKb,
          Layer.fresh(BaseKb.layer.pipe(Layer.provide(BaseKb.layerSqlite({ caminho: sc })))),
        );
        const { versao, commit, canal, linhas, ...resto } = comVersao.meta;
        expect([versao, commit, canal]).toEqual(["2026.11.13", "0123abcd", "beta"]);
        expect([linhas["versao"], linhas["commit"], linhas["canal"]]).toEqual(["2026.11.13", "0123abcd", "beta"]);
        const { versao: _v, commit: _c, canal: _k, linhas: linhasSem, ...restoSem } = semVersao.meta;
        expect(resto).toEqual(restoSem);
        const { versao: _lv, commit: _lc, canal: _lk, ...outrasLinhas } = linhas;
        expect(outrasLinhas).toEqual(linhasSem);
      }),
    );
  });

  describe("sem o repositório (layerSomenteLeitura)", () => {
    it("o tipo garante que a layer não exige FileSystem nem Path", () => {
      expectTypeOf<Layer.Services<ReturnType<typeof Layers.layerSomenteLeitura>>>().toEqualTypeOf<never>();
      expectTypeOf<Layer.Services<typeof FontesNormativas.layer>>().toEqualTypeOf<SqlClient.SqlClient>();
      // contraprova: a layer do checkout exige o sistema de arquivos, e o tipo mostra
      expectTypeOf<Layer.Services<ReturnType<typeof Layers.layerRepositorio>>>().toEqualTypeOf<
        FileSystem.FileSystem | Path.Path
      >();
      expectTypeOf<
        Layer.Success<ReturnType<typeof Layers.layerSomenteLeitura>>
      >().toEqualTypeOf<Layers.ServicosConsulta>();
    });

    it.effect("todas as consultas a partir de uma cópia do banco num diretório vazio", () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const { a } = yield* Compilados;
        const markdown = yield* lerTexto(`base-conhecimento/institucional/ifpr/ppcs/${PPC}.md`);
        const esperado = JSON.stringify(yield* todasAsConsultas(markdown));
        const vazio = yield* fs.makeTempDirectoryScoped({ prefix: "kb-sem-repo-" });
        const caminho = path.join(vazio, "kb.sqlite");
        yield* fs.copyFile(a, caminho);
        const obtido = yield* Effect.provide(todasAsConsultas(markdown), Layers.layerSomenteLeitura({ caminho }));
        expect(JSON.stringify(obtido)).toBe(esperado);
        expect(yield* fs.readDirectory(vazio)).toEqual(["kb.sqlite"]);
        const ausente = yield* Effect.flip(
          Effect.provide(BaseKb.BaseKb, Layers.layerSomenteLeitura({ caminho: path.join(vazio, "nao-existe.sqlite") })),
        );
        expect(ausente._tag).toBe("BaseAusente");
        expect(ausente.message).toContain("não encontrado");
      }),
    );
  });

  describe.skipIf(!process.env["SIMPLIFICA_SMOKE"])(
    "num executável (Node SEA, pelo vp pack), só com o kb.sqlite",
    () => {
      it.effect("o executável roda num diretório vazio e dá a mesma saída que o processo", () =>
        Effect.gen(function* () {
          const fs = yield* FileSystem.FileSystem;
          const path = yield* Path.Path;
          const { a } = yield* Compilados;
          // a entrada fica em `node_modules/.cache` do pacote, fora do código, para que `effect` se resolva
          // para o mesmo módulo que as layers importam; ela importa as layers e as consultas pelo caminho absoluto
          const cache = path.join(import.meta.dirname, "../../node_modules/.cache");
          yield* fs.makeDirectory(cache, { recursive: true });
          const trabalho = yield* fs.realPath(
            yield* fs.makeTempDirectoryScoped({ directory: cache, prefix: "kb-binario-" }),
          );
          const vazio = yield* fs.realPath(yield* fs.makeTempDirectoryScoped({ prefix: "kb-binario-vazio-" }));
          const entrada = path.join(trabalho, "entrada.ts");
          const modulo = (relativo: string) => JSON.stringify(path.join(import.meta.dirname, relativo));
          yield* fs.writeFileString(
            entrada,
            `import * as Effect from "effect/Effect";
import * as Layers from ${modulo("../layers.ts")};
import { consultasDoExecutavel } from ${modulo("../testes/consultas.ts")};
Effect.runPromise(Effect.provide(consultasDoExecutavel, Layers.layerSomenteLeitura({ caminho: process.argv[2] }))).then(
  (saida) => console.log(JSON.stringify(saida)),
  (erro) => {
    console.error(erro);
    process.exitCode = 1;
  },
);
`,
          );
          // um só chunk, com as dependências dentro: o SEA só resolve os módulos internos do Node
          yield* Effect.promise(() =>
            empacotar({
              entry: [entrada],
              cwd: path.join(import.meta.dirname, "../.."),
              config: false,
              outDir: path.join(trabalho, "dist"),
              platform: "node",
              logLevel: "error",
              report: false,
              deps: { alwaysBundle: () => true, onlyBundle: false },
              outputOptions: { codeSplitting: false },
              // num bundle, todo módulo é o principal: os `if (import.meta.main)` das CLIs (como o de
              // `compilar.ts`) não podem rodar; o Bun fazia essa troca sozinho no `--compile`
              define: { "import.meta.main": "false" },
              exe: { fileName: "kb-modo-banco", outDir: vazio, seaConfig: { useCodeCache: false } },
            }),
          );
          const binario = path.join(vazio, "kb-modo-banco");
          yield* fs.copyFile(a, path.join(vazio, "kb.sqlite"));
          const execucao = NodeChildProcess.spawnSync(binario, ["kb.sqlite"], {
            cwd: vazio,
            env: {},
            encoding: "utf-8",
            maxBuffer: 256 * 1024 * 1024,
          });
          expect(execucao.status, execucao.stderr).toBe(0);
          expect(execucao.stdout.trim()).toBe(JSON.stringify(yield* consultasDoExecutavel));
        }),
      );
    },
  );
});
