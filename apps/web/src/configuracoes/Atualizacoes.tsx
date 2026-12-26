/**
 * "Configurações › Atualizações" (M1.10): a seção `#atualizacoes` da tela de Configurações do Modo
 * Servidor (M1.9, `routes/configuracoes.tsx`).
 *
 * - **Base e skills** (servidor, `atualizacao.*`): versões em uso, o canal (só com mais de um publicado:
 *   `canaisPublicados`, na política), "Procurar agora", "Usar agora" (reinicia o servidor local, que troca a
 *   base na abertura; adiado enquanto há trabalho em andamento) e "Voltar para a versão anterior da base".
 * - **App** (desktop, `window.simplifica.atualizacaoApp`): a versão instalada, onde está a atualização e
 *   "Procurar agora". Ela baixa sozinha; reiniciar é pelo botão do cabeçalho. Segue o mesmo canal.
 */
import type { CanalAtualizacao, EstadoAtualizacao, ResultadoTroca } from "@simplifica-if/contratos-app";
import { ATUALIZACAO_FABRICA } from "@simplifica-if/motor/politica-atualizacao";
import { DownloadIcon, RefreshCwIcon, RotateCcwIcon } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { AvisoErro, DetalhesTecnicos } from "../components/AvisoErro.tsx";
import { Alert, AlertDescription } from "../components/ui/alert.tsx";
import { Button } from "../components/ui/button.tsx";
import { Spinner } from "../components/ui/spinner.tsx";
import { explicarErro, type MensagemErro } from "../conexao/erros.ts";
import { useAtualizacaoApp } from "../atualizacao-app/useAtualizacaoApp.ts";
import { useApi } from "../contexto.tsx";
import { ponteDesktop } from "../ponte-desktop.ts";
import {
  avisoSemConfirmacao,
  descreverAtualizacaoApp,
  descreverBase,
  descreverSituacao,
  textoConfirmarVolta,
  versaoComoData,
} from "./textos.ts";

/** Reinicia o servidor pelo desktop; no navegador (desenvolvimento), pede para reabrir o app. */
async function reiniciar(resultado: ResultadoTroca): Promise<string> {
  if (resultado.resultado !== "reiniciar") return resultado.mensagem;
  const ponte = ponteDesktop();
  if (ponte === undefined) return "Feche e abra o Simplifica IF de novo para trocar a base.";
  await ponte.reiniciarServidor();
  return resultado.mensagem;
}

/** A falha da procura vira o estado `erro`, que a seção mostra; aqui, só a da ponte (a janela que recarregou). */
const procurarApp = async (): Promise<void> => {
  await ponteDesktop()
    ?.atualizacaoApp.procurar()
    .catch(() => undefined);
};

function AtualizacaoDoApp() {
  const estado = useAtualizacaoApp();
  if (estado.fase === "desligada") return null;
  const detalhe = estado.fase === "erro" ? estado.detalhe : estado.fase === "pronta" ? estado.falha : null;
  return (
    <>
      {/* Baixando, a região não é viva: o leitor de tela leria cada ponto percentual. */}
      <p role={estado.fase === "baixando" ? undefined : "status"} className="text-muted-foreground text-sm">
        {descreverAtualizacaoApp(estado)}
      </p>
      <DetalhesTecnicos detalhe={detalhe ?? undefined} />
      {estado.fase === "em-dia" || estado.fase === "procurando" || detalhe !== null ? (
        <div>
          {/* `aria-disabled`, e não `disabled`: o botão guarda o foco enquanto procura. */}
          <Button
            size="sm"
            variant="outline"
            aria-disabled={estado.fase === "procurando"}
            onClick={() => (estado.fase === "procurando" ? undefined : void procurarApp())}
          >
            {estado.fase === "procurando" ? <Spinner aria-hidden /> : <RefreshCwIcon />} Procurar versão nova do app
          </Button>
        </div>
      ) : null}
    </>
  );
}

export function Atualizacoes() {
  const api = useApi();
  const [estado, setEstado] = useState<EstadoAtualizacao | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [erro, setErro] = useState<MensagemErro | null>(null);
  const [confirmandoVolta, setConfirmandoVolta] = useState(false);
  // A hora da abertura da seção, para o `avisoSemConfirmacao` (o render não lê o relógio).
  const [agora] = useState(() => Date.now());

  useEffect(() => {
    let ativo = true;
    api
      .chamar((cliente) => cliente["atualizacao.estado"]({}))
      .then((lido) => ativo && setEstado(lido))
      .catch((falha) => ativo && setErro(explicarErro(falha)));
    return () => {
      ativo = false;
    };
  }, [api]);

  const agir = useCallback(async (rotulo: string, acao: () => Promise<void>) => {
    setOcupado(rotulo);
    setErro(null);
    setAviso(null);
    try {
      await acao();
    } catch (falha) {
      setErro(explicarErro(falha));
    } finally {
      setOcupado(null);
    }
  }, []);

  const procurar = () =>
    agir("procurar", async () => setEstado(await api.chamar((cliente) => cliente["atualizacao.procurar"]({}))));
  const trocarCanal = (canal: CanalAtualizacao) =>
    agir("canal", async () => {
      setEstado(await api.chamar((cliente) => cliente["atualizacao.trocarCanal"]({ canal })));
      // O app segue o mesmo canal; sem esperar, que a procura pode baixar uma versão inteira.
      void procurarApp();
    });
  const aplicar = () =>
    agir("aplicar", async () =>
      setAviso(await reiniciar(await api.chamar((cliente) => cliente["atualizacao.aplicar"]({})))),
    );
  const voltar = () =>
    agir("voltar", async () => {
      setConfirmandoVolta(false);
      setAviso(await reiniciar(await api.chamar((cliente) => cliente["atualizacao.voltar"]({}))));
    });

  return (
    <section id="atualizacoes" aria-labelledby="titulo-atualizacoes" className="flex flex-col gap-5">
      <h2 id="titulo-atualizacoes" className="text-title">
        Atualizações
      </h2>
      {erro !== null ? <AvisoErro erro={erro} icone /> : null}
      {aviso !== null ? (
        <Alert variant="info">
          <AlertDescription>{aviso}</AlertDescription>
        </Alert>
      ) : null}

      <section aria-labelledby="titulo-base" className="flex flex-col gap-3">
        <h3 id="titulo-base" className="font-semibold">
          Base de conhecimento e tarefas
        </h3>
        {estado === null ? (
          <p role="status" className="flex items-center gap-2 text-muted-foreground text-sm">
            <Spinner /> Lendo o estado das atualizações…
          </p>
        ) : (
          <>
            <p className="text-sm">{descreverBase(estado)}</p>
            <p className="text-sm">
              Tarefas:{" "}
              {estado.skills === "empacotadas" ? "as que vieram com o app" : `de ${versaoComoData(estado.skills)}`}.
            </p>
            <p role="status" className="text-muted-foreground text-sm">
              {descreverSituacao(estado)}
            </p>
            {estado.situacao === "erro" ? <DetalhesTecnicos detalhe={estado.erro ?? undefined} /> : null}
            {estado.aviso !== null ? (
              <Alert variant="warning">
                <AlertDescription>{estado.aviso}</AlertDescription>
              </Alert>
            ) : null}
            {avisoSemConfirmacao(estado, agora) !== null ? (
              <Alert variant="warning">
                <AlertDescription>{avisoSemConfirmacao(estado, agora)}</AlertDescription>
              </Alert>
            ) : null}
            {ATUALIZACAO_FABRICA.canaisPublicados.length > 1 ? (
              <>
                <fieldset className="flex flex-wrap items-center gap-2" disabled={ocupado !== null}>
                  <legend className="mb-1 text-sm">Canal</legend>
                  {ATUALIZACAO_FABRICA.canaisPublicados.map((canal) => (
                    <Button
                      key={canal}
                      size="sm"
                      variant={estado.canal === canal ? "default" : "outline"}
                      aria-pressed={estado.canal === canal}
                      onClick={() => trocarCanal(canal)}
                    >
                      {canal === "beta" ? "Beta (piloto)" : "Estável"}
                    </Button>
                  ))}
                </fieldset>
                <p className="text-muted-foreground text-small">
                  Vale para a base, as tarefas e o app. O beta recebe as versões novas primeiro; o estável, depois de
                  alguns dias sem erro confirmado. Trocar para o estável não volta versões: as que estão em uso ficam
                  até sair uma estável mais nova.
                </p>
              </>
            ) : null}
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={ocupado !== null || estado.desligada !== null}
                onClick={procurar}
              >
                {ocupado === "procurar" ? <Spinner /> : <RefreshCwIcon />} Procurar agora
              </Button>
              {estado.pendente !== null || estado.skillsPendentes !== null ? (
                <Button size="sm" disabled={ocupado !== null} onClick={aplicar}>
                  <DownloadIcon /> Usar a versão nova agora
                </Button>
              ) : null}
              {estado.anterior !== null && !confirmandoVolta ? (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={ocupado !== null}
                  onClick={() => setConfirmandoVolta(true)}
                >
                  <RotateCcwIcon /> Voltar para a versão anterior da base ({versaoComoData(estado.anterior)})
                </Button>
              ) : null}
            </div>
            {estado.anterior === null && estado.base.origem === "baixada" ? (
              <p className="text-muted-foreground text-small">
                Não há versão anterior para onde voltar: ou a anterior é a de que você acabou de voltar, ou a troca já
                foi pedida. Uma versão mais nova da base aparece aqui quando sair.
              </p>
            ) : null}
            {confirmandoVolta && estado.anterior !== null ? (
              <Alert variant="warning" role="alertdialog" aria-label="Confirmar a volta da base">
                <AlertDescription>
                  <p>{textoConfirmarVolta(estado)}</p>
                  <div className="mt-2 flex gap-2">
                    <Button size="sm" disabled={ocupado !== null} onClick={voltar}>
                      Voltar para {versaoComoData(estado.anterior)}
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => setConfirmandoVolta(false)}>
                      Cancelar
                    </Button>
                  </div>
                </AlertDescription>
              </Alert>
            ) : null}
          </>
        )}
      </section>

      {estado === null ? null : (
        <section aria-labelledby="titulo-app" className="flex flex-col gap-2 border-border border-t pt-5">
          <h3 id="titulo-app" className="font-semibold">
            App
          </h3>
          <p className="text-sm">Simplifica IF {estado.versaoApp}</p>
          <AtualizacaoDoApp />
        </section>
      )}
    </section>
  );
}
