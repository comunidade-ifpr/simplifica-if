/**
 * "Catálogo de tarefas" (Tarefas, no trilho; `docs/plans/navegacao.md`, decisão 11): o catálogo inteiro do
 * servidor por área, com as que servem à função do perfil primeiro e marcadas (M1.8). Na coluna estreita,
 * a mesma do Início e da página da tarefa (`components/Pagina.tsx`): o título não pula de lugar entre as
 * três, e duas colunas de cartões cabem nela.
 */
import { createFileRoute } from "@tanstack/react-router";
import { AvisoErro } from "../components/AvisoErro.tsx";
import { Pagina } from "../components/Pagina.tsx";
import { Spinner } from "../components/ui/spinner.tsx";
import { servePerfil, type Tarefa, tarefasDoPerfil, useCatalogo } from "../tarefas/catalogo.ts";
import { usePerfil } from "../tarefas/perfil.ts";
import { nomeArea } from "../tarefas/textos.ts";
import { CartaoTarefa } from "../tarefas/CartaoTarefa.tsx";

export const Route = createFileRoute("/tarefas")({ component: TodasAsTarefas });

function TodasAsTarefas() {
  const catalogo = useCatalogo();
  const perfil = usePerfil();
  const tarefas = tarefasDoPerfil(catalogo.fase === "pronto" ? catalogo.tarefas : [], perfil);
  const porArea = new Map<string, Array<Tarefa>>();
  for (const tarefa of tarefas) porArea.set(tarefa.area, [...(porArea.get(tarefa.area) ?? []), tarefa]);
  return (
    <Pagina largura="estreita" className="gap-8">
      <div className="flex flex-col gap-2">
        <h1 className="text-display">Catálogo de tarefas</h1>
        <p className="text-muted-foreground">
          Tarefas do dia a dia que o app já sabe conduzir com a sua IA. Escolha uma para começar.
        </p>
      </div>
      {catalogo.fase === "falhou" ? <AvisoErro erro={catalogo.erro} /> : null}
      {catalogo.fase === "carregando" ? (
        <p className="flex items-center gap-2 text-muted-foreground text-sm">
          <Spinner size="sm" /> Carregando as tarefas…
        </p>
      ) : null}
      {[...porArea].map(([area, daArea]) => (
        <section key={area} aria-labelledby={`area-${area}`} className="flex flex-col gap-3">
          <h2 id={`area-${area}`} className="text-title">
            {nomeArea(area)}
          </h2>
          <ul className="grid gap-3 sm:grid-cols-2">
            {daArea.map((tarefa) => (
              <li key={tarefa.id}>
                <CartaoTarefa
                  tarefa={tarefa}
                  paraVoce={servePerfil(tarefa, perfil) === true && tarefa.publico.length > 0}
                />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </Pagina>
  );
}
