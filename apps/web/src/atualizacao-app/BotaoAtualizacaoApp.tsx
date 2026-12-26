/**
 * A atualização do app no canto direito do cabeçalho: a pílula cinza enquanto a versão nova baixa sozinha e
 * o botão azul "Reiniciar para atualizar" quando ela está pronta. Fora disso, nada aparece: procurar e
 * falhar ao procurar ficam só em Configurações › Atualizações.
 *
 * Reiniciar com a IA trabalhando interrompe a resposta: aí, e só aí, o botão pede confirmação. Depois do
 * clique, um diálogo que não se fecha cobre as janelas até o app sair: nada começa para ser interrompido.
 */
import type { EstadoAtualizacaoApp } from "@simplifica-if/contratos-app/ponte";
import { ArrowRightIcon } from "lucide-react";
import { useState } from "react";
import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
} from "../components/ui/alert-dialog.tsx";
import { Button } from "../components/ui/button.tsx";
import { Spinner } from "../components/ui/spinner.tsx";
import { useAtividades, useEstadoConexao } from "../contexto.tsx";
import { cn } from "../lib/utils.ts";
import { ponteDesktop } from "../ponte-desktop.ts";
import { useAtualizacaoApp } from "./useAtualizacaoApp.ts";

const PILULA = "flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1 text-sm";

/** O texto inteiro; em janela estreita, só o `curto`, e o inteiro fica para o leitor de tela e a dica. */
function Rotulo({ inteiro, curto }: { readonly inteiro: string; readonly curto: string }) {
  return (
    <>
      <span className="sr-only lg:not-sr-only">{inteiro}</span>
      <span aria-hidden className="lg:hidden">
        {curto}
      </span>
    </>
  );
}

/** O que o leitor de tela ouve quando o botão aparece ou muda; o download não se anuncia. */
function anuncioDe(estado: EstadoAtualizacaoApp): string {
  if (estado.fase !== "pronta") return "";
  return estado.falha === null
    ? `A versão ${estado.versao} do Simplifica IF está pronta para instalar.`
    : `A versão ${estado.versao} não foi instalada. O motivo está em Configurações, Atualizações.`;
}

export function BotaoAtualizacaoApp() {
  const estado = useAtualizacaoApp();
  return (
    <>
      <span aria-live="polite" className="sr-only">
        {anuncioDe(estado)}
      </span>
      <Conteudo estado={estado} />
    </>
  );
}

function Conteudo({ estado }: { readonly estado: EstadoAtualizacaoApp }) {
  const conectada = useEstadoConexao().fase === "conectada";
  const { atividades } = useAtividades();
  const [confirmando, setConfirmando] = useState(false);
  // O botão sumiu com a pergunta aberta (outra janela reiniciou, a conexão caiu): ela não volta sozinha.
  if (confirmando && (!conectada || estado.fase !== "pronta")) setConfirmando(false);
  const trabalhando = atividades.some((a) => a.situacao === "andamento" || a.situacao === "permissao");
  const reiniciar = () => {
    setConfirmando(false);
    void ponteDesktop()
      ?.atualizacaoApp.reiniciar()
      .catch(() => undefined);
  };

  // Sem conexão, o lugar é do aviso dela, com "Tentar agora".
  if (!conectada && estado.fase !== "reiniciando") return null;
  switch (estado.fase) {
    case "baixando":
      return (
        <span
          data-atualizacao-app="baixando"
          title={`Baixando a versão ${estado.versao} do Simplifica IF (${estado.percentual}%)`}
          className={cn(PILULA, "bg-muted text-muted-foreground")}
        >
          <Rotulo inteiro="Baixando atualização" curto="Baixando" />
          <Spinner size="sm" aria-hidden />
        </span>
      );
    case "reiniciando":
      return (
        <AlertDialog open>
          <AlertDialogContent data-atualizacao-app="reiniciando">
            <AlertDialogTitle className="flex items-center gap-2 font-semibold text-heading">
              <Spinner aria-hidden /> Reiniciando para atualizar…
            </AlertDialogTitle>
            <AlertDialogDescription className="text-small">
              O Simplifica IF fecha, instala a versão {estado.versao} e abre de novo sozinho.
            </AlertDialogDescription>
          </AlertDialogContent>
        </AlertDialog>
      );
    case "pronta":
      return (
        <>
          <button
            type="button"
            data-atualizacao-app="pronta"
            onClick={() => (trabalhando ? setConfirmando(true) : reiniciar())}
            title={
              estado.falha === null
                ? `A versão ${estado.versao} do Simplifica IF está pronta`
                : `A versão ${estado.versao} não foi instalada. O motivo está em Configurações › Atualizações.`
            }
            className={cn(
              PILULA,
              "cursor-pointer bg-atualizacao font-medium text-white hover:bg-atualizacao-realce",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
            )}
          >
            {estado.falha === null ? (
              <Rotulo inteiro="Reiniciar para atualizar" curto="Atualizar" />
            ) : (
              <Rotulo inteiro="Tentar atualizar de novo" curto="Tentar de novo" />
            )}
            <ArrowRightIcon aria-hidden className="size-3.5" />
          </button>
          <AlertDialog open={confirmando} onOpenChange={setConfirmando}>
            <AlertDialogContent>
              <AlertDialogTitle className="font-semibold text-heading">A IA ainda está trabalhando</AlertDialogTitle>
              <AlertDialogDescription className="text-small">
                Reiniciar agora interrompe o que ela está fazendo. A atualização continua pronta: você pode esperar
                terminar e reiniciar depois.
              </AlertDialogDescription>
              <div className="flex flex-wrap justify-end gap-2">
                <AlertDialogClose render={<Button variant="outline" />}>Esperar terminar</AlertDialogClose>
                <Button onClick={reiniciar}>Reiniciar mesmo assim</Button>
              </div>
            </AlertDialogContent>
          </AlertDialog>
        </>
      );
    default:
      return null;
  }
}
