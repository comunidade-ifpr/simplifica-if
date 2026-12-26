/**
 * As Configurações numa janela modal por cima da tela, com o menu das seções à esquerda e uma seção por vez. Não
 * têm rota: a tela por trás continua montada, com o que a pessoa digitou, e a continuidade guarda onde ela estava,
 * e não as Configurações. Abre pelo contexto (`abrir.tsx`), por Ctrl/Cmd+, e pelo menu do app
 * (`routes/__root.tsx`); fecha com Esc, no X ou no clique fora, e o foco volta a quem a abriu, ou quando algo leva a
 * outra tela (`useSairDasConfiguracoes`). Com o perfil mudado e por salvar, pergunta antes de fechar.
 *
 * A seção monta na primeira visita (a de Sua IA abre o processo de cada IA para detectá-la) e fica montada,
 * escondida, até a janela fechar: trocar de seção não perde o perfil em edição nem a prévia do diagnóstico. O erro
 * de uma seção fica nela, com o resto da janela e a tela de trás de pé.
 */
import { Dialog } from "@base-ui/react/dialog";
import { Tabs } from "@base-ui/react/tabs";
import { CatchBoundary } from "@tanstack/react-router";
import { XIcon } from "lucide-react";
import { type ReactNode, useCallback, useMemo, useRef, useState } from "react";
import { AvisoErroDaTela } from "../components/AvisoErroDaTela.tsx";
import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
} from "../components/ui/alert-dialog.tsx";
import { Button } from "../components/ui/button.tsx";
import { useEstadoConexao } from "../contexto.tsx";
import { ponteDesktop } from "../ponte-desktop.ts";
import { ContextoConfiguracoes, SECOES, type SecaoConfiguracoes } from "./abrir.tsx";
import { Aparencia } from "./Aparencia.tsx";
import { Atualizacoes } from "./Atualizacoes.tsx";
import { Avisos } from "./Avisos.tsx";
import { Diagnostico } from "./Diagnostico.tsx";
import { SeuPerfil } from "./SeuPerfil.tsx";
import { SuaIa } from "./SuaIa.tsx";

const PRIMEIRA = SECOES[0].id;

/** O provedor: guarda a janela aberta (na seção) ou fechada. */
export function ProvedorConfiguracoes({ children }: { readonly children: ReactNode }) {
  const [secao, setSecao] = useState<SecaoConfiguracoes | null>(null);
  const perfilPorSalvar = useRef(false);
  /** O que fazer se a pessoa descartar as mudanças do perfil; nulo sem a pergunta na tela. */
  const [descarte, setDescarte] = useState<{ readonly fazer: () => void } | null>(null);
  const abrir = useCallback((nova?: SecaoConfiguracoes) => setSecao((atual) => nova ?? atual ?? PRIMEIRA), []);
  const sair = useCallback((depois: () => void) => {
    const fechar = () => {
      perfilPorSalvar.current = false;
      setDescarte(null);
      setSecao(null);
      depois();
    };
    if (perfilPorSalvar.current) setDescarte({ fazer: fechar });
    else fechar();
  }, []);
  const valor = useMemo(() => ({ abrir, sair }), [abrir, sair]);
  return (
    <ContextoConfiguracoes value={valor}>
      {children}
      {secao === null ? null : (
        <JanelaConfiguracoes
          secao={secao}
          aoTrocar={setSecao}
          aoFechar={() => sair(() => undefined)}
          aoMudarPorSalvar={(porSalvar) => {
            perfilPorSalvar.current = porSalvar;
            // Salvo com a pergunta na tela, não há mais o que descartar.
            if (!porSalvar) setDescarte(null);
          }}
          perguntando={descarte !== null}
          aoDescartar={() => descarte?.fazer()}
          aoContinuar={() => setDescarte(null)}
        />
      )}
    </ContextoConfiguracoes>
  );
}

/** As seções que existem agora: sem servidor, só as que não dependem dele; os avisos do sistema, só no desktop. */
function useSecoesVisiveis() {
  const semServidor = useEstadoConexao().fase === "sem-servidor";
  const ocultas = new Set<SecaoConfiguracoes>([
    ...(semServidor ? (["avisos", "atualizacoes", "diagnostico"] as const) : []),
    ...(ponteDesktop() === undefined ? (["avisos"] as const) : []),
  ]);
  return SECOES.filter((secao) => !ocultas.has(secao.id));
}

function JanelaConfiguracoes({
  secao,
  aoTrocar,
  aoFechar,
  aoMudarPorSalvar,
  perguntando,
  aoDescartar,
  aoContinuar,
}: {
  readonly secao: SecaoConfiguracoes;
  readonly aoTrocar: (secao: SecaoConfiguracoes) => void;
  /** Pede para fechar: com o perfil por salvar, vem a pergunta. */
  readonly aoFechar: () => void;
  readonly aoMudarPorSalvar: (porSalvar: boolean) => void;
  /** A pergunta "Descartar as mudanças do perfil?" está na tela, com as duas respostas. */
  readonly perguntando: boolean;
  readonly aoDescartar: () => void;
  readonly aoContinuar: () => void;
}) {
  const secoes = useSecoesVisiveis();
  // A seção pedida pode não existir agora (o servidor caiu com ela aberta).
  const atual = secoes.some((s) => s.id === secao) ? secao : PRIMEIRA;
  const [visitadas, setVisitadas] = useState<ReadonlySet<SecaoConfiguracoes>>(() => new Set([atual]));
  if (!visitadas.has(atual)) setVisitadas(new Set([...visitadas, atual]));

  const conteudo = (id: SecaoConfiguracoes): ReactNode => {
    switch (id) {
      case "ia":
        return <SuaIa />;
      case "perfil":
        return <SeuPerfil aoMudarPorSalvar={aoMudarPorSalvar} />;
      case "aparencia":
        return <Aparencia />;
      case "avisos":
        return <Avisos />;
      case "atualizacoes":
        return <Atualizacoes />;
      case "diagnostico":
        return <Diagnostico />;
    }
  };

  return (
    <Dialog.Root
      open
      onOpenChange={(aberta) => {
        if (!aberta) aoFechar();
      }}
    >
      <Dialog.Portal>
        {/* Abaixo dos menus (130) e das confirmações (140), que se abrem por cima dela. */}
        <Dialog.Backdrop className="fixed inset-0 z-[100] bg-black/32 [-webkit-app-region:no-drag]" />
        {/* A folga de cima deixa à vista a barra de título, com os botões da janela do sistema; a de baixo, igual para
            centralizar, encolhe na janela baixa. */}
        <Dialog.Viewport className="fixed inset-0 z-[101] flex items-center justify-center px-4 py-14 [-webkit-app-region:no-drag] [@media(max-height:52rem)]:pb-4">
          <Dialog.Popup className="relative flex h-[min(45rem,100%)] w-[min(60rem,100%)] overflow-hidden rounded-xl border border-border bg-background text-body text-foreground shadow-[0_16px_40px_-18px_rgb(0_0_0/55%)] outline-none [-webkit-app-region:no-drag] dark:shadow-[0_18px_44px_-18px_rgb(0_0_0/80%)]">
            <Tabs.Root
              orientation="vertical"
              value={atual}
              onValueChange={(nova: SecaoConfiguracoes) => aoTrocar(nova)}
              className="flex min-w-0 flex-1 max-sm:flex-col"
            >
              <div className="flex shrink-0 flex-col gap-3 border-border bg-muted/40 p-3 max-sm:border-b sm:w-48 sm:border-r sm:py-5">
                <Dialog.Title className="px-2.5 font-semibold text-heading">Configurações</Dialog.Title>
                <Tabs.List
                  activateOnFocus
                  aria-label="Seções"
                  className="flex gap-0.5 max-sm:overflow-x-auto sm:flex-col"
                >
                  {secoes.map(({ id, nome }) => (
                    <Tabs.Tab
                      key={id}
                      value={id}
                      className="shrink-0 rounded-md px-2.5 py-1.5 text-left text-muted-foreground text-sm outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring data-active:bg-grifo data-active:font-medium data-active:text-foreground"
                    >
                      {nome}
                    </Tabs.Tab>
                  ))}
                </Tabs.List>
              </div>
              {secoes.map(({ id, nome }) => (
                <Tabs.Panel
                  key={id}
                  value={id}
                  keepMounted
                  className="flex min-h-0 min-w-0 flex-1 flex-col gap-4 overflow-y-auto px-7 pt-5 pb-8 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset [&[hidden]]:hidden"
                >
                  <h2 className="pr-10 text-title">{nome}</h2>
                  {visitadas.has(id) ? (
                    <CatchBoundary getResetKey={() => id} errorComponent={AvisoErroDaTela}>
                      {conteudo(id)}
                    </CatchBoundary>
                  ) : null}
                </Tabs.Panel>
              ))}
            </Tabs.Root>
            <Dialog.Close
              render={
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Fechar as Configurações"
                  title="Fechar (Esc)"
                  className="absolute top-3.5 right-3.5"
                />
              }
            >
              <XIcon />
            </Dialog.Close>
            <AlertDialog open={perguntando} onOpenChange={(aberta) => aberta || aoContinuar()}>
              <AlertDialogContent>
                <AlertDialogTitle className="font-semibold text-heading">
                  Descartar as mudanças do perfil?
                </AlertDialogTitle>
                <AlertDialogDescription className="text-small">
                  Você mudou o seu perfil e ainda não salvou.
                </AlertDialogDescription>
                <div className="flex flex-wrap justify-end gap-2">
                  <AlertDialogClose render={<Button variant="ghost" />}>Continuar editando</AlertDialogClose>
                  <Button variant="outline" onClick={aoDescartar}>
                    Descartar
                  </Button>
                </div>
              </AlertDialogContent>
            </AlertDialog>
          </Dialog.Popup>
        </Dialog.Viewport>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
