/**
 * A coluna de temas, à esquerda da lista: "Tudo", os temas locais ("Por seção do PPC") e, após um divisor,
 * "Cruzamentos" ("Cruzamentos entre seções"), cada um com o glifo da gravidade mais alta e quantas ficam por
 * fazer; ✓ no tema sem nada por fazer; "ainda não lido" no tema que ninguém leu ainda. No rodapé, "4 de 11
 * feitas" e a nota "Sobre esta revisão". Abaixo de 960 px (incluindo notebooks 1366×768 com o PPC aberto ao
 * lado), a coluna dá lugar a um seletor acima da lista (`SeletorTema`) com a mesma separação visual.
 */
import { CheckIcon, GitCompareArrowsIcon } from "lucide-react";
import { type ReactNode, useId } from "react";
import {
  Select,
  SelectGroup,
  SelectGroupLabel,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "../../components/ui/select.tsx";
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

function ItemTema({
  t,
  atual,
  zerou,
  aoEscolher,
}: {
  readonly t: TemaNavegacao;
  readonly atual: boolean;
  readonly zerou: boolean;
  readonly aoEscolher: () => void;
}) {
  return (
    <Item
      atual={atual}
      destaqueOk={zerou}
      aoEscolher={aoEscolher}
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
      {t.transversal ? (
        <span className={cn("inline-flex min-w-0 items-start gap-1.5", t.naoLido && "text-muted-foreground")}>
          <GitCompareArrowsIcon aria-hidden className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
          <span className="min-w-0">{t.tema}</span>
        </span>
      ) : (
        <span className={cn("min-w-0", t.naoLido && "text-muted-foreground")}>{t.tema}</span>
      )}
    </Item>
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
  const locais = temas.filter((t) => !t.transversal);
  const cruzamentos = temas.filter((t) => t.transversal);
  return (
    <nav aria-label="Temas" className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <ul className="flex flex-col gap-0.5">
          <Item atual={tema === null} aoEscolher={() => aoEscolher(null)} fim={abertas || null}>
            <span className="w-4 shrink-0" aria-hidden />
            Tudo
          </Item>
        </ul>
        {locais.length > 0 ? (
          <div className="flex flex-col gap-0.5">
            <p className="px-2 pt-1 font-medium text-micro text-muted-foreground">Por seção do PPC</p>
            <ul className="flex flex-col gap-0.5">
              {locais.map((t) => (
                <ItemTema
                  key={t.ordem}
                  t={t}
                  atual={tema === t.ordem}
                  zerou={temaRecemZerado === t.ordem}
                  aoEscolher={() => aoEscolher(t.ordem)}
                />
              ))}
            </ul>
          </div>
        ) : null}
        {cruzamentos.length > 0 ? (
          <div className="flex flex-col gap-0.5 border-border border-t pt-2">
            <p className="px-2 pb-0.5 font-medium text-micro text-muted-foreground">Cruzamentos</p>
            <ul className="flex flex-col gap-0.5">
              {cruzamentos.map((t) => (
                <ItemTema
                  key={t.ordem}
                  t={t}
                  atual={tema === t.ordem}
                  zerou={temaRecemZerado === t.ordem}
                  aoEscolher={() => aoEscolher(t.ordem)}
                />
              ))}
            </ul>
          </div>
        ) : null}
      </div>
      <div className="flex flex-col gap-3 border-border border-t pt-3">
        <ProgressoFeitas texto={feitas} feitas={contagemFeitas} total={contagemTotal} />
        {sobre}
      </div>
    </nav>
  );
}

/** O valor de "Todos os temas" no seletor (os temas são a ordem deles, em texto). */
const TUDO = "tudo";

const rotuloTema = (t: TemaNavegacao): string =>
  `${t.tema}${t.abertas ? ` (${t.abertas})` : t.naoLido ? " (ainda não lido)" : ""}`;

/**
 * O seletor de tema da tela estreita (abaixo de 960 px, também em notebooks 1366×768 com o PPC aberto ao
 * lado): o `Select` do app, separando visualmente "Por seção do PPC" de "Cruzamentos".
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
  const locais = temas.filter((t) => !t.transversal).map((t) => ({ value: String(t.ordem), label: rotuloTema(t) }));
  const cruzamentos = temas.filter((t) => t.transversal).map((t) => ({ value: String(t.ordem), label: rotuloTema(t) }));
  const itens = [{ value: TUDO, label: "Todos os temas" }, ...locais, ...cruzamentos];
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
          <SelectItem value={TUDO}>Todos os temas</SelectItem>
          {locais.length > 0 ? (
            <SelectGroup>
              <SelectGroupLabel>Por seção do PPC</SelectGroupLabel>
              {locais.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectGroup>
          ) : null}
          {cruzamentos.length > 0 ? (
            <>
              <div className="my-1 border-border border-t" role="separator" />
              <SelectGroup>
                <SelectGroupLabel>Cruzamentos</SelectGroupLabel>
                {cruzamentos.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    <span className="inline-flex items-center gap-1.5">
                      <GitCompareArrowsIcon aria-hidden className="size-3.5 shrink-0" />
                      <span>{item.label}</span>
                    </span>
                  </SelectItem>
                ))}
              </SelectGroup>
            </>
          ) : null}
        </SelectPopup>
      </Select>
    </div>
  );
}
