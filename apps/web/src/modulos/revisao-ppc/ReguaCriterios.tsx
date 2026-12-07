/**
 * A régua de critérios: um traço por critério da revisão (as fichas da base), agrupados por tema, com a
 * cor da situação. Mostra a cobertura sem parágrafo: sem a IA, a maior parte fica contornada (não lida).
 * Durante a leitura com IA, cada bloco pronto entra na lista, e os critérios dele ganham a cor da
 * decisão na hora: é o único movimento automático da tela. Cada marca é um botão que abre a ficha do
 * critério no painel, também a dos que passaram; o tema escolhido na lista fica realçado.
 *
 * O conjunto é um `group` com o resumo no rótulo (e não um `img`, que esconderia os botões do leitor
 * de tela), e cada tema, outro `group`.
 */
import type { CriterioRevisao, EstadoCriterio } from "@simplifica-if/contratos-app/modulos/revisao-ppc";
import { useEffect, useState } from "react";
import { cn } from "~/lib/utils";
import { type OndeAbrir, ondeDoClique } from "../../painel/abrirLink.ts";
import { nomeEstadoCriterio } from "./criterio.ts";
import { gruposDaRegua, resumoGrupo, resumoRegua, tituloRegua } from "./lista.ts";

const TRACO: Readonly<Record<EstadoCriterio, string>> = {
  nao_atende: "bg-grav-corrigir",
  a_conferir: "bg-grav-conferir",
  atende: "bg-grav-ok",
  nao_se_aplica: "bg-grav-ok/40",
  nao_lido: "border border-grav-nao-lido",
};

/**
 * Uma marca: o botão que abre a ficha do critério ("formacao-pedagogica-docente · Formação pedagógica…: para conferir"). O
 * botão é maior que o traço (1 px de cada lado, no lugar do vão entre as marcas, e 8 px acima e abaixo):
 * as áreas de clique se tocam sem se cobrir, e o desenho fica o mesmo.
 */
function Traco({
  criterio,
  lendo,
  atrasoOndaMs,
  atrasoAcenderMs,
  aoAbrir,
}: {
  readonly criterio: CriterioRevisao;
  readonly lendo: boolean;
  readonly atrasoOndaMs: number;
  readonly atrasoAcenderMs: number | undefined;
  readonly aoAbrir: (ficha: string, onde: OndeAbrir) => void;
}) {
  const nome = `${criterio.ficha} · ${criterio.titulo}: ${nomeEstadoCriterio(criterio.estado)}. Ver o critério`;
  const pulsando = lendo && criterio.estado === "nao_lido";
  const acendendo = atrasoAcenderMs !== undefined;
  return (
    <button
      type="button"
      title={nome}
      aria-label={nome}
      onClick={(evento) => aoAbrir(criterio.ficha, ondeDoClique(evento))}
      className="-my-2 flex cursor-pointer rounded-[2px] px-px py-2 outline-none hover:opacity-70 focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span
        aria-hidden
        style={
          acendendo
            ? { animationDelay: `${atrasoAcenderMs}ms` }
            : pulsando
              ? { animationDelay: `${atrasoOndaMs}ms` }
              : undefined
        }
        className={cn(
          "block h-[22px] w-1.5 rounded-[1px] transition-colors duration-500 motion-reduce:transition-none",
          TRACO[criterio.estado],
          pulsando && "border-primary/70 bg-primary/20 anim-onda-regua",
          acendendo && "anim-acender-regua",
        )}
      />
    </button>
  );
}

export function ReguaCriterios({
  criterios,
  tema,
  temasEmLeitura,
  aoAbrirCriterio,
}: {
  readonly criterios: ReadonlyArray<CriterioRevisao>;
  /** O tema escolhido na lista (nulo: todos), realçado. */
  readonly tema: number | null;
  /** Ordens dos temas cujos blocos estão sendo conferidos pela IA agora (efeito onda nos traços). */
  readonly temasEmLeitura?: ReadonlySet<number>;
  /** Abre a ficha do critério (no painel, numa tela de trabalho). */
  readonly aoAbrirCriterio: (ficha: string, onde: OndeAbrir) => void;
}) {
  const [estadosAnteriores, setEstadosAnteriores] = useState<ReadonlyMap<string, EstadoCriterio>>(
    () => new Map(criterios.map((c) => [c.ficha, c.estado] as const)),
  );
  const [criteriosRef, setCriteriosRef] = useState(criterios);
  const [recemLidos, setRecemLidos] = useState<ReadonlyMap<string, number>>(() => new Map());

  // Quando critérios passam de `nao_lido` para decididos, acendem em cascata rápida (~25 ms por traço).
  if (criteriosRef !== criterios) {
    setCriteriosRef(criterios);
    const revelados: string[] = [];
    for (const c of criterios) {
      if (estadosAnteriores.get(c.ficha) === "nao_lido" && c.estado !== "nao_lido") {
        revelados.push(c.ficha);
      }
    }
    setEstadosAnteriores(new Map(criterios.map((c) => [c.ficha, c.estado] as const)));
    if (revelados.length > 0) {
      const atrasos = new Map<string, number>(recemLidos);
      revelados.forEach((ficha, idx) => atrasos.set(ficha, Math.min(idx * 25, 600)));
      setRecemLidos(atrasos);
    }
  }

  useEffect(() => {
    if (recemLidos.size === 0) return;
    const limpar = setTimeout(() => setRecemLidos(new Map()), Math.min(recemLidos.size * 25, 600) + 500);
    return () => clearTimeout(limpar);
  }, [recemLidos]);

  const grupos = gruposDaRegua(criterios);
  const locais = grupos.filter((g) => !g.transversal);
  const transversais = grupos.filter((g) => g.transversal);
  const renderGrupo = (g: (typeof grupos)[number]) => {
    const resumo = resumoGrupo(g);
    const lendoGrupo = temasEmLeitura?.has(g.ordem) === true;
    return (
      <div
        key={g.ordem}
        role="group"
        title={resumo}
        aria-label={resumo}
        className={cn(
          "-mx-[1px] flex rounded-sm px-1 py-1 transition-colors duration-300 motion-reduce:transition-none",
          tema === g.ordem && "bg-muted ring-1 ring-border",
          lendoGrupo && tema !== g.ordem && "bg-primary/5",
        )}
      >
        {g.criterios.map((c, idx) => (
          <Traco
            key={c.ficha}
            criterio={c}
            lendo={lendoGrupo}
            atrasoOndaMs={(idx % 12) * 75}
            atrasoAcenderMs={recemLidos.get(c.ficha)}
            aoAbrir={aoAbrirCriterio}
          />
        ))}
      </div>
    );
  };
  return (
    <div className="flex flex-col gap-2">
      <div
        role="group"
        aria-label={`Régua de critérios. ${resumoRegua(criterios)}`}
        className="flex flex-wrap items-center gap-y-2"
      >
        {locais.map(renderGrupo)}
        {transversais.length > 0 ? (
          <div
            data-regua-cruzamentos=""
            className={cn(
              "flex flex-wrap items-center gap-1.5",
              locais.length > 0 && "ml-1.5 border-border border-l pl-2.5",
            )}
          >
            <span className="text-micro text-muted-foreground">Cruzamentos</span>
            {transversais.map(renderGrupo)}
          </div>
        ) : null}
      </div>
      {/* A legenda diz que a régua conta critérios: a frase-resultado, acima, conta pendências. */}
      <div aria-hidden className="flex flex-wrap items-center gap-x-4 gap-y-1 text-micro text-muted-foreground">
        <span>{tituloRegua(criterios.length)}:</span>
        <ul className="contents">
          <Legenda classe={TRACO.nao_atende}>para corrigir</Legenda>
          <Legenda classe={TRACO.a_conferir}>para conferir</Legenda>
          <Legenda classe={TRACO.atende}>em ordem</Legenda>
          <Legenda classe={TRACO.nao_se_aplica}>não se aplica</Legenda>
          <Legenda classe={TRACO.nao_lido}>ainda não lido</Legenda>
        </ul>
      </div>
    </div>
  );
}

function Legenda({ classe, children }: { readonly classe: string; readonly children: string }) {
  return (
    <li className="inline-flex items-center gap-1.5">
      <span className={cn("block h-3 w-1.5 rounded-[1px]", classe)} />
      {children}
    </li>
  );
}
