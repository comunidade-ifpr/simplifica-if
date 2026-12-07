/**
 * Relatório exportável da revisão de PPC em Markdown: resumo dos critérios e da lista viva, pendências
 * agrupadas por tema (com situação, origem, explicação, o que falta, o que fazer, trecho, sugestão e
 * fontes). Função pura para baixar direto do menu do documento sem depender do servidor.
 */
import type { ModeloProvider, Provider } from "@simplifica-if/contratos-app";
import type { ListaPendencias, PendenciaViva } from "@simplifica-if/contratos-app/modulos/revisao-ppc";
import { dataCurta } from "../../lib/formato.ts";
import { nomeDoArquivo, plural } from "../../lib/texto.ts";
import { DESCRICOES } from "../../providers.ts";
import {
  contagens,
  descreverCurso,
  doBloqueio,
  gravidadeDe,
  localizacao,
  naoLidos,
  ORDEM_CRUZAMENTOS,
  ordenar,
  passouPelaIa,
  principais,
  TITULO_CRUZAMENTOS,
} from "./lista.ts";

/**
 * Texto curto da IA e modelo que julgaram a pendência, para tooltip, detalhes e relatório:
 * "Julgada pelo Gemini (Neon · médio)" ou "Julgada pelo Gemini", evitando repetir o nome da IA.
 */
export function textoJulgadaPor(
  provider: Provider,
  modelo: string | null,
  modelos: ReadonlyArray<ModeloProvider> = [],
): string {
  const nomeIa = DESCRICOES[provider].curto;
  const nomeModelo = resolverRotuloModelo(provider, modelo, modelos);
  return nomeModelo === null ? `Julgada pelo ${nomeIa}` : `Julgada pelo ${nomeIa} (${nomeModelo})`;
}

/** Resolve o rótulo legível do modelo sem repetir o nome do provider (ex.: "Gemini 4 Neon (Medium)" → "4 Neon · Medium"). */
export function resolverRotuloModelo(
  provider: Provider,
  modelo: string | null,
  modelos: ReadonlyArray<ModeloProvider> = [],
): string | null {
  if (modelo === null || modelo.trim() === "") return null;
  const bruto = modelos.find((m) => m.id === modelo)?.nome ?? modelo;
  if (bruto.trim() === "") return null;
  let limpo = bruto.trim();
  const nomeIa = DESCRICOES[provider].curto;
  // Evita "Julgada pelo Gemini (Gemini 4 Neon)" ou "Julgada pelo Claude (Claude Sonnet 5.5)".
  const prefixo = new RegExp(`^${nomeIa}\\s+`, "i");
  limpo = limpo.replace(prefixo, "").trim();
  // Normaliza parênteses de esforço: "4 Neon (Medium)" → "4 Neon · Medium".
  const comParenteses = limpo.match(/^(.+?)\s*\(([^()]+)\)$/);
  if (comParenteses !== null) {
    limpo = `${comParenteses[1]!.trim()} · ${comParenteses[2]!.trim()}`;
  }
  return limpo || null;
}

const MARCA_SITUACAO: Readonly<Record<PendenciaViva["situacao"], string>> = {
  aberta: "[ ]",
  resolvida: "[x]",
  contestada_aceita: "[-]",
  contestada_mantida: "[ ]",
};

const ROTULO_SITUACAO: Readonly<Record<PendenciaViva["situacao"], string>> = {
  aberta: "Aberta",
  resolvida: "Feita",
  contestada_aceita: "Retirada",
  contestada_mantida: "Mantida",
};

function formatarBlocoCitacao(texto: string): string {
  return texto
    .trim()
    .split(/\r?\n/)
    .map((linha) => `> ${linha}`)
    .join("\n");
}

/** Nome sugerido para o arquivo `.md` exportado, derivado do nome do `.docx`. */
export function nomeArquivoRelatorio(arquivoOriginal: string): string {
  const base = nomeDoArquivo(arquivoOriginal).replace(/\.docx$/i, "");
  return `relatorio-revisao-${base} (Simplifica IF).md`;
}

function dataLocalIso(d: Date): string {
  const ano = String(d.getFullYear());
  const mes = String(d.getMonth() + 1).padStart(2, "0");
  const dia = String(d.getDate()).padStart(2, "0");
  return `${ano}-${mes}-${dia}`;
}

/** Gera o relatório completo da revisão em Markdown. */
export function relatorioRevisaoMarkdown(
  lista: ListaPendencias,
  opcoes?: {
    readonly modelosPorProvider?: Partial<Readonly<Record<Provider, ReadonlyArray<ModeloProvider>>>>;
    readonly geradoEm?: Date;
  },
): string {
  const r = lista.resultado;
  const c = contagens(lista);
  const listaPrincipal = principais(lista);
  const bloqueadas = doBloqueio(lista);
  const curso = descreverCurso(r.curso);
  const nome = nomeDoArquivo(lista.arquivoOriginal);
  const linhas: string[] = [];

  linhas.push(`# Relatório de revisão do PPC — ${nome}`);
  linhas.push("");
  if (curso !== null) linhas.push(`- **Curso:** ${curso}`);
  linhas.push(`- **Arquivo:** ${nome}`);
  linhas.push(`- **Vigência das normas:** ${dataCurta(r.dataBase)}`);
  if (opcoes?.geradoEm !== undefined) {
    linhas.push(`- **Exportado em:** ${dataCurta(dataLocalIso(opcoes.geradoEm))}`);
  }
  linhas.push("");
  linhas.push(
    "> Revisão prévia gerada pelo Simplifica IF para apoiar a preparação do PPC antes do envio. Não substitui o parecer da PROENS.",
  );
  linhas.push("");

  // Resumo quantitativo (sempre alinhado com `principais(lista)`).
  const emOrdem = r.criterios.filter((cr) => cr.estado === "atende").length;
  const naoSeAplica = r.criterios.filter((cr) => cr.estado === "nao_se_aplica").length;
  const faltamLer = naoLidos(r);
  const lidosIa = r.conferidosIa + r.paraConferirIa;
  const feitas = listaPrincipal.filter((v) => v.situacao === "resolvida").length;
  const retiradas = listaPrincipal.filter((v) => v.situacao === "contestada_aceita").length;

  linhas.push("## Resumo");
  linhas.push("");
  linhas.push(
    `- **Critérios da régua:** ${r.totalCriterios} no total (${r.conferidos} conferidos automaticamente${passouPelaIa(r) ? `, ${lidosIa} pela IA` : ""}${faltamLer > 0 ? `, ${plural(faltamLer, "ainda não lido", "ainda não lidos")}` : ""})`,
  );
  linhas.push(
    `- **Situação dos critérios:** ${emOrdem} em ordem · ${r.criterios.filter((cr) => cr.estado === "nao_atende").length} para corrigir · ${r.criterios.filter((cr) => cr.estado === "a_conferir").length} para conferir${naoSeAplica > 0 ? ` · ${naoSeAplica} não se aplicam` : ""}`,
  );
  linhas.push(
    `- **Lista de pendências:** ${c.corrigir + c.conferir} abertas (${c.corrigir} para corrigir, ${c.conferir} para conferir) · ${feitas} feitas${retiradas > 0 ? ` · ${retiradas} retiradas` : ""}${bloqueadas.length > 0 ? ` (${plural(bloqueadas.length, "1 ponto aguarda", `${bloqueadas.length} pontos aguardam`)} identificação do curso no CNCT)` : ""}`,
  );
  linhas.push("");

  if (listaPrincipal.length === 0) {
    linhas.push("## Pendências");
    linhas.push("");
    linhas.push("Nenhuma pendência registrada nos critérios lidos.");
    linhas.push("");
    return linhas.join("\n");
  }

  const locais = listaPrincipal.filter(
    (v) => v.pendencia.escopo !== "transversal" && v.pendencia.ordemTema !== ORDEM_CRUZAMENTOS,
  );
  const cruzamentos = listaPrincipal.filter(
    (v) => v.pendencia.escopo === "transversal" || v.pendencia.ordemTema === ORDEM_CRUZAMENTOS,
  );

  const escreverPendencia = (v: PendenciaViva) => {
    const p = v.pendencia;
    const grav = gravidadeDe(p) === "corrigir" ? "Corrigir" : "Conferir";
    const onde = localizacao(p);
    const origem =
      v.julgadaPor !== null
        ? textoJulgadaPor(v.julgadaPor, v.julgadaModelo, opcoes?.modelosPorProvider?.[v.julgadaPor])
        : "Conferência automática";

    linhas.push(`#### ${MARCA_SITUACAO[v.situacao]} [${grav}] ${p.titulo}`);
    linhas.push("");
    const meta = [
      `Situação: ${ROTULO_SITUACAO[v.situacao]}`,
      `Critério: ${p.ficha}`,
      onde === null ? null : `Local: ${onde}`,
      origem,
    ].filter(Boolean);
    linhas.push(`*${meta.join(" · ")}*`);
    linhas.push("");

    if (p.explicacao !== null && p.explicacao.trim() !== "") {
      linhas.push(p.explicacao.trim());
      linhas.push("");
    }

    const faltas = p.faltas.map((f) => f.trim()).filter(Boolean);
    if (faltas.length > 0) {
      linhas.push("**O que falta:**");
      for (const falta of faltas) linhas.push(`- ${falta}`);
      linhas.push("");
    }

    if (p.oQueFazer.trim() !== "") {
      linhas.push(`**${grav === "Corrigir" ? "O que fazer" : "O que conferir"}:** ${p.oQueFazer.trim()}`);
      linhas.push("");
    }

    if (p.evidencias.length === 1) {
      const ev = p.evidencias[0]!;
      if (ev.trecho.trim() !== "") {
        const cabecalho = [ev.papel, ev.secao].filter(Boolean).join(" · ");
        linhas.push(cabecalho ? `**Trecho no PPC (${cabecalho}):**` : "**Trecho no PPC:**");
        linhas.push(formatarBlocoCitacao(ev.trecho));
        linhas.push("");
      }
    } else if (p.evidencias.length > 1) {
      linhas.push("**Pontos comparados no PPC:**");
      linhas.push("");
      for (const [i, ev] of p.evidencias.entries()) {
        if (ev.trecho.trim() === "") continue;
        const rotulo = [ev.papel, ev.secao].filter(Boolean).join(" · ") || `Ponto ${i + 1}`;
        linhas.push(`- **${rotulo}**`);
        linhas.push("");
        linhas.push(formatarBlocoCitacao(ev.trecho));
        linhas.push("");
      }
    } else if (p.secaoAlvo !== null && p.secaoAlvo.trim() !== "") {
      linhas.push(`**Seção no PPC:** ${p.secaoAlvo.trim()}`);
      linhas.push("");
    }

    if (v.sugestao !== null && v.sugestao.texto.trim() !== "") {
      linhas.push("**Sugestão de redação:**");
      linhas.push(formatarBlocoCitacao(v.sugestao.texto));
      linhas.push("");
    }

    if (p.fontes.length > 0) {
      linhas.push("**Fontes:**");
      for (const fonte of p.fontes) {
        linhas.push(fonte.url ? `- [${fonte.rotulo}](${fonte.url})` : `- ${fonte.rotulo}`);
      }
      linhas.push("");
    }
  };

  // Agrupamento dos critérios locais por tema na ordem do parecer
  if (locais.length > 0) {
    const porTema = new Map<number, { tema: string; itens: PendenciaViva[] }>();
    for (const v of locais) {
      const grupo = porTema.get(v.pendencia.ordemTema) ?? { tema: v.pendencia.tema, itens: [] };
      grupo.itens.push(v);
      porTema.set(v.pendencia.ordemTema, grupo);
    }
    const grupos = [...porTema.entries()].sort(([a], [b]) => a - b);

    linhas.push("## Pendências por tema");
    linhas.push("");

    for (const [, grupo] of grupos) {
      const ordenadas = ordenar(grupo.itens);
      linhas.push(`### ${grupo.tema}`);
      linhas.push("");
      for (const v of ordenadas) escreverPendencia(v);
    }
  }

  if (cruzamentos.length > 0) {
    linhas.push(`## ${TITULO_CRUZAMENTOS}`);
    linhas.push("");
    for (const v of ordenar(cruzamentos)) escreverPendencia(v);
  }

  return linhas.join("\n");
}
