/** Os itens do módulo em "Continuar de onde parou", no Início (`routes/index.tsx`, arquivo de composição). */
import type { ListaPendencias } from "@simplifica-if/contratos-app/modulos/revisao-ppc";
import { Link } from "@tanstack/react-router";
import { FileSearchIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { useApi, useEstadoConexao } from "../../contexto.tsx";
import { nomeDoArquivo } from "../../lib/texto.ts";

/** Quantas revisões o Início lembra. */
const QUANTAS = 3;

/** As revisões de PPC mais recentes (`revisaoPpc.listas` vem da mais recente para a mais antiga). */
export function UltimasRevisoes() {
  const api = useApi();
  const conectado = useEstadoConexao().fase === "conectada";
  const [listas, setListas] = useState<ReadonlyArray<ListaPendencias>>([]);
  useEffect(() => {
    if (!conectado) return;
    let vale = true;
    api
      .chamar((cliente) => cliente["revisaoPpc.listas"]({}))
      .then(
        (todas) => vale && setListas(todas.slice(0, QUANTAS)),
        () => undefined,
      );
    return () => {
      vale = false;
    };
  }, [api, conectado]);
  if (listas.length === 0) return null;
  return (
    <ul className="flex flex-col">
      {listas.map((lista) => (
        <li key={lista.id}>
          <Link
            to="/revisao-ppc"
            search={{ id: lista.id }}
            // Um item de "Continuar de onde parou" (`continuidade/ContinuarDeOndeParou.tsx`).
            data-continuar
            className="-mx-2 flex items-center gap-1.5 rounded-md px-2 py-1.5 font-medium text-sm hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <FileSearchIcon className="size-3.5 shrink-0 text-muted-foreground" />
            <span className="truncate">
              Revisão do PPC: <span data-conteudo>{nomeDoArquivo(lista.arquivoOriginal)}</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
