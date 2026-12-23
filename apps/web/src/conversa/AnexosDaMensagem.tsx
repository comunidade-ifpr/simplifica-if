/**
 * Os anexos que foram com uma mensagem, abaixo dela: a imagem em miniatura, que abre ampliada, e o
 * documento em cartão, que abre no programa padrão. A pasta da tarefa é a fonte (`pasta.verAnexo`): a
 * conversa gravada só guarda os nomes, e o arquivo trocado aparece na versão atual.
 *
 * O tamanho de cada um sai do nome, antes de o servidor responder: a lista de mensagens não salta quando a
 * imagem chega nem quando ela não pode ser mostrada.
 */
import { type AnexoDaConversa, ehNomeDeImagem } from "@simplifica-if/contratos-app";
import { FileIcon, FileXIcon, ImageIcon, ImageOffIcon } from "lucide-react";
import { type ReactNode, useCallback, useEffect, useId, useState } from "react";
import { VisualizadorImagem } from "../components/VisualizadorImagem.tsx";
import { Spinner } from "../components/ui/spinner.tsx";
import { useApi, useEstadoConversa } from "../contexto.tsx";
import { tamanhoArquivo } from "../lib/formato.ts";
import { cn } from "../lib/utils.ts";
import { ponteDesktop } from "../ponte-desktop.ts";
import { naoAbriu } from "../tarefas/textos.ts";
import { useControleDaVista } from "./controleDaVista.ts";

const FORA_DA_PASTA = "Não está mais na pasta";
const NAO_LIDO = "Não foi possível mostrar. Tente de novo";

const cartao = "flex max-w-full overflow-hidden rounded-xl border border-border bg-card text-left text-card-foreground";
const clicavel =
  "cursor-pointer transition-colors hover:border-ring/45 hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const formaImagem = "h-28 w-40";
const formaDocumento = "min-h-12 w-60 items-center gap-2.5 px-3 py-1.5";

/** "PDF", de "Parecer.pdf"; vazio sem extensão. */
const formato = (nome: string) => /\.([^.]+)$/.exec(nome)?.[1]?.toUpperCase() ?? "";

/** O cartão do arquivo: um botão, se há o que abrir. */
function Cartao({
  nome,
  detalhe,
  icone,
  aoAbrir,
  acao = "Abrir",
}: {
  readonly nome: string;
  readonly detalhe: string;
  readonly icone: ReactNode;
  readonly aoAbrir?: (() => void) | undefined;
  /** O que o clique faz, no nome acessível. */
  readonly acao?: string;
}) {
  const idDetalhe = useId();
  const imagem = ehNomeDeImagem(nome);
  const forma = imagem
    ? cn(formaImagem, "flex-col items-center justify-center gap-0.5 p-2 text-center")
    : formaDocumento;
  const conteudo = (
    <>
      <span className="shrink-0 text-muted-foreground [&_svg]:size-5">{icone}</span>
      <span className="flex min-w-0 max-w-full flex-col">
        <span className="truncate font-medium text-small" title={nome}>
          {nome}
        </span>
        <span id={idDetalhe} className="text-muted-foreground text-micro">
          {detalhe}
        </span>
      </span>
    </>
  );
  return aoAbrir === undefined ? (
    <div className={cn(cartao, forma)}>{conteudo}</div>
  ) : (
    <button
      type="button"
      className={cn(cartao, forma, clicavel)}
      aria-label={`${acao} ${nome}`}
      aria-describedby={idDetalhe}
      onClick={aoAbrir}
    >
      {conteudo}
    </button>
  );
}

function AnexoDaMensagem({
  sessao,
  nome,
  aoFalhar,
}: {
  readonly sessao: string;
  readonly nome: string;
  readonly aoFalhar: (texto: string | undefined) => void;
}) {
  const api = useApi();
  const [anexo, setAnexo] = useState<AnexoDaConversa | "erro">();
  // Os bytes têm a assinatura de uma imagem, mas o navegador não a decodificou (arquivo truncado).
  const [quebrada, setQuebrada] = useState(false);
  const ler = useCallback(
    () => api.chamar((cliente) => cliente["pasta.verAnexo"]({ sessao, nome })).catch(() => "erro" as const),
    [api, sessao, nome],
  );
  useEffect(() => {
    let atual = true;
    void ler().then((resposta) => atual && setAnexo(resposta));
    return () => {
      atual = false;
    };
  }, [ler]);

  const icone = ehNomeDeImagem(nome) ? <ImageIcon aria-hidden /> : <FileIcon aria-hidden />;
  if (anexo === undefined) return <Cartao nome={nome} detalhe="Carregando…" icone={<Spinner tone="muted" />} />;
  if (anexo === "erro")
    return (
      <Cartao
        nome={nome}
        detalhe={NAO_LIDO}
        icone={icone}
        acao="Tentar de novo:"
        aoAbrir={() => {
          setAnexo(undefined);
          void ler().then(setAnexo);
        }}
      />
    );
  if (anexo._tag === "Ausente") return <Cartao nome={nome} detalhe={FORA_DA_PASTA} icone={<FileXIcon aria-hidden />} />;
  if (anexo._tag === "Imagem" && !quebrada)
    return (
      <VisualizadorImagem nome={nome} caminho={anexo.caminho} dataUrl={anexo.dataUrl}>
        <button type="button" className={cn(cartao, formaImagem, clicavel)} aria-label={`Ampliar ${nome}`} title={nome}>
          <img src={anexo.dataUrl} alt="" className="size-full object-cover" onError={() => setQuebrada(true)} />
        </button>
      </VisualizadorImagem>
    );
  const abrir = ponteDesktop()?.abrirArquivoTarefa;
  const semPrevia = anexo._tag === "Imagem" ? "Não é PNG nem JPEG válido" : anexo.semPrevia;
  return (
    <Cartao
      nome={nome}
      detalhe={semPrevia ?? [formato(nome), tamanhoArquivo(anexo.tamanho)].filter((parte) => parte !== "").join(" · ")}
      icone={semPrevia === undefined ? icone : <ImageOffIcon aria-hidden />}
      aoAbrir={
        abrir === undefined
          ? undefined
          : () => {
              aoFalhar(undefined);
              abrir(anexo.caminho).catch(() => aoFalhar(naoAbriu(nome)));
            }
      }
    />
  );
}

export function AnexosDaMensagem({ nomes }: { readonly nomes: ReadonlyArray<string> }) {
  const { sessao } = useEstadoConversa(useControleDaVista());
  // A `key`: as chaves dos itens se repetem entre conversas, e o estado de uma não pode ficar na outra.
  return sessao === undefined ? null : <ListaDeAnexos key={sessao} sessao={sessao} nomes={nomes} />;
}

function ListaDeAnexos({ sessao, nomes }: { readonly sessao: string; readonly nomes: ReadonlyArray<string> }) {
  const [falha, setFalha] = useState<string>();
  return (
    <>
      <ul className="flex max-w-full flex-wrap justify-end gap-2" aria-label="Anexos">
        {nomes.map((nome) => (
          <li key={nome} className="max-w-full">
            <AnexoDaMensagem sessao={sessao} nome={nome} aoFalhar={setFalha} />
          </li>
        ))}
      </ul>
      {falha === undefined ? null : (
        <p role="alert" className="text-right text-destructive text-micro">
          {falha}
        </p>
      )}
    </>
  );
}
