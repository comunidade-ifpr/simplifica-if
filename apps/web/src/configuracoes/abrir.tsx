/**
 * Abrir as Configurações de qualquer tela: elas não têm rota, são uma janela por cima da tela em que a pessoa
 * está (`JanelaConfiguracoes.tsx`), que continua montada, com o que ela digitou. Aqui ficam as seções, o
 * contexto e o botão que os avisos e os textos usam, à parte da janela, que usa alguns desses avisos.
 */
import { type ComponentProps, createContext, use } from "react";

/** As seções, na ordem do menu da janela. */
export const SECOES = [
  { id: "ia", nome: "Sua IA" },
  { id: "perfil", nome: "Seu perfil" },
  { id: "aparencia", nome: "Aparência" },
  { id: "avisos", nome: "Avisos" },
  { id: "atualizacoes", nome: "Atualizações" },
  { id: "diagnostico", nome: "Diagnóstico" },
] as const;

export type SecaoConfiguracoes = (typeof SECOES)[number]["id"];

interface ValorConfiguracoes {
  /** Abre na seção (sem ela, na primeira); com a janela já aberta, troca para a seção. */
  readonly abrir: (secao?: SecaoConfiguracoes) => void;
  /** Fecha a janela, se aberta, e só então faz `depois` (`useSairDasConfiguracoes`). */
  readonly sair: (depois: () => void) => void;
}

/** Sem valor fora da moldura completa: nas boas-vindas, as Configurações não abrem. */
export const ContextoConfiguracoes = createContext<ValorConfiguracoes | undefined>(undefined);

const nada = () => undefined;
const semJanela = (depois: () => void) => depois();

export const useAbrirConfiguracoes = (): ValorConfiguracoes["abrir"] => use(ContextoConfiguracoes)?.abrir ?? nada;

/**
 * Para ir a outra tela com a janela talvez aberta, por cima dela: fecha a janela e então faz `depois`. Com o perfil
 * mudado e por salvar, pergunta antes; se a pessoa continua editando, `depois` não acontece.
 */
export const useSairDasConfiguracoes = (): ValorConfiguracoes["sair"] => use(ContextoConfiguracoes)?.sair ?? semJanela;

/** O botão que abre as Configurações numa seção; onde elas não abrem (as boas-vindas), nada. */
export function BotaoConfiguracoes({
  secao,
  ...props
}: Omit<ComponentProps<"button">, "type" | "onClick"> & { readonly secao?: SecaoConfiguracoes }) {
  const contexto = use(ContextoConfiguracoes);
  if (contexto === undefined) return null;
  return <button {...props} type="button" aria-haspopup="dialog" onClick={() => contexto.abrir(secao)} />;
}
