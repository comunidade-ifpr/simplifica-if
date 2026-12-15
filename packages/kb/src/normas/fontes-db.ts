/**
 * Geradores das linhas normativas gravadas no `kb.sqlite` (`db/fontes-normativas.ts`) pela API de
 * arquivos de `normas/`: nenhuma regra nova aqui, só o mapeamento para as linhas das tabelas.
 *
 * - `dispositivos`: `carregarEstruturas` (todas as normas, na ordem dos arquivos);
 * - `relacoes`: `carregarRelacoes`, com o efeito resolvido por `efeitoDaRelacao`;
 * - `vigencias`: `intervalosVigencia` (isto é, `statusEm` nas datas em que o status pode mudar) para
 *   cada ato da base e dos stubs;
 * - `transicoes`: `carregarTransicoes` com `datasTransicao` (a situação numa data sai de
 *   `situacaoNaData`, na consulta);
 * - `regencia`: as regras conferidas de `carregarRegenciaComLinhas` (`regenciaConfirmada`), com a
 *   posição no arquivo;
 * - `tabelasCorrespondencia` e `correspondencias`: `carregarCorrespondencias`, um item por linha.
 *
 * Ordem estável: arquivos por caminho, itens na ordem do arquivo, atos por ID (code point).
 */
import type {
  LinhaCorrespondencia,
  LinhaDispositivo,
  LinhaRegencia,
  LinhaRelacao,
  LinhaTabelaCorrespondencia,
  LinhaTransicao,
  LinhaVigencia,
} from "../db/fontes-normativas.ts";
import { CAMINHOS } from "../caminhos.ts";
import { compararTexto } from "../texto.ts";
import { carregarCorrespondencias } from "./correspondencia.ts";
import { carregarEstruturas } from "./estrutura.ts";
import { carregarRegenciaComLinhas } from "./regencia.ts";
import { carregarRegistro } from "./registro.ts";
import { carregarRelacoes } from "./relacoes.ts";
import {
  carregarConsolidado,
  carregarDatas,
  carregarTransicoes,
  datasTransicao,
  efeitoDaRelacao,
  intervalosVigencia,
} from "./vigencia.ts";

/** Linha da tabela `dispositivos` de cada dispositivo das normas da base. */
export function* linhasDispositivos(raiz: string): Generator<LinhaDispositivo> {
  for (const estrutura of carregarEstruturas(raiz)) {
    for (const d of estrutura.dispositivos) {
      yield {
        id: d.id,
        norma_id: d.norma,
        dispositivo: d.dispositivo,
        tipo: d.tipo,
        rotulo: d.rotulo,
        pai: d.pai,
        ordem: d.ordem,
        texto: d.texto,
        caput: d.caput,
        texto_com_caput: [...d.caput, d.texto].join("\n"),
        estrutura: d.estrutura,
        notas: d.notas,
        revogado: d.revogado,
        vetado: d.vetado,
        path: `${CAMINHOS.base}/${estrutura.path}`,
        linha_inicio: d.linha_inicio,
        linha_fim: d.linha_fim,
      };
    }
  }
}

export function* linhasRelacoes(raiz: string): Generator<LinhaRelacao> {
  const caminho = CAMINHOS.relacoes;
  let ordem = 0;
  const datas = carregarDatas(raiz);
  for (const r of carregarRelacoes(raiz)) {
    const efeito = efeitoDaRelacao(r, { datas });
    yield {
      ordem: ordem++,
      tipo: r.tipo,
      origem: r.origem,
      operador: r.operador ?? null,
      alvo: r.alvo,
      alvo_dispositivo: r.alvo_dispositivo ?? null,
      alcance: r.alcance ?? null,
      efeito_de: r.efeito_de,
      efeito_em: efeito.data,
      evidencia_em: r.evidencia.em,
      evidencia_trecho: r.evidencia.trecho,
      confirmado_em: r.confirmado_em,
      proposta: r.proposta,
      nota: r.nota ?? null,
      path: caminho,
    };
  }
}

/** Atos com vigência calculável: normas da base e stubs. */
export function atosComVigencia(raiz: string): string[] {
  const atos = new Set<string>();
  for (const entrada of carregarRegistro(raiz).entradas) {
    if (entrada.situacao !== "externo") atos.add(entrada.id);
  }
  return [...atos].sort(compararTexto);
}

export function* linhasVigencias(raiz: string): Generator<LinhaVigencia> {
  const fonte = {
    registro: carregarRegistro(raiz),
    datas: carregarDatas(raiz),
    relacoes: carregarRelacoes(raiz),
    consolidado: carregarConsolidado(raiz),
  };
  for (const ato of atosComVigencia(raiz)) {
    let ordem = 0;
    for (const intervalo of intervalosVigencia(ato, fonte)) yield { alvo: ato, ordem: ordem++, ...intervalo };
  }
}

export function* linhasTransicoes(raiz: string): Generator<LinhaTransicao> {
  const caminho = CAMINHOS.transicoes;
  const datas = carregarDatas(raiz);
  for (const t of carregarTransicoes(raiz)) {
    yield {
      id: t.id,
      norma_id: t.norma,
      dispositivo: t.dispositivo,
      tipo: t.tipo,
      norma_anterior: t.norma_anterior ?? null,
      aplica_a: t.aplica_a,
      regra: t.regra,
      inicio: t.inicio,
      fim: t.fim,
      ...datasTransicao(t, { datas }),
      evidencia: t.evidencia,
      path: caminho,
    };
  }
}

/** As regras conferidas de `regencia.yaml`; a sem `confirmado_em` é rascunho e não entra. */
export function* linhasRegencia(raiz: string): Generator<LinhaRegencia> {
  const { normas, linhas } = carregarRegenciaComLinhas(raiz);
  for (const [ordem, norma] of normas.entries()) {
    for (const [indice, regra] of norma.regras.entries()) {
      if (regra.confirmado_em === undefined) continue;
      yield {
        norma_id: norma.norma,
        indice,
        ordem,
        alcance: regra.alcance,
        condicao: regra.condicao ?? null,
        transicoes: regra.transicoes ?? null,
        evidencia_em: regra.evidencia.em,
        evidencia_trecho: regra.evidencia.trecho,
        confirmado_em: regra.confirmado_em,
        nota: regra.nota ?? null,
        path: CAMINHOS.regencia,
        linha: linhas[ordem]?.[indice] ?? 1,
      };
    }
  }
}

export function* linhasTabelasCorrespondencia(raiz: string): Generator<LinhaTabelaCorrespondencia> {
  for (const t of carregarCorrespondencias(raiz)) {
    yield {
      arquivo: t.arquivo,
      origem: t.origem,
      destino: t.destino,
      status: t.status,
      elaborado_em: t.elaborado_em,
      revisado_por: t.revisado_por ?? null,
      metodo: t.metodo,
    };
  }
}

export function* linhasCorrespondencias(raiz: string): Generator<LinhaCorrespondencia> {
  for (const t of carregarCorrespondencias(raiz)) {
    let ordem = 0;
    for (const item of t.itens) {
      yield {
        tabela: t.arquivo,
        ordem: ordem++,
        origem: `${t.origem}${item.origem}`,
        tipo: item.tipo,
        destino: item.destino.map((d) => `${t.destino}${d}`),
        nota: item.nota ?? null,
      };
    }
  }
}
