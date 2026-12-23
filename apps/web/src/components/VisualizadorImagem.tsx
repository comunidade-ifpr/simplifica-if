/**
 * Uma imagem anexada, ampliada por cima da tela (o `Dialog` do Base UI: foco preso, Esc e clique fora
 * fecham, e o foco volta à miniatura), com zoom (`ZoomableImage`) e, no app, "Abrir" e "Mostrar na pasta".
 */
import { Dialog } from "@base-ui/react/dialog";
import { ExternalLinkIcon, FolderOpenIcon, XIcon } from "lucide-react";
import type { ReactElement } from "react";
import { useRef, useState } from "react";
import { ponteDesktop } from "../ponte-desktop.ts";
import { naoAbriu } from "../tarefas/textos.ts";
import { Button } from "./ui/button.tsx";
import { ZoomableImage } from "./ui/zoomable-image.tsx";

export function VisualizadorImagem({
  nome,
  caminho,
  dataUrl,
  children,
}: {
  readonly nome: string;
  readonly caminho: string;
  readonly dataUrl: string;
  /** O botão que abre o visualizador. */
  readonly children: ReactElement;
}) {
  const ponte = ponteDesktop();
  const [falha, setFalha] = useState<string>();
  const popup = useRef<HTMLDivElement>(null);
  const tentar = (acao: (caminho: string) => Promise<void>) => () => {
    setFalha(undefined);
    acao(caminho).catch(() => setFalha(naoAbriu(nome)));
  };
  return (
    <Dialog.Root onOpenChange={() => setFalha(undefined)}>
      <Dialog.Trigger render={children} />
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-[140] bg-black/70 [-webkit-app-region:no-drag]" />
        <Dialog.Viewport className="fixed inset-0 z-[141] flex items-center justify-center p-4">
          {/* O arrasto da janela do Electron ignora o z-index; sem o `no-drag`, a barra de título engole os cliques. */}
          <Dialog.Popup
            ref={popup}
            // O foco começa na imagem: as teclas do zoom valem logo.
            initialFocus={() => popup.current?.querySelector<HTMLElement>('[role="region"]') ?? true}
            className="flex max-h-full max-w-full flex-col items-center gap-3 text-popover-foreground outline-none [-webkit-app-region:no-drag]"
          >
            <div className="flex max-w-full items-center gap-1 rounded-xl border border-border bg-popover py-1 ps-3 pe-1">
              <Dialog.Title className="me-2 min-w-0 truncate font-medium text-sm" title={nome}>
                {nome}
              </Dialog.Title>
              {ponte === undefined ? null : (
                <>
                  <Button variant="ghost" size="sm" onClick={tentar(ponte.abrirArquivoTarefa)}>
                    <ExternalLinkIcon /> Abrir
                  </Button>
                  <Button variant="ghost" size="sm" onClick={tentar(ponte.mostrarArquivoTarefa)}>
                    <FolderOpenIcon /> Mostrar na pasta
                  </Button>
                </>
              )}
              <Dialog.Close render={<Button variant="ghost" size="icon-sm" aria-label="Fechar" title="Fechar (Esc)" />}>
                <XIcon />
              </Dialog.Close>
            </div>
            <ZoomableImage src={dataUrl} name={nome} onError={() => setFalha(`Não foi possível mostrar ${nome}.`)} />
            {falha === undefined ? null : (
              <p role="alert" className="rounded-lg border border-border bg-popover px-3 py-1.5 text-sm">
                {falha}
              </p>
            )}
          </Dialog.Popup>
        </Dialog.Viewport>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
