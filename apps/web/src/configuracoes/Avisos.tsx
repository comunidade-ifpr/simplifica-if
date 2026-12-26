/**
 * "Configurações › Avisos" (só no desktop): o aviso do sistema quando uma resposta fica pronta ou a IA pede
 * permissão, ligado até a pessoa desligar.
 */
import { EsperaPreferencias } from "../components/EsperaPreferencias.tsx";
import { usePreferencias } from "../tarefas/perfil.ts";

export function Avisos() {
  const { preferencias, avisarNoSistema } = usePreferencias();
  if (preferencias === undefined) return <EsperaPreferencias telaInteira={false} />;
  return (
    <div className="flex flex-col gap-2">
      <label className="flex cursor-pointer items-start gap-2 text-sm">
        <input
          type="checkbox"
          className="mt-0.5 size-4 shrink-0 accent-primary"
          checked={preferencias.avisosDoSistema}
          onChange={(evento) => void avisarNoSistema(evento.target.checked)}
        />
        Avisar quando uma resposta ficar pronta ou a IA pedir permissão
      </label>
      <p className="max-w-prose text-muted-foreground text-small">
        O aviso aparece só com o app em segundo plano e não mostra o assunto da conversa: diz apenas “Uma resposta está
        pronta” ou “A IA pede uma permissão”.
      </p>
    </div>
  );
}
