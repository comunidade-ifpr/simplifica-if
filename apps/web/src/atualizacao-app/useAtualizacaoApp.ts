/** O estado da atualização do app, que o desktop conta a todas as janelas; no navegador, `desligada`. */
import type { EstadoAtualizacaoApp } from "@simplifica-if/contratos-app/ponte";
import { useEffect, useState } from "react";
import { ponteDesktop } from "../ponte-desktop.ts";

export function useAtualizacaoApp(): EstadoAtualizacaoApp {
  const ponte = ponteDesktop()?.atualizacaoApp;
  const [estado, setEstado] = useState<EstadoAtualizacaoApp>({ fase: "desligada" });
  useEffect(() => {
    if (ponte === undefined) return;
    // Uma mudança que chega antes da primeira leitura é mais nova que ela.
    let mudou = false;
    const parar = ponte.aoMudar((novo) => {
      mudou = true;
      setEstado(novo);
    });
    void ponte.estado().then(
      (atual) => {
        if (!mudou) setEstado(atual);
      },
      () => undefined,
    );
    return () => {
      mudou = true;
      parar();
    };
  }, [ponte]);
  return estado;
}
