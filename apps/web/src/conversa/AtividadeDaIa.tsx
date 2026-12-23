/**
 * O que a IA está fazendo, no fim da conversa: a Dupla IF (`DuplaIf.tsx`) com o estado em texto. Com o
 * personagem desligado em Configurações › Aparência, fica o texto, com o giro de sempre.
 *
 * A resposta que termina com a conversa na tela ganha um instante da figura "pronta", que depois sai; a
 * conversa reaberta não, porque aqui só conta o turno que se viu em andamento.
 */
import { useEffect, useState } from "react";
import { DuplaIf } from "../components/DuplaIf.tsx";
import { Spinner } from "../components/ui/spinner.tsx";
import { cn } from "../lib/utils.ts";
import { usePersonagemLigado } from "../personagem.ts";
import { type AtividadeDaIa as Atividade, terminouComResposta, textoDaAtividade } from "./atividade.ts";
import type { EstadoConversa } from "./estado.ts";
import { atividadeAVista, exibicaoInicial, exibir, soltar } from "./exibicao.ts";

/** Quanto a figura "pronta" fica, com a saída (`.dupla-if-saindo`, em `index.css`). */
const DURACAO_PRONTA = 1600;

/** O mínimo que cada passo fica à vista (`exibicao.ts`): dá para ler o nome da consulta. */
const DURACAO_PASSO = 1200;

function useAtividadeAVista(estado: EstadoConversa): Atividade | undefined {
  const [guardada, setGuardada] = useState(() => exibicaoInicial(estado));
  const exibicao = exibir(guardada, estado);
  if (exibicao !== guardada) setGuardada(exibicao);
  const { passo, preso } = exibicao;
  useEffect(() => {
    if (passo === undefined || !preso) return;
    const prazo = setTimeout(() => setGuardada(soltar), DURACAO_PASSO);
    return () => clearTimeout(prazo);
  }, [passo, preso]);
  return atividadeAVista(exibicao, estado);
}

/** Uma por conversa (`key`), montada depois da carga: o turno e as consultas vistos são os dela. */
export function AtividadeDaIa({ estado, estreita }: { readonly estado: EstadoConversa; readonly estreita: boolean }) {
  const personagem = usePersonagemLigado();
  const atividade = useAtividadeAVista(estado);
  const emTurno = atividade === undefined ? undefined : estado.turno;
  const [turnoVisto, setTurnoVisto] = useState(emTurno);
  const [pronta, setPronta] = useState(false);
  // O leitor de tela anuncia o que muda numa região que já está na página: a conversa que abre com o turno em
  // andamento (a primeira pergunta, feita no Início) a monta vazia.
  const [montada, setMontada] = useState(false);
  useEffect(() => {
    const quadro = requestAnimationFrame(() => setMontada(true));
    return () => cancelAnimationFrame(quadro);
  }, []);
  if (turnoVisto !== emTurno) {
    setTurnoVisto(emTurno);
    // O mesmo turno: a mensagem que o servidor recusou sai, e a resposta que sobra é a do turno anterior.
    setPronta(emTurno === undefined && turnoVisto === estado.turno && terminouComResposta(estado));
  }
  useEffect(() => {
    if (!pronta) return;
    const prazo = setTimeout(() => setPronta(false), DURACAO_PRONTA);
    return () => clearTimeout(prazo);
  }, [pronta]);

  const largura = estreita ? "w-14" : "w-19";
  return (
    <>
      {atividade !== undefined ? (
        // Fora do anúncio do `log`: o texto muda a cada consulta.
        <div aria-live="off" className="flex items-center gap-3 text-muted-foreground text-sm" data-atividade>
          {personagem ? (
            <DuplaIf estado={atividade.tipo} className={largura} />
          ) : atividade.tipo === "permissao" ? null : (
            <Spinner size="sm" aria-hidden role={undefined} />
          )}
          {/* Na altura do meio da placa: acima dela, o desenho tem o espaço das reticências e do chamado. */}
          <span className={cn("min-w-0 wrap-anywhere", personagem && "pt-3")}>{textoDaAtividade(atividade)}</span>
        </div>
      ) : pronta && personagem ? (
        <div className="dupla-if-saindo">
          <DuplaIf estado="pronta" className={largura} />
        </div>
      ) : null}
      {/* Um anúncio por turno: o pedido de permissão já se anuncia, no cartão dele. */}
      <span role="status" className="sr-only">
        {montada && atividade !== undefined ? "A IA está trabalhando na resposta." : ""}
      </span>
    </>
  );
}
