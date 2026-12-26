/**
 * A faixa da IA, enquanto a leitura não leu tudo: numa linha, quantos critérios faltam ler, o tempo
 * estimado e "Conferir com o Claude"; as opções (a IA, o escopo, quanto usa do plano e o modelo) ficam
 * num popover. O botão é secundário: a ação principal da tela é "Abrir PPC ao lado", no cabeçalho.
 * Durante a leitura, a faixa vira o andamento, com "Pausar"; pausada, diz por quê e oferece "Retomar"
 * e, com algum tema já lido, "Encerrar conferência por aqui"; se falhar, diz o que fazer. "Ver andamento"
 * abre, sob demanda, o painel bloco a bloco (a tela continua quieta). O fim fica na tela
 * (`ConclusaoIa`), não aqui.
 */
import type { Provider } from "@simplifica-if/contratos-app";
import type { EstadoRevisaoIa, ModoRevisaoIa } from "@simplifica-if/contratos-app/modulos/revisao-ppc";
import { Link } from "@tanstack/react-router";
import {
  ArrowRightIcon,
  CheckCircle2Icon,
  ChevronDownIcon,
  PauseIcon,
  PlayIcon,
  SlidersHorizontalIcon,
  XIcon,
} from "lucide-react";
import { useEffect, useState } from "react";
import { AvisoErro } from "../../components/AvisoErro.tsx";
import { MarcaIa } from "../../components/MarcaIa.tsx";
import { Button, buttonVariants } from "../../components/ui/button.tsx";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "../../components/ui/popover.tsx";
import { RadioCartao } from "../../components/ui/radio-cartao.tsx";
import { Segmented } from "../../components/ui/segmented.tsx";
import { Spinner } from "../../components/ui/spinner.tsx";
import { useRevisao } from "./contexto.ts";
import { BotaoConfiguracoes } from "../../configuracoes/abrir.tsx";
import { ponteDesktop } from "../../ponte-desktop.ts";
import { DESCRICOES } from "../../providers.ts";
import { cn } from "~/lib/utils";
import { providerEfetivoIa, semIaDisponivel } from "./ControleRevisao.ts";
import {
  blocosProntos,
  contagemTemas,
  type LinhaAndamento,
  linhasAndamento,
  progressoRevisaoIa,
  rodapeAndamento,
  textoAndamento,
  textoEstimativa,
  textoModelo,
  textoUso,
} from "./ia.ts";
import { useModelos } from "../../tarefas/modelos.ts";
import { plural } from "../../lib/texto.ts";

/** O nome curto da IA, o das frases ("Conferir com o ChatGPT"), como nas outras telas. */
export const nomeIa = (provider: Provider) => DESCRICOES[provider].curto;

function Caixa({
  children,
  rotulo,
  abaixo,
}: {
  readonly children: React.ReactNode;
  readonly rotulo: string;
  /** O que abre embaixo da faixa (o painel "Ver andamento"). */
  readonly abaixo?: React.ReactNode;
}) {
  return (
    <section aria-label={rotulo} className="flex flex-col gap-2 rounded-lg border border-border bg-card px-3 py-2">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4">{children}</div>
      {abaixo}
    </section>
  );
}

/** O relógio da tela, a cada segundo, só enquanto `ativo` (o painel aberto com algo lendo). */
function useAgora(ativo: boolean): number {
  const [agora, setAgora] = useState(() => Date.now());
  useEffect(() => {
    if (!ativo) return;
    const relogio = setInterval(() => setAgora(Date.now()), 1000);
    return () => clearInterval(relogio);
  }, [ativo]);
  return agora;
}

const MARCA: Readonly<Record<LinhaAndamento["situacao"], string>> = {
  pronto: "bg-grav-ok",
  lendo: "bg-primary animate-pulse motion-reduce:animate-none",
  pausado: "bg-grav-conferir",
  fila: "border border-grav-nao-lido",
};

const ROTULO_SITUACAO: Readonly<Record<LinhaAndamento["situacao"], string>> = {
  pronto: "Pronto",
  lendo: "Conferindo",
  pausado: "Parou aqui",
  fila: "Na fila",
};

/** O painel "Ver andamento": hierarquia clara por bloco (ativos em destaque, prontos clicáveis, fila agrupada). */
export function PainelAndamento({
  estado,
  aoIrAoTema,
}: {
  readonly estado: EstadoRevisaoIa;
  /** Filtra a lista pelo tema de um bloco pronto que encontrou pontos. */
  readonly aoIrAoTema?: (ordemTema: number) => void;
}) {
  const modelos = useModelos(estado.provider);
  const lendo = estado.blocos.some((b) => b.estado === "em_andamento");
  const agora = useAgora(lendo);
  const linhas = linhasAndamento(estado, agora);
  const [filaAberta, setFilaAberta] = useState(false);

  const visiveis = linhas.filter((l) => l.situacao !== "fila");
  const naFila = linhas.filter((l) => l.situacao === "fila");

  return (
    <div className="flex flex-col gap-3 border-border border-t pt-3">
      <ol aria-label="Andamento por tema" className="flex flex-col gap-1.5">
        {visiveis.map((l) => (
          <li
            key={l.id}
            className={cn(
              "flex flex-col gap-1.5 rounded-md px-2.5 py-2 text-small",
              l.situacao === "lendo" && "bg-muted/50 ring-1 ring-border/70",
              l.situacao === "pausado" && "bg-grav-conferir-fundo/40 ring-1 ring-grav-conferir/30",
            )}
          >
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
              <div className="flex min-w-0 items-center gap-2.5">
                {l.situacao === "pronto" ? (
                  <CheckCircle2Icon aria-hidden className="size-4 shrink-0 text-grav-ok-texto" />
                ) : (
                  <span aria-hidden className={cn("block size-2 shrink-0 rounded-full", MARCA[l.situacao])} />
                )}
                <span className="font-semibold">{l.titulo}</span>
                {l.situacao === "pronto" ? (
                  l.pendenciasEncontradas === 0 ? (
                    <span className="inline-flex items-center rounded-full bg-grav-ok/15 px-2 py-0.5 text-grav-ok-texto text-micro">
                      Tudo certo
                    </span>
                  ) : aoIrAoTema !== undefined && !l.transversal ? (
                    <button
                      type="button"
                      onClick={() => aoIrAoTema(l.ordemTema)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-grav-conferir-fundo px-2 py-0.5 text-grav-conferir-texto text-micro transition-opacity hover:opacity-80"
                    >
                      {plural(l.pendenciasEncontradas, "ponto encontrado", "pontos encontrados")}
                      <ArrowRightIcon aria-hidden className="size-3" />
                    </button>
                  ) : (
                    <span className="inline-flex items-center rounded-full bg-grav-conferir-fundo px-2 py-0.5 text-grav-conferir-texto text-micro">
                      {plural(l.pendenciasEncontradas, "ponto encontrado", "pontos encontrados")}
                    </span>
                  )
                ) : (
                  <span className="text-muted-foreground text-micro">
                    {l.etapaTexto || ROTULO_SITUACAO[l.situacao]}
                  </span>
                )}
              </div>
              {l.telemetria === "" ? null : (
                <span className="shrink-0 text-micro text-muted-foreground tabular-nums">{l.telemetria}</span>
              )}
            </div>
            {l.situacao === "lendo" || l.situacao === "pausado" ? (
              <ul
                aria-label={`Critérios de ${l.titulo}`}
                className="ml-1 flex flex-col gap-0.5 border-border border-l-2 pl-3 text-micro text-muted-foreground"
              >
                {l.criterios.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
            ) : null}
            {l.situacao === "pausado" && estado.motivo !== null ? (
              <span className="ml-4 text-grav-conferir-texto text-micro">{estado.motivo}</span>
            ) : null}
          </li>
        ))}
      </ol>
      {naFila.length > 0 ? (
        <div className="flex flex-col gap-1.5">
          <button
            type="button"
            aria-expanded={filaAberta}
            onClick={() => setFilaAberta((v) => !v)}
            className="inline-flex w-fit cursor-pointer items-center gap-1.5 px-2.5 text-micro text-muted-foreground transition-colors hover:text-foreground"
          >
            <ChevronDownIcon
              aria-hidden
              className={cn("size-3.5 transition-transform motion-reduce:transition-none", filaAberta && "rotate-180")}
            />
            {plural(naFila.length, "Mais 1 bloco na fila", `Mais ${naFila.length} blocos na fila`)}
          </button>
          {filaAberta ? (
            <ol aria-label="Blocos na fila" className="flex flex-col gap-1 px-2.5 opacity-75">
              {naFila.map((l) => (
                <li key={l.id} className="flex items-center gap-2.5 text-micro text-muted-foreground">
                  <span aria-hidden className={cn("block size-2 shrink-0 rounded-full", MARCA.fila)} />
                  <span>{l.titulo}</span>
                </li>
              ))}
            </ol>
          ) : null}
        </div>
      ) : null}
      <p className="px-2.5 text-micro text-muted-foreground">{rodapeAndamento(estado, modelos)}</p>
    </div>
  );
}

function BotaoAndamento({ aberto, aoAlternar }: { readonly aberto: boolean; readonly aoAlternar: () => void }) {
  return (
    <Button variant="ghost" size="sm" aria-expanded={aberto} onClick={aoAlternar}>
      Ver andamento
      <ChevronDownIcon className={cn("transition-transform motion-reduce:transition-none", aberto && "rotate-180")} />
    </Button>
  );
}

export function FaixaIa({ faltam }: { readonly faltam: number }) {
  const [revisaoEstado, revisao] = useRevisao();
  const ia = revisaoEstado.ia;
  const { estado } = ia;
  const provider = providerEfetivoIa(ia);
  const [andamento, setAndamento] = useState(false);
  const [estadoAnterior, setEstadoAnterior] = useState(estado);
  const [prontosConhecidos, setProntosConhecidos] = useState<ReadonlySet<string> | null>(() =>
    estado?.situacao === "em_andamento"
      ? new Set(estado.blocos.filter((b) => b.estado === "pronto").map((b) => b.id))
      : null,
  );
  const [descoberta, setDescoberta] = useState<{
    readonly id: string;
    readonly tema: string;
    readonly ordemTema: number;
    readonly transversal: boolean;
    readonly pontos: number;
  } | null>(null);

  // Detecta blocos que acabam de ficar prontos durante a leitura para mostrar uma pílula viva de descoberta.
  if (estadoAnterior !== estado) {
    setEstadoAnterior(estado);
    if (estado === undefined || estado.situacao !== "em_andamento") {
      if (prontosConhecidos !== null) setProntosConhecidos(null);
      if (descoberta !== null) setDescoberta(null);
    } else {
      const prontosAgora = estado.blocos.filter((b) => b.estado === "pronto");
      if (prontosConhecidos === null) {
        setProntosConhecidos(new Set(prontosAgora.map((b) => b.id)));
      } else {
        const novo = prontosAgora.find((b) => !prontosConhecidos.has(b.id));
        if (novo !== undefined) {
          setProntosConhecidos(new Set(prontosAgora.map((b) => b.id)));
          setDescoberta({
            id: novo.id,
            tema: novo.tipo === "transversal" ? "Critérios transversais" : novo.tema,
            ordemTema: novo.ordemTema,
            transversal: novo.tipo === "transversal",
            pontos: novo.pendenciasEncontradas,
          });
        }
      }
    }
  }

  const modelos = useModelos(estado?.provider ?? provider);
  const nome = nomeIa(estado?.provider ?? provider);
  const rotulo = "Conferência com IA";
  const faltamTexto = `${faltam === 1 ? "Falta" : "Faltam"} ${plural(faltam, "critério que pede", "critérios que pedem")} leitura.`;

  const irAoTema = (ordemTema: number) => {
    revisao.escolherTema(ordemTema);
  };

  const painel =
    andamento && estado !== undefined && estado.blocos.length > 0 ? (
      <PainelAndamento estado={estado} aoIrAoTema={irAoTema} />
    ) : null;
  const verAndamento = <BotaoAndamento aberto={andamento} aoAlternar={() => setAndamento((a) => !a)} />;

  if (estado?.situacao === "em_andamento" || estado?.situacao === "pausada") {
    const pausada = estado.situacao === "pausada";
    const podeEncerrar = pausada && blocosProntos(estado) > 0;
    const prog = progressoRevisaoIa(estado);
    // No limite da assinatura, as outras IAs prontas continuam a leitura (`docs/plans/multitarefa.md`, decisão 4).
    const outras = (ia.usaveis ?? []).filter((outra) => outra !== estado.provider);
    const barraProgresso = (
      <div className="flex flex-col gap-1.5">
        <div
          role="progressbar"
          aria-label="Progresso da conferência com IA"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={prog.percentual}
          className="h-1.5 w-full overflow-hidden rounded-full bg-muted"
        >
          <div
            className={cn(
              "h-full rounded-full transition-[width] duration-500 ease-out motion-reduce:transition-none",
              pausada ? "bg-grav-conferir" : "bg-primary anim-barra-viva",
            )}
            style={{ width: `${prog.percentual}%` }}
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-micro text-muted-foreground">
          <span className="tabular-nums">
            {prog.criteriosProntos} de {prog.criteriosTotal} critérios conferidos ({prog.percentual}%)
          </span>
          {!pausada && descoberta !== null ? (
            <span className="inline-flex items-center gap-1.5">
              {descoberta.pontos > 0 && !descoberta.transversal ? (
                <button
                  type="button"
                  onClick={() => irAoTema(descoberta.ordemTema)}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-grav-conferir-fundo px-2 py-0.5 text-grav-conferir-texto transition-opacity hover:opacity-80"
                >
                  {descoberta.tema}: {plural(descoberta.pontos, "ponto novo", "pontos novos")}
                  <ArrowRightIcon aria-hidden className="size-3" />
                </button>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full bg-grav-ok/15 px-2 py-0.5 text-grav-ok-texto">
                  <CheckCircle2Icon aria-hidden className="size-3" />
                  {descoberta.tema}:{" "}
                  {descoberta.pontos === 0 ? "tudo certo" : plural(descoberta.pontos, "ponto novo", "pontos novos")}
                </span>
              )}
            </span>
          ) : null}
        </div>
      </div>
    );
    return (
      <Caixa
        rotulo={rotulo}
        abaixo={
          <>
            {barraProgresso}
            {painel}
          </>
        }
      >
        <div className="flex min-w-0 flex-col gap-1">
          <p className="flex items-center gap-2 font-semibold text-body" role="status">
            {pausada ? (
              <MarcaIa provider={estado.provider} className="size-4 opacity-60" />
            ) : (
              <MarcaIa provider={estado.provider} className="size-4 anim-pulso-ia" />
            )}
            {pausada ? `Conferência pausada — ${contagemTemas(estado)}` : textoAndamento(estado)}
          </p>
          <p className="max-w-[68ch] text-muted-foreground text-small">
            {pausada
              ? // O motivo do limite já diz que o feito está guardado e quando retomar: aqui, só a outra IA.
                (estado.motivo ?? "Você pausou a conferência.") +
                (estado.limite && outras.length > 0
                  ? " Você também pode passar a conferência para outra IA, que lê só o que falta."
                  : "")
              : `O ${nome} está conferindo os temas, alguns ao mesmo tempo. Você pode trabalhar na lista enquanto isso.`}
          </p>
          <ErroDaLeitura />
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {verAndamento}
          {pausada && estado.limite
            ? outras.map((outra) => (
                <Button
                  key={outra}
                  variant="outline"
                  disabled={ia.ocupada}
                  onClick={() => void revisao.continuarIaCom(outra)}
                >
                  Continuar com {DESCRICOES[outra].curto}
                </Button>
              ))
            : null}
          {podeEncerrar ? (
            <Button variant="ghost" disabled={ia.ocupada} onClick={() => void revisao.cancelarIa()}>
              Encerrar conferência por aqui
            </Button>
          ) : null}
          {pausada ? (
            <Button variant="outline" disabled={ia.ocupada} onClick={() => void revisao.iniciarIa()}>
              <PlayIcon /> Retomar
            </Button>
          ) : (
            <Button variant="outline" disabled={ia.ocupada} onClick={() => void revisao.pausarIa()}>
              <PauseIcon /> Pausar
            </Button>
          )}
        </div>
      </Caixa>
    );
  }

  if (estado?.situacao === "falhou")
    return (
      <Caixa rotulo={rotulo} abaixo={painel}>
        <div className="flex min-w-0 flex-col gap-1">
          <p className="font-semibold text-body">A conferência com o {nome} não terminou.</p>
          <p className="max-w-[68ch] text-muted-foreground text-small">
            {estado.motivo ?? "A IA parou no meio."} O que já foi conferido fica guardado. Tente de novo; se o erro
            continuar, confira a IA em Configurações › Sua IA.
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {verAndamento}
          <Button variant="outline" onClick={() => void revisao.tentarDeNovoIa()}>
            Tentar de novo
          </Button>
        </div>
      </Caixa>
    );

  if (semIaDisponivel(ia))
    return (
      <Caixa rotulo={rotulo}>
        <p className="max-w-[68ch] text-small">
          {faltamTexto} Para conferi-los,{" "}
          {ia.paraAtualizar === undefined
            ? "conecte uma IA (Claude, ChatGPT ou Gemini) em Configurações › Sua IA."
            : `atualize o ${DESCRICOES[ia.paraAtualizar].programa}. Veja como em Configurações › Sua IA.`}
        </p>
        <BotaoConfiguracoes
          secao="ia"
          className={buttonVariants({ variant: "outline", size: "sm", className: "shrink-0" })}
        >
          Abrir Configurações
        </BotaoConfiguracoes>
      </Caixa>
    );

  if (ia.avisoPendente)
    return (
      <Caixa rotulo={rotulo}>
        <p className="max-w-[68ch] text-small">
          {faltamTexto} Antes de usar a IA, leia o aviso de uso nas boas-vindas.
        </p>
        <Link to="/boas-vindas" className={buttonVariants({ variant: "outline", size: "sm", className: "shrink-0" })}>
          Abrir as boas-vindas
        </Link>
      </Caixa>
    );

  const preparada = estado?.situacao === "preparada" ? estado : undefined;
  const calculando = ia.estimando || (preparada === undefined && ia.erro === undefined);
  return (
    <Caixa rotulo={rotulo}>
      <div className="flex min-w-0 flex-col gap-1">
        <p className="flex flex-wrap items-center gap-x-1.5 text-small">
          <span className="font-semibold">{faltamTexto}</span>
          {calculando ? (
            <span role="status" className="inline-flex items-center gap-1.5 text-muted-foreground">
              <Spinner className="size-3.5" /> Calculando o tempo…
            </span>
          ) : preparada === undefined ? null : (
            <span className="text-muted-foreground">
              {textoEstimativa(preparada.estimativa, ia.modo, nome, faltam)}
            </span>
          )}
        </p>
        <ErroDaLeitura />
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <Button
          variant="outline"
          size="sm"
          disabled={preparada === undefined || ia.estimando || ia.ocupada}
          onClick={() => void revisao.iniciarIa()}
        >
          {ia.ocupada ? <Spinner /> : <MarcaIa provider={estado?.provider ?? provider} />}
          Conferir com o {nome}
        </Button>
        <Opcoes
          faltam={faltam}
          uso={preparada === undefined || ia.estimando ? null : textoUso(preparada.estimativa)}
          modelo={preparada === undefined ? null : textoModelo(preparada.modelo, modelos, nome)}
        />
      </div>
    </Caixa>
  );
}

/** O erro da leitura e, quando o servidor pede o arquivo de novo, o botão para escolhê-lo. */
function ErroDaLeitura() {
  const [estado, revisao] = useRevisao();
  const erro = estado.ia.erro;
  if (erro === undefined) return null;
  const podeEscolher = estado.origemArquivoDeNovo === "ia" && ponteDesktop() !== undefined;
  return (
    <>
      <AvisoErro erro={erro} />
      {podeEscolher ? (
        <Button variant="outline" className="self-start" onClick={() => void revisao.escolherArquivoDeNovo()}>
          Escolher o arquivo de novo
        </Button>
      ) : null}
    </>
  );
}

function Opcoes({
  faltam,
  uso,
  modelo,
}: {
  readonly faltam: number;
  /** "Usa perto de 14 % do limite de 5 horas do plano Pro."; nulo enquanto calcula. */
  readonly uso: string | null;
  /** "Modelo: Sonnet 5.5, o mesmo em toda conferência com o Claude."; nulo antes da estimativa. */
  readonly modelo: string | null;
}) {
  const [estado, revisao] = useRevisao();
  const ia = estado.ia;
  const usaveis = ia.usaveis ?? [];
  const provider = providerEfetivoIa(ia);
  return (
    <Popover>
      <PopoverTrigger render={<Button variant="ghost" size="sm" />}>
        <SlidersHorizontalIcon /> Opções
      </PopoverTrigger>
      <PopoverContent className="flex w-[22rem] flex-col gap-5 p-5">
        <PopoverTitle className="text-heading">Opções da conferência</PopoverTitle>
        {usaveis.length > 1 ? (
          <div className="flex flex-col gap-2">
            <p className="font-medium text-muted-foreground text-micro">Com qual IA</p>
            <RadioCartao<Provider>
              rotuloAria="Com qual IA"
              valor={provider}
              aoMudar={(p) => revisao.escolherProvider(p)}
              opcoes={usaveis.map((p) => ({
                valor: p,
                titulo: nomeIa(p),
                icone: <MarcaIa provider={p} />,
              }))}
            />
          </div>
        ) : null}
        <div className="flex flex-col gap-2">
          <p className="font-medium text-muted-foreground text-micro">O que conferir</p>
          <Segmented<ModoRevisaoIa>
            cheio
            rotuloAria="O que conferir"
            valor={ia.modo}
            aoMudar={(modo) => revisao.escolherModo(modo)}
            opcoes={[
              { valor: "rapido", rotulo: "O que mais devolve PPC" },
              { valor: "completo", rotulo: faltam === 1 ? "O único que falta" : `Todos os ${faltam}` },
            ]}
          />
          <p className="text-muted-foreground text-small">
            {ia.modo === "rapido"
              ? "Os critérios que impedem o envio e os temas que a PROENS mais devolve."
              : faltam === 1
                ? "O critério que pede leitura."
                : `Os ${plural(faltam, "critério que pede", "critérios que pedem")} leitura.`}
          </p>
        </div>
        {uso === null && modelo === null ? null : (
          <div className="flex flex-col gap-1 border-border border-t pt-4">
            <p className="font-medium text-muted-foreground text-micro">Quanto usa</p>
            {uso === null ? null : <p className="text-small">{uso}</p>}
            {modelo === null ? null : <p className="text-muted-foreground text-small">{modelo}</p>}
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}

/** O fim da leitura, numa linha que a pessoa fecha: "O Claude leu 72 critérios e encontrou mais 5 pontos." */
export function ConclusaoIa({ texto, aoFechar }: { readonly texto: string; readonly aoFechar: () => void }) {
  return (
    <div role="status" className="flex items-center justify-between gap-3 border-border border-y py-2 text-body">
      <p>{texto}</p>
      <Button variant="ghost" size="icon-sm" aria-label="Fechar" title="Fechar" onClick={aoFechar}>
        <XIcon />
      </Button>
    </div>
  );
}
