/**
 * "Configurações › Seu perfil": o perfil salvo numa linha, com "Editar o perfil" e "Apagar o perfil", e "Rever
 * as boas-vindas". O formulário só abre ao editar ou sem perfil salvo.
 */
import { useNavigate } from "@tanstack/react-router";
import { PencilIcon, RotateCcwIcon, Trash2Icon } from "lucide-react";
import { useState } from "react";
import { EsperaPreferencias } from "../components/EsperaPreferencias.tsx";
import { FormPerfil } from "../components/FormPerfil.tsx";
import { Button } from "../components/ui/button.tsx";
import { useEstadoConexao } from "../contexto.tsx";
import { linhaDoPerfil, usePreferencias } from "../tarefas/perfil.ts";
import { useSairDasConfiguracoes } from "./abrir.tsx";

interface PropsPerfil {
  /** O formulário passou a ter mudanças por salvar, ou deixou de ter: a janela pergunta antes de fechar. */
  readonly aoMudarPorSalvar: (porSalvar: boolean) => void;
}

export function SeuPerfil({ aoMudarPorSalvar }: PropsPerfil) {
  const semServidor = useEstadoConexao().fase === "sem-servidor";
  const sair = useSairDasConfiguracoes();
  const navegar = useNavigate();
  return (
    <>
      {semServidor ? null : <Perfil aoMudarPorSalvar={aoMudarPorSalvar} />}
      <div>
        <Button size="sm" variant="outline" onClick={() => sair(() => void navegar({ to: "/boas-vindas" }))}>
          <RotateCcwIcon /> Rever as boas-vindas
        </Button>
      </div>
    </>
  );
}

function Perfil({ aoMudarPorSalvar }: PropsPerfil) {
  const { preferencias, gravarPerfil, apagarPerfil } = usePreferencias();
  const [gravado, setGravado] = useState(false);
  const [editando, setEditando] = useState(false);
  if (preferencias === undefined) return <EsperaPreferencias telaInteira={false} />;
  const { perfil } = preferencias;
  const status = gravado ? (
    <span role="status" className="text-small text-success-foreground">
      Perfil salvo.
    </span>
  ) : null;
  if (perfil !== undefined && !editando) {
    return (
      <div className="flex flex-col gap-3">
        <p data-perfil-atual>Salvo: {linhaDoPerfil(perfil) ?? "sem campus nem função"}.</p>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setGravado(false);
              setEditando(true);
            }}
          >
            <PencilIcon /> Editar o perfil
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={async () => {
              await apagarPerfil();
              setGravado(false);
            }}
          >
            <Trash2Icon /> Apagar o perfil
          </Button>
          {status}
        </div>
      </div>
    );
  }
  return (
    // O `change` dos campos sobe até aqui.
    <div className="flex flex-col gap-4" onChange={() => aoMudarPorSalvar(true)}>
      {perfil === undefined ? (
        <p className="text-muted-foreground" data-perfil-atual>
          Nenhum perfil salvo.
        </p>
      ) : null}
      <FormPerfil
        inicial={perfil}
        rotuloGravar="Salvar o perfil"
        aoGravar={async (novo) => {
          await gravarPerfil(novo);
          aoMudarPorSalvar(false);
          setGravado(true);
          setEditando(false);
        }}
        secundaria={
          perfil === undefined ? null : (
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                aoMudarPorSalvar(false);
                setEditando(false);
              }}
            >
              Cancelar
            </Button>
          )
        }
      />
    </div>
  );
}
