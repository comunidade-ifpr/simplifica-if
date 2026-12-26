/**
 * Os textos da seção "Atualizações" a partir do estado do servidor e do desktop (M1.10), separados
 * dos componentes para o teste de unidade.
 */
import type { EstadoAtualizacao, NovidadeBase } from "@simplifica-if/contratos-app";
import type { EstadoAtualizacaoApp } from "@simplifica-if/contratos-app/ponte";
import { dataCurta, dataHora, diaDe } from "../lib/formato.ts";

const VERSAO_DATADA = /^(\d{4})\.(\d{2})\.(\d{2})(?:\.(\d+))?$/;

/** `2026.11.20` → `20/11/2026`; outra forma passa como veio. */
export function versaoComoData(versao: string): string {
  const partes = VERSAO_DATADA.exec(versao);
  if (partes === null) return versao;
  return `${dataCurta(`${partes[1]}-${partes[2]}-${partes[3]}`)}${partes[4] === undefined ? "" : ` (${partes[4]}ª do dia)`}`;
}

/**
 * A frase sobre a base em uso: "Base de 20/11/2026, revisão abc1234 (baixada pela atualização)". A versão que
 * não é uma data publicada (`dev-…`, a `desconhecida` da base de fora do app) é a base de desenvolvimento.
 */
export function descreverBase(estado: EstadoAtualizacao): string {
  const origem = {
    empacotada: "a que veio com o app",
    baixada: "baixada pela atualização",
    externa: "uma cópia neste computador, para testes",
  }[estado.base.origem];
  const commit = estado.base.commit === null ? "" : `, revisão ${estado.base.commit}`;
  const nome = VERSAO_DATADA.test(estado.base.versao)
    ? `Base de ${versaoComoData(estado.base.versao)}`
    : "Base de desenvolvimento";
  return `${nome}${commit} (${origem}).`;
}

/** A frase da situação da atualização da base e das skills. */
export function descreverSituacao(estado: EstadoAtualizacao): string {
  if (estado.desligada !== null) return `Atualização da base desligada: ${estado.desligada}.`;
  switch (estado.situacao) {
    case "conferindo":
      return "Procurando atualizações…";
    case "baixando":
      return "Baixando a atualização…";
    case "erro":
      // O motivo vem do download e da conferência (às vezes do `fetch`, em inglês): fica em "Detalhes técnicos".
      return "A última procura falhou. A base em uso continua a mesma, e o app tenta de novo mais tarde.";
    case "pronta": {
      const partes = [
        estado.pendente === null ? null : `a base de ${versaoComoData(estado.pendente)}`,
        estado.skillsPendentes === null ? null : "tarefas novas",
      ].filter((parte) => parte !== null);
      return `Pronta para usar: ${partes.join(" e ")}. Entra em uso quando o app reiniciar.`;
    }
    default:
      return estado.ultimaConferencia === null
        ? "Ainda não procurou atualizações."
        : `Em dia. Última procura: ${dataHora(estado.ultimaConferencia)}.`;
  }
}

/** Onde está a atualização do app; o motivo de uma falha fica em "Detalhes técnicos". */
export function descreverAtualizacaoApp(estado: EstadoAtualizacaoApp): string {
  switch (estado.fase) {
    case "desligada":
      return "";
    case "em-dia":
      return estado.conferidaEm === null
        ? "Ainda não procurou uma versão nova."
        : `Em dia. Última procura: ${dataHora(estado.conferidaEm)}.`;
    case "procurando":
      return "Procurando uma versão nova…";
    case "baixando":
      return `Baixando a versão ${estado.versao} (${estado.percentual}%). Pode continuar usando o app.`;
    case "pronta":
      return estado.falha === null
        ? `A versão ${estado.versao} está pronta. Use o botão azul no alto da janela para reiniciar e atualizar.`
        : `A versão ${estado.versao} não foi instalada, e o app continua na de antes. Tente de novo pelo botão azul no alto da janela.`;
    case "reiniciando":
      return `Reiniciando para instalar a versão ${estado.versao}…`;
    case "erro":
      return "Não foi possível procurar ou baixar uma versão nova. O app tenta de novo sozinho mais tarde.";
  }
}

const ROTULOS_NOVIDADE: Record<string, string> = {
  "norma-nova": "Norma nova",
  "norma-retirada": "Norma retirada",
  revogacao: "Revogação",
  vigencia: "Vigência",
  "ppc-novo": "PPC novo",
  "ppc-atualizado": "PPC atualizado",
  "ppc-retirado": "PPC retirado",
  "curso-novo": "Curso novo",
  "curso-retirado": "Curso retirado",
};

export const rotuloNovidade = (novidade: NovidadeBase) => ROTULOS_NOVIDADE[novidade.tipo] ?? "Novidade";

/** Prazo sem um manifesto novo a partir do qual a tela avisa que não confirmou a base. */
export const DIAS_SEM_CONFIRMACAO = 30;

/**
 * O aviso quando o manifesto conferido por último foi gerado há mais de `DIAS_SEM_CONFIRMACAO`: pode ser
 * rede parada ou um feed que não muda mais. O prazo conta da publicação, e não da última conferência; por
 * isso cobre um mês sem mudança na base, em que não há o que publicar.
 */
export function avisoSemConfirmacao(estado: EstadoAtualizacao, agora: number): string | null {
  if (estado.desligada !== null || estado.manifestoGeradoEm === null) return null;
  const dias = (agora - Date.parse(estado.manifestoGeradoEm)) / (24 * 60 * 60 * 1000);
  if (!(dias > DIAS_SEM_CONFIRMACAO)) return null;
  return `Não foi possível confirmar que a base está atualizada: o último manifesto do canal é de ${diaDe(estado.manifestoGeradoEm)}. Confira a conexão ou avise a equipe do Simplifica IF.`;
}

/** O texto da confirmação de "Voltar": qual versão volta, qual sai, e que o servidor reinicia. */
export function textoConfirmarVolta(estado: EstadoAtualizacao): string | null {
  if (estado.anterior === null) return null;
  return `A base volta de ${versaoComoData(estado.base.versao)} para ${versaoComoData(estado.anterior)}, e o Simplifica IF reinicia (um trabalho em andamento adia a troca para a próxima abertura). A versão de ${versaoComoData(estado.base.versao)} não será baixada de novo; só uma mais nova.`;
}
