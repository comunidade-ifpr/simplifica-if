/** O aviso de que uma tela (ou uma seção das Configurações) quebrou, com "Tentar de novo"; o erro vai ao log. */
import type { ErrorComponentProps } from "@tanstack/react-router";
import { useEffect } from "react";
import { explicarErro } from "../conexao/erros.ts";
import { registrarErro, textoDoErro } from "../diagnostico.ts";
import { DetalhesTecnicos } from "./AvisoErro.tsx";
import { Alert, AlertDescription, AlertTitle } from "./ui/alert.tsx";
import { Button } from "./ui/button.tsx";

export function AvisoErroDaTela({ error, reset }: ErrorComponentProps) {
  const mensagem = explicarErro(error);
  useEffect(() => {
    registrarErro(`erro na tela ${window.location.pathname}: ${textoDoErro(error)}`);
  }, [error]);
  return (
    <div className="p-6">
      <Alert variant="error">
        <AlertTitle>Algo deu errado nesta tela</AlertTitle>
        <AlertDescription>
          <p>{mensagem.texto}</p>
          <DetalhesTecnicos detalhe={mensagem.detalhe} codigo={mensagem.codigo} />
          <div>
            <Button size="sm" variant="outline" onClick={reset}>
              Tentar de novo
            </Button>
          </div>
        </AlertDescription>
      </Alert>
    </div>
  );
}
