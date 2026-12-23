/**
 * "Configurações › Aparência": o tema da interface, entre automático (como o sistema), claro e escuro, e o
 * personagem da conversa (`personagem.ts`).
 * A escolha fica no navegador (`tema.ts`) e vale na hora; a feita em outra janela do desktop chega pelo
 * `storage`, e o seletor acompanha.
 */
import { MonitorIcon, MoonIcon, SunIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { type OpcaoSegmented, Segmented } from "../components/ui/segmented.tsx";
import { ligarPersonagem, usePersonagemLigado } from "../personagem.ts";
import { CHAVE_TEMA, guardarPreferencia, lerPreferencia, type PreferenciaTema } from "../tema.ts";

const OPCOES: ReadonlyArray<OpcaoSegmented<PreferenciaTema>> = [
  { valor: "sistema", rotulo: "Automático", icone: <MonitorIcon aria-hidden /> },
  { valor: "claro", rotulo: "Claro", icone: <SunIcon aria-hidden /> },
  { valor: "escuro", rotulo: "Escuro", icone: <MoonIcon aria-hidden /> },
];

export function Aparencia() {
  const personagem = usePersonagemLigado();
  const [preferencia, setPreferencia] = useState(lerPreferencia);
  useEffect(() => {
    const aoGuardar = (evento: StorageEvent) => {
      if (evento.key === CHAVE_TEMA || evento.key === null) setPreferencia(lerPreferencia());
    };
    window.addEventListener("storage", aoGuardar);
    return () => window.removeEventListener("storage", aoGuardar);
  }, []);
  return (
    <div className="flex flex-col items-start gap-2">
      <Segmented
        rotuloAria="Tema"
        valor={preferencia}
        opcoes={OPCOES}
        aoMudar={(valor) => {
          guardarPreferencia(valor);
          setPreferencia(valor);
        }}
      />
      <p className="text-muted-foreground text-small">O automático acompanha o tema do sistema.</p>
      <label className="mt-3 flex cursor-pointer items-start gap-2 text-sm">
        <input
          type="checkbox"
          className="mt-0.5 size-4 shrink-0 accent-primary"
          checked={personagem}
          onChange={(evento) => ligarPersonagem(evento.target.checked)}
        />
        Mostrar o personagem enquanto a IA trabalha
      </label>
      <p className="max-w-prose text-muted-foreground text-small">
        Sem ele, a conversa continua dizendo em texto o que a IA está fazendo.
      </p>
    </div>
  );
}
