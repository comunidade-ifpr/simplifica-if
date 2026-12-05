/**
 * A coluna de temas, à esquerda da lista: "Tudo" e cada tema na ordem do parecer, com o glifo da
 * gravidade mais alta e quantas ficam por fazer; ✓ no tema sem nada por fazer; "ainda não lido" no tema que
 * ninguém leu ainda. No rodapé, "4 de 11 feitas" e a nota "Sobre esta revisão". Abaixo de 960 px, a
 * coluna dá lugar a um seletor acima da lista (`SeletorTema`).
 */
import { CheckIcon } from "lucide-react";
import { type ReactNode, useId } from "react";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../../components/ui/select.tsx";
import { cn } from "~/lib/utils";
import { GlifoGravidade } from "./IndicadorGravidade.tsx";
import type { TemaNavegacao } from "./lista.ts";

function Item({
  atual,
  destaqueOk,
  aoEscolher,
  children,
  fim,
}: {
  readonly atual: boolean;
  readonly destaqueOk?: boolean;
  readonly aoEscolher: () => void;
  readonly children: ReactNode;
  readonly fim: ReactNode;
}) {
  return (
    <li>
      <button
        type="button"
        aria-current={atual ? "true" : undefined}
        onClick={aoEscolher}
        className={cn(
          "flex w-full cursor-pointer items-start gap-2 rounded-md px-2 py-1.5 text-left text-small outline-none transition-colors duration-300 hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none",
          atual && "bg-muted font-semibold",
          destaqueOk && "bg-grav-ok/15",
        )}
      >
        <span className="flex min-w-0 flex-1 items-start gap-2">{children}</span>
        <span className="shrink-0 pt-px text-muted-foreground text-micro tabular-nums">{fim}</span>
      </button>
    </li>
  );
}

/** Barra de progresso do checklist de resolução ("4 de 11 feitas"). */
export function ProgressoFeitas({
  texto,
  feitas,
  total,
}: {
  readonly texto: string;
  readonly feitas: number;
  readonly total: number;
}) {
  const percentual = total === 0 ? 100 : Math.round((feitas / total) * 100);
  const completo = total > 0 && feitas === total;
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-2 text-small tabular-nums">
        <p className={cn("font-semibold", completo && "text-grav-ok-texto")}>{texto}</p>
        {total > 0 ? <span className="text-micro text-muted-foreground">{percentual}%</span> : null}
      </div>
      {total > 0 ? (
        <div
          role="progressbar"
          aria-label="Progresso das pendências resolvidas"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percentual}
          className="h-1.5 w-full overflow-hidden rounded-full bg-muted"
        >
          <div
            className={cn(
              "h-full rounded-full transition-[width,background-color] duration-500 ease-out motion-reduce:transition-none",
              completo ? "bg-grav-ok" : "bg-primary",
            )}
            style={{ width: `${percentual}%` }}
          />
        </div>
      ) : null}
    </div>
  );
}

export function NavTemas({
  temas,
  tema,
  temaRecemZerado,
  aoEscolher,
  feitas,
  contagemFeitas,
  contagemTotal,
  sobre,
}: {
  readonly temas: ReadonlyArray<TemaNavegacao>;
  readonly tema: number | null;
  readonly temaRecemZerado?: number | null;
  readonly aoEscolher: (ordem: number | null) => void;
  /** "4 de 11 feitas". */
  readonly feitas: string;
  readonly contagemFeitas: number;
  readonly contagemTotal: number;
  readonly sobre: ReactNode;
}) {
  const abertas = temas.reduce((soma, t) => soma + t.abertas, 0);
  return (
    <nav aria-label="Temas" className="flex flex-col gap-4">
      <ul className="flex flex-col gap-0.5">
        <Item atual={tema === null} aoEscolher={() => aoEscolher(null)} fim={abertas || null}>
          <span className="w-4 shrink-0" aria-hidden />
          Tudo
        </Item>
        {temas.map((t) => {
          const zerou = temaRecemZerado === t.ordem;
          return (
            <Item
              key={t.ordem}
              atual={tema === t.ordem}
              destaqueOk={zerou}
              aoEscolher={() => aoEscolher(t.ordem)}
              fim={t.abertas ? t.abertas : t.naoLido ? "ainda não lido" : null}
            >
              {t.gravidade !== null ? (
                <GlifoGravidade gravidade={t.gravidade} className="pt-0.5" />
              ) : t.naoLido ? (
                <span aria-hidden className="w-4 shrink-0 pt-0.5 text-center text-grav-nao-lido leading-none">
                  ○
                </span>
              ) : (
                <CheckIcon
                  aria-label="sem nada por fazer"
                  className={cn("mt-0.5 size-4 shrink-0 text-grav-ok-texto", zerou && "anim-pop-suave")}
                />
              )}
              <span className={cn("min-w-0", t.naoLido && "text-muted-foreground")}>{t.tema}</span>
            </Item>
          );
        })}
      </ul>
      <div className="flex flex-col gap-3 border-border border-t pt-3">
        <ProgressoFeitas texto={feitas} feitas={contagemFeitas} total={contagemTotal} />
        {sobre}
      </div>
    </nav>
  );
}

/** O valor de "Todos os temas" no seletor (os temas são a ordem deles, em texto). */
const TUDO = "tudo";

/**
 * O seletor de tema da tela estreita (abaixo de 960 px, também com o painel aberto): o `Select` do app,
 * com a contagem de cada tema, como na coluna.
 */
export function SeletorTema({
  temas,
  tema,
  aoEscolher,
}: {
  readonly temas: ReadonlyArray<TemaNavegacao>;
  readonly tema: number | null;
  readonly aoEscolher: (ordem: number | null) => void;
}) {
  const id = useId();
  const itens = [
    { value: TUDO, label: "Todos os temas" },
    ...temas.map((t) => ({
      value: String(t.ordem),
      label: `${t.tema}${t.abertas ? ` (${t.abertas})` : t.naoLido ? " (ainda não lido)" : ""}`,
    })),
  ];
  return (
    <div className="flex flex-col gap-1 text-small">
      <label htmlFor={id} className="font-semibold">
        Tema
      </label>
      <Select
        items={itens}
        value={tema === null ? TUDO : String(tema)}
        onValueChange={(valor) => {
          if (valor !== null) aoEscolher(valor === TUDO ? null : Number(valor));
        }}
      >
        <SelectTrigger id={id}>
          <SelectValue />
        </SelectTrigger>
        <SelectPopup alignItemWithTrigger={false}>
          {itens.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectPopup>
      </Select>
    </div>
  );
}
