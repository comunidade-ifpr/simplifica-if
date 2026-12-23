/**
 * Os anexos escolhidos e ainda não enviados, comuns ao Início, ao formulário da tarefa e à conversa: o
 * arquivo do computador (pelo clipe, solto ou colado na caixa), que o servidor copia pelo caminho que o
 * processo principal liberou, e a imagem colada sem arquivo (uma captura de tela), que vai pelos bytes.
 * A imagem aparece em miniatura antes do envio.
 */
import { ANEXO_MAXIMO_BYTES, ehNomeDeImagem } from "@simplifica-if/contratos-app";
import { ImageIcon, PaperclipIcon, XIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "../components/ui/button.tsx";
import type { Api } from "../conexao/api.ts";
import { useApi } from "../contexto.tsx";
import { nomeDoArquivo } from "../lib/texto.ts";
import { ponteDesktop } from "../ponte-desktop.ts";

export type Anexo =
  | { readonly tipo: "arquivo"; readonly chave: string; readonly caminho: string }
  | ({ readonly tipo: "imagem"; readonly chave: string; readonly numero: number } & ImagemColada);

/** A imagem colada, com a miniatura já lida. */
interface ImagemColada {
  readonly imagem: File;
  readonly dataUrl: string;
}

/** Os arquivos soltos ou colados que não entraram; `falhou`, se por erro, e não pelo tipo ou tamanho. */
export interface Recusados {
  readonly nomes: ReadonlyArray<string>;
  readonly falhou: boolean;
}

const doArquivo = (caminho: string): Anexo => ({ tipo: "arquivo", chave: caminho, caminho });

export const nomeDoAnexo = (anexo: Anexo): string =>
  anexo.tipo === "arquivo"
    ? nomeDoArquivo(anexo.caminho)
    : `Imagem colada${anexo.numero === 1 ? "" : ` ${anexo.numero}`}`;

const somar = (atuais: ReadonlyArray<Anexo>, novos: ReadonlyArray<Anexo>): ReadonlyArray<Anexo> => [
  ...atuais,
  ...novos.filter((novo) => !atuais.some((atual) => atual.chave === novo.chave)),
];

/** Leva o anexo à pasta da tarefa. */
export async function anexarNaPasta(api: Api, pasta: string, anexo: Anexo): Promise<void> {
  if (anexo.tipo === "arquivo") {
    await api.chamar((cliente) => cliente["pasta.anexar"]({ pasta, arquivo: anexo.caminho }));
    return;
  }
  const bytes = new Uint8Array(await anexo.imagem.arrayBuffer());
  await api.chamar((cliente) => cliente["pasta.anexarImagem"]({ pasta, bytes }));
}

/** Põe a imagem colada na lista, com o número seguinte ao das que já estão nela. */
const comImagem = (atuais: ReadonlyArray<Anexo>, colada: ImagemColada): ReadonlyArray<Anexo> => {
  const numero = Math.max(0, ...atuais.map((atual) => (atual.tipo === "imagem" ? atual.numero : 0))) + 1;
  return [...atuais, { tipo: "imagem", chave: `colada ${numero}`, numero, ...colada }];
};

/** `undefined` para o que não é PNG nem JPEG ou é grande demais. */
async function lerImagemColada(imagem: File): Promise<ImagemColada | undefined> {
  if (!["image/png", "image/jpeg"].includes(imagem.type) || imagem.size > ANEXO_MAXIMO_BYTES) return undefined;
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const leitor = new FileReader();
    leitor.addEventListener("load", () => resolve(String(leitor.result)));
    leitor.addEventListener("error", () => reject(leitor.error ?? new Error("a imagem colada não foi lida")));
    leitor.readAsDataURL(imagem);
  });
  return { imagem, dataUrl };
}

const SEM_RECUSADOS: Recusados = { nomes: [], falhou: false };

/**
 * Os anexos da caixa, sem repetir, e os que o app recusou. `soltar` só existe no app (o caminho do arquivo
 * vem do preload); `colar` serve também ao navegador, só para a imagem sem arquivo.
 *
 * Soltar e colar terminam depois de o processo principal e a leitura da imagem responderem: quem envia pega
 * a lista por `prontos`, que os espera, e tira só o que enviou (`tirar`), porque outro anexo pode entrar no meio.
 */
export function useAnexos() {
  const lista = useRef<ReadonlyArray<Anexo>>([]);
  const entrando = useRef(new Set<Promise<void>>());
  const [anexos, setAnexos] = useState<ReadonlyArray<Anexo>>([]);
  const [recusados, setRecusados] = useState(SEM_RECUSADOS);
  const anexarSoltos = ponteDesktop()?.anexarSoltos;
  const trocar = (novos: ReadonlyArray<Anexo>) => {
    lista.current = novos;
    setAnexos(novos);
  };
  const mudar = (novos: ReadonlyArray<Anexo>) => {
    trocar(novos);
    setRecusados(SEM_RECUSADOS);
  };
  const receber = async (arquivos: ReadonlyArray<File>, colados: boolean) => {
    let falhou = false;
    const comFalha = () => {
      falhou = true;
      return undefined;
    };
    const liberados = (await anexarSoltos?.(arquivos).catch(comFalha)) ?? [];
    const lidos = await Promise.all(
      arquivos.map(
        async (arquivo, indice) =>
          liberados[indice] ?? (colados ? await lerImagemColada(arquivo).catch(comFalha) : undefined),
      ),
    );
    trocar(
      lidos.reduce<ReadonlyArray<Anexo>>((atuais, lido) => {
        if (lido === undefined) return atuais;
        return typeof lido === "string" ? somar(atuais, [doArquivo(lido)]) : comImagem(atuais, lido);
      }, lista.current),
    );
    const nomes = arquivos
      .filter((_, i) => lidos[i] === undefined)
      .map((arquivo) => arquivo.name || "arquivo sem nome");
    setRecusados({ nomes, falhou });
  };
  const entrar = (arquivos: ReadonlyArray<File>, colados: boolean) => {
    const entrada = receber(arquivos, colados).finally(() => entrando.current.delete(entrada));
    entrando.current.add(entrada);
  };
  return {
    anexos,
    mudar,
    recusados,
    soltar: anexarSoltos === undefined ? undefined : (arquivos: ReadonlyArray<File>) => entrar(arquivos, false),
    colar: (arquivos: ReadonlyArray<File>) => entrar(arquivos, true),
    /** Há anexo na caixa ou entrando nela. */
    tem: () => lista.current.length > 0 || entrando.current.size > 0,
    prontos: async () => {
      await Promise.all(entrando.current);
      return lista.current;
    },
    tirar: (enviados: ReadonlyArray<Anexo>) => mudar(lista.current.filter((anexo) => !enviados.includes(anexo))),
  };
}

/** A miniatura do anexo (data URL); `undefined` enquanto carrega e no que não é imagem. */
function useMiniatura(anexo: Anexo): string | undefined {
  const api = useApi();
  const [previa, setPrevia] = useState<string>();
  useEffect(() => {
    if (anexo.tipo === "imagem" || !ehNomeDeImagem(anexo.caminho)) return;
    let atual = true;
    api
      .chamar((cliente) => cliente["pasta.previaAnexo"]({ arquivo: anexo.caminho }))
      .then(
        (dataUrl) => atual && setPrevia(dataUrl ?? undefined),
        // Sem a miniatura, o anexo segue com o nome e o ícone.
        () => {},
      );
    return () => {
      atual = false;
    };
  }, [api, anexo]);
  return anexo.tipo === "imagem" ? anexo.dataUrl : previa;
}

function AnexoEscolhido({ anexo, aoTirar }: { readonly anexo: Anexo; readonly aoTirar: () => void }) {
  const miniatura = useMiniatura(anexo);
  const nome = nomeDoAnexo(anexo);
  const imagem = anexo.tipo === "imagem" || ehNomeDeImagem(anexo.caminho);
  return (
    <li
      className={
        imagem
          ? "flex max-w-full items-center gap-2 rounded-lg border border-border bg-muted p-1 pe-2 text-micro"
          : "flex max-w-full items-center gap-1 rounded-full border border-border bg-muted px-2 py-0.5 text-micro"
      }
    >
      {!imagem ? (
        <PaperclipIcon aria-hidden className="size-3 shrink-0" />
      ) : miniatura === undefined ? (
        <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-background">
          <ImageIcon aria-hidden className="size-4 text-muted-foreground" />
        </span>
      ) : (
        <img
          src={miniatura}
          alt={`Miniatura de ${nome}`}
          className="size-10 shrink-0 rounded-md bg-background object-cover"
        />
      )}
      <span className="min-w-0 truncate" title={nome}>
        {nome}
      </span>
      <button
        type="button"
        className="shrink-0 rounded-full p-0.5 hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        aria-label={`Tirar ${nome}`}
        onClick={aoTirar}
      >
        <XIcon className="size-3" />
      </button>
    </li>
  );
}

/**
 * O clipe de "Anexar arquivo" (só no app: o diálogo do sistema; o processo principal libera o arquivo
 * no servidor), um botão redondo só com o ícone, e a lista dos escolhidos, com "Tirar". Com `rotulo`
 * (o campo de arquivo do formulário da tarefa), o botão mostra o texto ao lado do clipe.
 */
export function Anexos({
  anexos,
  aoMudar,
  aceita,
  rotulo,
  recusados = SEM_RECUSADOS,
}: {
  readonly anexos: ReadonlyArray<Anexo>;
  readonly aoMudar: (anexos: ReadonlyArray<Anexo>) => void;
  readonly aceita?: ReadonlyArray<string> | undefined;
  readonly rotulo?: string | undefined;
  readonly recusados?: Recusados;
}) {
  const escolher = ponteDesktop()?.escolherAnexo;
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      {escolher === undefined ? (
        <span className="text-muted-foreground text-micro">Para anexar arquivos, use o app no computador.</span>
      ) : (
        <Button
          type="button"
          {...(rotulo === undefined
            ? ({
                variant: "ghost",
                size: "icon-sm-pill",
                className: "text-muted-foreground hover:text-foreground",
                "aria-label": "Anexar arquivo",
                title: "Anexar arquivo",
              } as const)
            : ({ variant: "outline", size: "sm" } as const))}
          onClick={async () => {
            const arquivo = await escolher(aceita);
            if (arquivo !== null) aoMudar(somar(anexos, [doArquivo(arquivo)]));
          }}
        >
          <PaperclipIcon aria-hidden />
          {rotulo}
        </Button>
      )}
      {anexos.length === 0 ? null : (
        <ul className="flex min-w-0 flex-wrap items-center gap-1.5" aria-label="Arquivos anexados">
          {anexos.map((anexo) => (
            <AnexoEscolhido
              key={anexo.chave}
              anexo={anexo}
              aoTirar={() => aoMudar(anexos.filter((outro) => outro !== anexo))}
            />
          ))}
        </ul>
      )}
      {recusados.nomes.length === 0 ? null : (
        <p role="status" className="text-muted-foreground text-small">
          {recusados.nomes.length === 1 ? "Não entrou" : "Não entraram"}: {recusados.nomes.join(", ")}.{" "}
          {recusados.falhou
            ? "Não foi possível ler agora. Tente de novo, com até 20 arquivos por vez."
            : `Anexe documentos (Word, PDF, texto, planilha, apresentação ou imagem) de até ${Math.round(ANEXO_MAXIMO_BYTES / 1024 / 1024)} MB, não pastas.`}
        </p>
      )}
    </div>
  );
}
