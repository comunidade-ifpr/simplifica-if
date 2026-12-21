/**
 * Atribuição de quem escreveu e mantém uma tarefa: chips com bolinha de iniciais (estilo Notion) e um
 * popover com o mini cartão do contribuidor (nome completo, papel na tarefa, descrição profissional/lotação
 * e e-mail institucional clicável/copiável).
 */
import type { ContribuidorTarefa, ResumoTarefa } from "@simplifica-if/contratos-app";
import { CheckIcon, CopyIcon, MailIcon } from "lucide-react";
import { useEffect, useState } from "react";
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverTitle,
  PopoverTrigger,
} from "../components/ui/popover.tsx";
import { cn } from "../lib/utils.ts";
import { ponteDesktop } from "../ponte-desktop.ts";

const PARTICULAS = new Set(["de", "da", "do", "das", "dos", "e"]);

/** Até duas iniciais do nome ("Gustavo Rahal" → "GR", "DENTEC/PROENS" → "DP", "PROENS" → "PR"). */
export function iniciaisDe(nome: string): string {
  const palavras = nome
    .trim()
    .split(/[\s/]+/)
    .filter((parte) => parte.length > 0);
  const significativas = palavras.filter((parte) => !PARTICULAS.has(parte.toLowerCase()));
  const base = significativas.length > 0 ? significativas : palavras;
  if (base.length === 0) return "?";
  if (base.length === 1) return base[0]!.slice(0, 2).toUpperCase();
  return `${base[0]![0] ?? ""}${base[base.length - 1]![0] ?? ""}`.toUpperCase();
}

const CORES_AVATAR = [
  "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-200",
  "bg-sky-100 text-sky-800 dark:bg-sky-950/80 dark:text-sky-200",
  "bg-amber-100 text-amber-800 dark:bg-amber-950/80 dark:text-amber-200",
  "bg-violet-100 text-violet-800 dark:bg-violet-950/80 dark:text-violet-200",
  "bg-rose-100 text-rose-800 dark:bg-rose-950/80 dark:text-rose-200",
  "bg-teal-100 text-teal-800 dark:bg-teal-950/80 dark:text-teal-200",
] as const;

function corDoAvatar(chave: string): string {
  let soma = 0;
  for (let i = 0; i < chave.length; i += 1) soma = (soma * 31 + chave.charCodeAt(i)) >>> 0;
  return CORES_AVATAR[soma % CORES_AVATAR.length]!;
}

type Papel = "autoria" | "mantenedor" | "ambos";

const DESCRICAO_PAPEL: Readonly<Record<Papel, string>> = {
  ambos: "Escreveu e mantém esta tarefa",
  autoria: "Escreveu esta tarefa",
  mantenedor: "Mantém esta tarefa",
};

function AvatarIniciais({
  contribuidor,
  tamanho = "sm",
}: {
  readonly contribuidor: Pick<ContribuidorTarefa, "id" | "nome">;
  readonly tamanho?: "sm" | "md";
}) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex shrink-0 select-none items-center justify-center rounded-full font-semibold tracking-tight",
        corDoAvatar(contribuidor.id),
        tamanho === "sm" ? "size-5 text-[10px]" : "size-9 text-small",
      )}
    >
      {iniciaisDe(contribuidor.nome)}
    </span>
  );
}

/** Um contribuidor em formato de chip clicável que abre o mini cartão em Popover. */
export function ChipContribuidor({
  contribuidor,
  papel,
}: {
  readonly contribuidor: ContribuidorTarefa;
  readonly papel: Papel;
}) {
  const [copiado, setCopiado] = useState(false);
  useEffect(() => {
    if (!copiado) return;
    const temporizador = window.setTimeout(() => setCopiado(false), 2000);
    return () => window.clearTimeout(temporizador);
  }, [copiado]);

  const abrirEmail = (evento: React.MouseEvent<HTMLAnchorElement>, email: string) => {
    const abrirExterno = ponteDesktop()?.abrirExterno;
    if (abrirExterno === undefined || evento.defaultPrevented || evento.button !== 0) return;
    evento.preventDefault();
    void abrirExterno(`mailto:${email}`).catch(() => undefined);
  };

  const copiarEmail = async (email: string) => {
    try {
      await navigator.clipboard.writeText(email);
      setCopiado(true);
    } catch {
      // Sem permissão de área de transferência: o link mailto continua disponível.
    }
  };

  return (
    <Popover>
      <PopoverTrigger
        type="button"
        data-contribuidor={contribuidor.id}
        className="pointer-events-auto inline-flex max-w-full cursor-pointer items-center gap-1.5 rounded-full border border-border/70 bg-muted/50 py-0.5 ps-0.5 pe-2 text-foreground/90 text-micro transition-colors hover:border-input hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <AvatarIniciais contribuidor={contribuidor} tamanho="sm" />
        <span className="truncate font-medium">{contribuidor.nome}</span>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 p-3.5" data-cartao-contribuidor={contribuidor.id}>
        <div className="flex items-start gap-3">
          <AvatarIniciais contribuidor={contribuidor} tamanho="md" />
          <div className="min-w-0">
            <PopoverTitle className="font-semibold text-body leading-snug">{contribuidor.nome}</PopoverTitle>
            <p className="text-micro text-muted-foreground">{DESCRICAO_PAPEL[papel]}</p>
          </div>
        </div>
        <PopoverDescription className="mt-2.5 text-muted-foreground text-small">
          {contribuidor.descricao}
        </PopoverDescription>
        {contribuidor.email === undefined ? null : (
          <div className="mt-3 flex items-center justify-between gap-2 border-border border-t pt-2.5 text-micro">
            <a
              href={`mailto:${contribuidor.email}`}
              onClick={(evento) => abrirEmail(evento, contribuidor.email!)}
              className="link-grifo inline-flex min-w-0 items-center gap-1.5 truncate text-muted-foreground hover:text-foreground"
            >
              <MailIcon aria-hidden className="size-3.5 shrink-0" />
              <span className="truncate">{contribuidor.email}</span>
            </a>
            <button
              type="button"
              onClick={() => void copiarEmail(contribuidor.email!)}
              aria-label={copiado ? `E-mail de ${contribuidor.nome} copiado` : `Copiar e-mail de ${contribuidor.nome}`}
              className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-md px-1.5 py-0.5 text-micro text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {copiado ? (
                <>
                  <CheckIcon aria-hidden className="size-3" /> Copiado
                </>
              ) : (
                <>
                  <CopyIcon aria-hidden className="size-3" /> Copiar
                </>
              )}
            </button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}

/**
 * Faixa de atribuição de uma tarefa (no cartão do catálogo e na página da tarefa): mostra autoria e
 * mantenedor sem repetir o chip quando a mesma pessoa ocupa os dois papéis.
 */
export function CreditosDaTarefa({
  tarefa,
  className,
}: {
  readonly tarefa: Pick<ResumoTarefa, "mantenedor" | "autoria">;
  readonly className?: string;
}) {
  const { mantenedor, autoria } = tarefa;
  const mantenedorEhAutor = autoria.some((autor) => autor.id === mantenedor.id);

  if (autoria.length === 0) {
    return (
      <div
        className={cn("flex flex-wrap items-center gap-x-1.5 gap-y-1 text-micro text-muted-foreground", className)}
        data-mantenedor
      >
        <span>Mantida por</span>
        <ChipContribuidor contribuidor={mantenedor} papel="mantenedor" />
      </div>
    );
  }

  if (autoria.length === 1 && mantenedorEhAutor) {
    return (
      <div
        className={cn("flex flex-wrap items-center gap-x-1.5 gap-y-1 text-micro text-muted-foreground", className)}
        data-mantenedor
      >
        <span>Escrita e mantida por</span>
        <ChipContribuidor contribuidor={mantenedor} papel="ambos" />
      </div>
    );
  }

  return (
    <div
      className={cn("flex flex-wrap items-center gap-x-2 gap-y-1 text-micro text-muted-foreground", className)}
      data-mantenedor
    >
      <span className="inline-flex flex-wrap items-center gap-1.5">
        <span>Autoria</span>
        {autoria.map((autor) => (
          <ChipContribuidor
            key={autor.id}
            contribuidor={autor}
            papel={autor.id === mantenedor.id ? "ambos" : "autoria"}
          />
        ))}
      </span>
      <span className="inline-flex flex-wrap items-center gap-1.5">
        <span>Mantida por</span>
        <ChipContribuidor contribuidor={mantenedor} papel={mantenedorEhAutor ? "ambos" : "mantenedor"} />
      </span>
    </div>
  );
}
