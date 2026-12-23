/**
 * O personagem da conversa (a Dupla IF) ligado ou desligado, em Configurações › Aparência. Como o tema
 * (`tema.ts`), a escolha fica no navegador; vale na hora em todas as conversas, e a feita em outra janela do
 * desktop chega pelo `storage`.
 */
import { useSyncExternalStore } from "react";

export const CHAVE_PERSONAGEM = "simplifica-if:personagem";
const DESLIGADO = "desligado";

const avisos = new Set<() => void>();

function ligado(): boolean {
  try {
    return window.localStorage.getItem(CHAVE_PERSONAGEM) !== DESLIGADO;
  } catch {
    return true;
  }
}

export function ligarPersonagem(ligar: boolean): void {
  try {
    if (ligar) window.localStorage.removeItem(CHAVE_PERSONAGEM);
    else window.localStorage.setItem(CHAVE_PERSONAGEM, DESLIGADO);
  } catch {
    // Sem armazenamento, fica ligado.
  }
  for (const avisar of avisos) avisar();
}

function observar(avisar: () => void): () => void {
  const aoGuardar = (evento: StorageEvent) => {
    if (evento.key === CHAVE_PERSONAGEM || evento.key === null) avisar();
  };
  avisos.add(avisar);
  window.addEventListener("storage", aoGuardar);
  return () => {
    avisos.delete(avisar);
    window.removeEventListener("storage", aoGuardar);
  };
}

export const usePersonagemLigado = (): boolean => useSyncExternalStore(observar, ligado);
