/**
 * O cabeçalho do documento revisado: o nome do arquivo e o curso, "Abrir PPC ao lado" (ação principal, que
 * abre o texto convertido do PPC em Markdown no painel lateral com as marcações clicáveis), o botão das
 * conversas da revisão ("Conversar" ou o popover com as conversas) e o menu ⋯ com o resto: exportar relatório
 * em Markdown, importar nova versão do PPC nesta revisão, exportar discordâncias, revisar outro arquivo e
 * apagar esta revisão.
 */
import { BookOpenIcon, EllipsisIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "../../components/ui/button.tsx";
import { Menu, MenuItem, MenuPopup, MenuSeparator, MenuTrigger } from "../../components/ui/menu.tsx";

export interface AcoesDocumento {
  /** O texto do PPC no painel de leitura, desde o começo. */
  readonly aoAbrirAoLado: () => void;
  /** Baixa o relatório completo da revisão em Markdown. */
  readonly aoExportarRelatorio: () => void;
  /** "Importar nova versão do PPC…"; indefinido com a leitura com IA em andamento (espera a pausa). */
  readonly aoEnviarCorrigida: (() => void) | undefined;
  /** Só quando há discordância registrada contra a conferência automática. */
  readonly aoExportar: (() => void) | undefined;
  readonly aoRevisarOutro: () => void;
  readonly aoApagar: () => void;
}

export function CabecalhoDocumento({
  nome,
  curso,
  acoes,
  conversas,
}: {
  readonly nome: string;
  /** "Técnico em Agropecuária, subsequente"; nulo sem o curso no CNCT. */
  readonly curso: string | null;
  readonly acoes: AcoesDocumento;
  readonly conversas?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
      <div className="flex min-w-0 flex-col gap-0.5">
        <p className="break-words text-title">{nome}</p>
        {curso === null ? null : <p className="text-muted-foreground text-small">{curso}</p>}
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-1">
        <Button onClick={acoes.aoAbrirAoLado} title="Abrir o texto do PPC no painel ao lado">
          <BookOpenIcon /> Abrir PPC ao lado
        </Button>
        {conversas}
        <Menu>
          <MenuTrigger
            render={<Button variant="ghost" size="icon" aria-label="Mais ações do documento" title="Mais ações" />}
          >
            <EllipsisIcon />
          </MenuTrigger>
          <MenuPopup>
            <MenuItem onClick={acoes.aoExportarRelatorio}>Exportar relatório (.md)</MenuItem>
            <MenuItem disabled={acoes.aoEnviarCorrigida === undefined} onClick={acoes.aoEnviarCorrigida}>
              Importar nova versão do PPC…
              {acoes.aoEnviarCorrigida === undefined ? " (pause a conferência com IA antes)" : ""}
            </MenuItem>
            {acoes.aoExportar === undefined ? null : (
              <MenuItem onClick={acoes.aoExportar}>Exportar discordâncias</MenuItem>
            )}
            <MenuItem onClick={acoes.aoRevisarOutro}>Revisar outro arquivo</MenuItem>
            <MenuSeparator />
            <MenuItem onClick={acoes.aoApagar} className="text-destructive-foreground">
              Apagar esta revisão
            </MenuItem>
          </MenuPopup>
        </Menu>
      </div>
    </div>
  );
}
