/**
 * Uma pendência da lista, numa linha que abre e fecha (uma aberta por vez). Recolhida: a gravidade
 * (glifo e palavra), o título da pendência em até duas linhas e onde ela está no documento (uma seção nas
 * locais, ou as seções relacionadas `A ↔ B` nos cruzamentos transversais), com "Novo" ou "Retirado" quando
 * couber. Aberta: o código do critério, que abre a ficha dele no painel ("formacao-pedagogica-docente · O que este critério
 * confere"), a explicação, o que falta, o que fazer, o(s) trecho(s) do PPC (um trecho nas locais ou os
 * "Pontos comparados no PPC" nos cruzamentos, com "Ver no PPC" e "Copiar trecho" em cada ponta), o que a IA
 * não viu, as fontes pelo nome e as ações: "Feito" (ou "Desfazer"), "Reconferir com a IA" (quando marcada
 * como feita, para pendências da IA), "Sugerir texto" (nas locais ou transversais de uma seção), "Conversar
 * sobre esta pendência" e, no ⋯, "Discordar", "Reconferir com a IA", "Reconferir com arquivo novo…" e
 * "Detalhes".
 *
 * Cada ação com IA pede confirmação; a sugestão nunca é aplicada ao documento.
 * As ações (`sugerir`, `contestar`, `revisarDeNovo`, `marcar`) passam pelo `ControleRevisao`.
 */
import type { ModeloProvider, Provider } from "@simplifica-if/contratos-app";
import type { EvidenciaRevisao, PendenciaViva, SugestaoTexto } from "@simplifica-if/contratos-app/modulos/revisao-ppc";
import {
  CheckIcon,
  ClipboardCopyIcon,
  EllipsisIcon,
  FileSearchIcon,
  GitCompareArrowsIcon,
  MessageSquareIcon,
  SparklesIcon,
  Undo2Icon,
} from "lucide-react";
import { type FormEvent, type MouseEvent, type ReactNode, useState } from "react";
import { AvisoErro } from "../../components/AvisoErro.tsx";
import { MarcaIa } from "../../components/MarcaIa.tsx";
import { Badge } from "../../components/ui/badge.tsx";
import { Button } from "../../components/ui/button.tsx";
import { Input } from "../../components/ui/input.tsx";
import { LinhaExpansivel } from "../../components/ui/linha-expansivel.tsx";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../../components/ui/menu.tsx";
import { Spinner } from "../../components/ui/spinner.tsx";
import { Textarea } from "../../components/ui/textarea.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "../../components/ui/tooltip.tsx";
import { useApp } from "../../contexto.tsx";
import { dataCurta } from "../../lib/formato.ts";
import { type AoAbrirLink, ondeDoClique } from "../../painel/abrirLink.ts";
import { juntarPedidos, pedidoDoLer } from "../../painel/conversar.ts";
import { ponteDesktop } from "../../ponte-desktop.ts";
import { cn } from "~/lib/utils";
import { useRevisao } from "./contexto.ts";
import { providerDaRevisao } from "./ControleRevisao.ts";
import { ehLinkDaRevisao, pedidoDaRevisao } from "./conversa.ts";
import { nomeIa } from "./FaixaIa.tsx";
import { IndicadorGravidade } from "./IndicadorGravidade.tsx";
import { gravidadeDe, idAncoraEvidencia, linkDoCriterio, localizacao, temFichaDeCriterio } from "./lista.ts";
import { textoJulgadaPor } from "./relatorio.ts";

type Painel = "nenhum" | "sugerir" | "discordar" | "reconferir" | "reconferirIa" | "detalhes";

export const FILETE = { corrigir: "border-grav-corrigir", conferir: "border-grav-conferir" } as const;

export function LinhaPendencia({
  id,
  viva,
  modelosPorProvider,
  aoAbrirLink,
  linkPpc,
}: {
  readonly id: string;
  readonly viva: PendenciaViva;
  /** Modelos já carregados por provider (no nível da lista), para resolver IDs técnicos sem repetir hooks por linha. */
  readonly modelosPorProvider?: Partial<Readonly<Record<Provider, ReadonlyArray<ModeloProvider>>>>;
  readonly aoAbrirLink: AoAbrirLink;
  /** O link base do PPC revisado (`ifpr://revisao-ppc/<lista>/<versão>`, sem `#`), para montar as âncoras. */
  readonly linkPpc: string;
}) {
  const [estado, revisao] = useRevisao();
  const app = useApp();
  const p = viva.pendencia;
  const gravidade = gravidadeDe(p);
  const transversal = p.escopo === "transversal";
  const feita = viva.situacao === "resolvida";
  const retirada = viva.situacao === "contestada_aceita";
  const onde = localizacao(p);
  const faltas = p.faltas.map((falta) => falta.trim()).filter(Boolean);
  const naoVisto = p.naoVisto.map((parte) => parte.trim()).filter(Boolean);
  const [painelEscolhido, setPainel] = useState<Painel>("nenhum");

  const aberta = estado.aberta === viva.chave;
  const nova = estado.novas.has(viva.chave);
  const podeReconferirComIa = p.origem === "ia" && viva.aceitaIa;
  const reconferirFeitaComIa = podeReconferirComIa && feita && viva.resolvidaPor === "pessoa";
  const secoesDistintas = new Set(p.evidencias.map((e) => e.secao?.trim()).filter(Boolean));
  const bloquearSugestaoUnica = transversal && p.evidencias.length >= 2 && secoesDistintas.size >= 2;
  const marcando = estado.marcando === viva.chave;
  const ocupada = estado.acaoPendencia === viva.chave;
  const erro = estado.erroPendencia?.chave === viva.chave ? estado.erroPendencia.erro : undefined;
  const pedeArquivo =
    typeof estado.origemArquivoDeNovo === "object" &&
    estado.origemArquivoDeNovo.pendencia === viva.chave &&
    ponteDesktop() !== undefined;
  const provider = providerDaRevisao(estado);
  const modelosJulgadora = viva.julgadaPor === null ? [] : (modelosPorProvider?.[viva.julgadaPor] ?? []);
  const rotuloJulgadaPor =
    viva.julgadaPor === null ? null : textoJulgadaPor(viva.julgadaPor, viva.julgadaModelo, modelosJulgadora);

  // Fechada a linha, os painéis abertos nela fecham também.
  const painel = aberta ? painelEscolhido : "nenhum";
  const linkCriterio =
    estado.lista === undefined || !temFichaDeCriterio(p.ficha) ? null : linkDoCriterio(estado.lista.id, p.ficha);
  const linkDaAncora = (ancoraId: string) => `${linkPpc}#${ancoraId}`;
  const ancoraPrincipal =
    p.evidencias.length > 0 ? idAncoraEvidencia(viva.chave, 0, p.evidencias.length, p.escopo) : `p-${viva.chave}`;

  const fecharPainel = () => {
    setPainel("nenhum");
    revisao.limparErroPendencia(viva.chave);
  };

  const rodar = (acao: Promise<boolean>) => {
    void acao.then((ok) => {
      if (ok) setPainel("nenhum");
    });
  };

  const cabecalho = (
    <div className={cn("flex items-start gap-3", (feita || retirada) && "opacity-60")}>
      <span className="w-[5.5rem] shrink-0 pt-0.5">
        <IndicadorGravidade gravidade={gravidade} apagado={feita || retirada} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span
          className={cn("font-medium text-heading", aberta ? "" : "line-clamp-2", feita && "line-through decoration-1")}
        >
          {p.titulo}
        </span>
        <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-muted-foreground text-small">
          {transversal ? (
            <span className="inline-flex items-center gap-1 rounded-sm bg-muted px-1.5 py-px text-micro text-muted-foreground">
              <GitCompareArrowsIcon aria-hidden className="size-3 shrink-0" />
              Cruzamento
            </span>
          ) : null}
          {onde === null ? null : <span>{onde}</span>}
          {viva.julgadaPor === null || rotuloJulgadaPor === null ? null : (
            <Tooltip>
              <TooltipTrigger
                render={
                  <span
                    data-julgada-por={viva.julgadaPor}
                    aria-label={rotuloJulgadaPor}
                    className="inline-flex items-center rounded-sm p-0.5 text-muted-foreground transition-transform hover:scale-110 motion-reduce:transition-none"
                  />
                }
              >
                <MarcaIa provider={viva.julgadaPor} className="size-3.5" />
              </TooltipTrigger>
              <TooltipContent>{rotuloJulgadaPor}</TooltipContent>
            </Tooltip>
          )}
          {feita ? <span className="text-grav-ok-texto">Feito</span> : null}
          {viva.situacao === "contestada_mantida" ? <span>Mantido</span> : null}
          {retirada ? <Badge variant="retirado">Retirado</Badge> : null}
          {nova ? <Badge variant="novo">Novo</Badge> : null}
        </span>
      </span>
    </div>
  );

  const temLocalNoPpc = p.evidencias.length > 0 || p.secaoAlvo !== null;
  const acaoRapida =
    !temLocalNoPpc && retirada ? undefined : (
      <div className="flex items-center gap-0.5">
        {temLocalNoPpc ? (
          <Tooltip>
            <TooltipTrigger
              render={
                <button
                  type="button"
                  aria-label={`Ver no PPC: ${p.titulo}`}
                  onClick={(evento) => aoAbrirLink(linkDaAncora(ancoraPrincipal), ondeDoClique(evento))}
                  className={cn(
                    "flex size-7 cursor-pointer items-center justify-center rounded-full border border-transparent text-muted-foreground transition-all duration-150 hover:border-border hover:bg-background hover:text-foreground focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none",
                    aberta
                      ? "opacity-80"
                      : "opacity-0 group-hover/linha:opacity-100 group-focus-within/linha:opacity-100",
                  )}
                />
              }
            >
              <FileSearchIcon className="size-3.5" />
            </TooltipTrigger>
            <TooltipContent>Ver no PPC</TooltipContent>
          </Tooltip>
        ) : null}
        {retirada ? null : (
          <Tooltip>
            <TooltipTrigger
              render={
                <button
                  type="button"
                  disabled={marcando}
                  aria-label={feita ? `Desfazer: ${p.titulo}` : `Marcar como feito: ${p.titulo}`}
                  onClick={() => void revisao.marcar(viva.chave, feita ? "aberta" : "resolvida")}
                  className={cn(
                    "flex size-7 cursor-pointer items-center justify-center rounded-full border transition-all duration-150 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none",
                    feita
                      ? "border-grav-ok/50 bg-grav-ok/15 text-grav-ok-texto opacity-100 hover:bg-grav-ok/25"
                      : "border-transparent text-muted-foreground opacity-0 hover:border-border hover:bg-background hover:text-grav-ok-texto group-hover/linha:opacity-100 group-focus-within/linha:opacity-100",
                  )}
                />
              }
            >
              {marcando ? (
                <Spinner className="size-3.5" />
              ) : (
                <CheckIcon className={cn("size-3.5", feita && "anim-pop-suave")} />
              )}
            </TooltipTrigger>
            <TooltipContent>{feita ? "Desfazer (F)" : "Marcar como feito (F)"}</TooltipContent>
          </Tooltip>
        )}
      </div>
    );

  return (
    <LinhaExpansivel
      id={id}
      atalhos="F"
      aberta={aberta}
      acaoRapida={acaoRapida}
      aoAlternar={() => {
        setPainel("nenhum");
        revisao.alternarPendencia(viva.chave);
      }}
      cabecalho={cabecalho}
    >
      <div className="flex flex-col gap-4 pt-0.5 pl-[calc(5.5rem+0.75rem)] @max-[760px]/tela:pl-0">
        {linkCriterio !== null ||
        retirada ||
        viva.situacao === "contestada_mantida" ||
        (feita && viva.resolvidaPor === "revisarDeNovo") ? (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-muted-foreground text-small">
            {linkCriterio === null ? null : (
              <button
                type="button"
                className="text-left text-muted-foreground link-grifo"
                onClick={(evento) => aoAbrirLink(linkCriterio, ondeDoClique(evento))}
              >
                {p.ficha} · O que este critério confere
              </button>
            )}
            {retirada ? <span>Retirado: a IA conferiu o trecho que você indicou.</span> : null}
            {viva.situacao === "contestada_mantida" ? <span>Mantido: sua observação foi registrada.</span> : null}
            {feita && viva.resolvidaPor === "revisarDeNovo" ? (
              <span>Feito: conferido na nova versão do PPC.</span>
            ) : null}
          </div>
        ) : null}
        {p.explicacao === null ? null : (
          <p className="max-w-[68ch] whitespace-pre-line text-body" data-explicacao>
            {p.explicacao}
          </p>
        )}
        {faltas.length ? (
          <div className="flex max-w-[68ch] flex-col gap-1.5">
            <Rotulo>O que falta</Rotulo>
            <ul className="flex list-disc flex-col gap-1 pl-5 text-body marker:text-muted-foreground">
              {faltas.map((falta, i) => (
                // a lista não muda de ordem, e a IA pode repetir um item
                // oxlint-disable-next-line react/no-array-index-key
                <li key={i}>{falta}</li>
              ))}
            </ul>
          </div>
        ) : null}
        <div className="flex max-w-[68ch] flex-col gap-1.5">
          <Rotulo>{gravidade === "corrigir" ? "O que fazer" : "O que conferir"}</Rotulo>
          <p className="whitespace-pre-line text-body">{p.oQueFazer}</p>
        </div>

        {transversal ? (
          p.evidencias.length > 0 ? (
            <PontosComparados
              evidencias={p.evidencias}
              filete={FILETE[gravidade]}
              aoVerPonta={(indice, evento) =>
                aoAbrirLink(
                  linkDaAncora(idAncoraEvidencia(viva.chave, indice, p.evidencias.length, p.escopo)),
                  ondeDoClique(evento),
                )
              }
            />
          ) : p.secaoAlvo !== null ? (
            <SecaoNoPpc
              secao={p.secaoAlvo}
              aoVerNoPpc={(evento) => aoAbrirLink(linkDaAncora(`p-${viva.chave}`), ondeDoClique(evento))}
            />
          ) : null
        ) : p.evidencias.length > 0 ? (
          <Trecho
            trecho={p.evidencias[0]!.trecho}
            filete={FILETE[gravidade]}
            aoVerNoPpc={(evento) => aoAbrirLink(linkDaAncora(`p-${viva.chave}`), ondeDoClique(evento))}
          />
        ) : p.secaoAlvo !== null ? (
          <SecaoNoPpc
            secao={p.secaoAlvo}
            aoVerNoPpc={(evento) => aoAbrirLink(linkDaAncora(`p-${viva.chave}`), ondeDoClique(evento))}
          />
        ) : null}

        {naoVisto.length ? (
          // O limite da leitura, não um problema do PPC: discreto, longe de "O que falta".
          <p className="max-w-[68ch] text-muted-foreground text-small" data-nao-visto>
            A revisão não viu: {naoVisto.join("; ")}.
          </p>
        ) : null}
        {p.fontes.length ? (
          <div className="flex max-w-[68ch] flex-col gap-1.5">
            <Rotulo>{p.fontes.length === 1 ? "Fonte" : "Fontes"}</Rotulo>
            <ul className="flex flex-col gap-1 text-small">
              {p.fontes.map((fonte) => (
                <li key={fonte.link}>
                  <button
                    type="button"
                    className="text-left link-grifo"
                    onClick={(evento) => aoAbrirLink(fonte.link, ondeDoClique(evento))}
                  >
                    {fonte.rotulo}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {viva.sugestao === null ? null : <Sugestao sugestao={viva.sugestao} nome={nomeIa(provider)} />}

        <div className="flex flex-wrap items-center gap-2">
          {feita || retirada ? (
            <Button
              size="sm"
              variant="outline"
              disabled={marcando}
              onClick={() => void revisao.marcar(viva.chave, "aberta")}
            >
              <Undo2Icon /> Desfazer
            </Button>
          ) : (
            <Button
              size="sm"
              variant="outline"
              disabled={marcando}
              onClick={() => void revisao.marcar(viva.chave, "resolvida")}
            >
              {marcando ? <Spinner /> : <CheckIcon />} Feito
            </Button>
          )}
          {reconferirFeitaComIa ? (
            <Button size="sm" variant="ghost" disabled={ocupada} onClick={() => setPainel("reconferirIa")}>
              <SparklesIcon /> Reconferir com a IA
            </Button>
          ) : null}
          {viva.aceitaIa && !retirada && !feita && !bloquearSugestaoUnica ? (
            <Button size="sm" variant="ghost" disabled={ocupada} onClick={() => setPainel("sugerir")}>
              <SparklesIcon /> {viva.sugestao === null ? "Sugerir texto" : "Sugerir outro texto"}
            </Button>
          ) : null}
          <Button
            size="sm"
            variant="ghost"
            onClick={() =>
              app.painel.conversar(
                juntarPedidos(
                  pedidoDaRevisao(app, viva.chave),
                  // O PPC desta revisão no Ler (talvez na âncora de outra pendência) já vai na ficha do PPC.
                  pedidoDoLer(app, ehLinkDaRevisao(estado.lista?.id ?? "")),
                ),
              )
            }
          >
            <MessageSquareIcon /> Conversar sobre esta pendência
          </Button>
          <Menu>
            <MenuTrigger render={<Button size="icon-sm" variant="ghost" aria-label="Mais ações" title="Mais ações" />}>
              <EllipsisIcon />
            </MenuTrigger>
            <MenuPopup align="start">
              {viva.aceitaIa && !retirada ? (
                <MenuItem onClick={() => setPainel("discordar")}>Discordar</MenuItem>
              ) : null}
              {podeReconferirComIa ? (
                <MenuItem onClick={() => setPainel("reconferirIa")}>Reconferir com a IA</MenuItem>
              ) : null}
              {podeReconferirComIa ? (
                <MenuItem onClick={() => setPainel("reconferir")}>Reconferir com arquivo novo…</MenuItem>
              ) : null}
              <MenuItem onClick={() => setPainel("detalhes")}>Detalhes</MenuItem>
            </MenuPopup>
          </Menu>
        </div>

        {painel === "sugerir" ? (
          <Confirmar
            titulo={`Pedir ao ${nomeIa(provider)} uma redação para este ponto`}
            descricao="A IA usa só o trecho do PPC, o CNCT e as normas deste critério; o que o PPC não informa vem marcado para você completar."
            botao="Pedir sugestão"
            aoConfirmar={() => rodar(revisao.sugerir(viva.chave))}
            aoFechar={fecharPainel}
            ocupada={ocupada}
          />
        ) : null}
        {painel === "discordar" ? (
          <Discordar
            nome={nomeIa(provider)}
            doCodigo={p.origem === "codigo"}
            aoEnviar={(motivo) => rodar(revisao.contestar(viva.chave, motivo))}
            aoFechar={fecharPainel}
            ocupada={ocupada}
          />
        ) : null}
        {painel === "reconferir" ? (
          <Reconferir
            aoEscolher={(arquivo) => rodar(revisao.revisarDeNovo(viva.chave, arquivo))}
            aoFechar={fecharPainel}
            ocupada={ocupada}
          />
        ) : null}
        {painel === "reconferirIa" && podeReconferirComIa ? (
          <Confirmar
            titulo={`Pedir ao ${nomeIa(provider)} que confira de novo este ponto`}
            descricao="A IA lê só este critério sobre o texto atual do PPC nesta revisão, e a situação passa a ser a do resultado: se o ponto ainda aparece, ele volta a ficar em aberto."
            botao="Reconferir"
            aoConfirmar={() => rodar(revisao.revisarDeNovo(viva.chave))}
            aoFechar={fecharPainel}
            ocupada={ocupada}
          />
        ) : null}
        {painel === "detalhes" ? (
          <Detalhes
            viva={viva}
            rotuloJulgadaPor={rotuloJulgadaPor}
            aoVerCriterio={
              linkCriterio === null ? undefined : (evento) => aoAbrirLink(linkCriterio, ondeDoClique(evento))
            }
            aoFechar={fecharPainel}
          />
        ) : null}
        {erro === undefined ? null : <AvisoErro erro={erro} />}
        {erro !== undefined && pedeArquivo ? (
          <Button variant="outline" className="self-start" onClick={() => rodar(revisao.escolherArquivoDeNovo())}>
            Escolher o arquivo de novo
          </Button>
        ) : null}
      </div>
    </LinhaExpansivel>
  );
}

/** O rótulo de uma parte da pendência aberta: discreto, para o texto abaixo dele falar mais alto. */
export function Rotulo({ children }: { readonly children: ReactNode }) {
  return <p className="font-semibold text-muted-foreground text-small">{children}</p>;
}

/**
 * O trecho do PPC, com o rótulo discreto, "Ver no PPC" (o documento inteiro no painel de leitura, rolado
 * e destacado no trecho, para ler o contexto) e "Copiar trecho" (para achar no editor com Ctrl+F). A seção
 * já está no cabeçalho da linha. A citação não é botão: a pessoa seleciona o texto.
 */
export function Trecho({
  trecho,
  filete,
  aoVerNoPpc,
}: {
  readonly trecho: string;
  readonly filete: string;
  readonly aoVerNoPpc: (evento: MouseEvent) => void;
}) {
  const [copiado, setCopiado] = useState(false);
  return (
    <div className="flex max-w-[68ch] flex-col gap-1">
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <Rotulo>Trecho no PPC</Rotulo>
        <span className="flex items-center gap-1">
          <Button size="sm" variant="ghost" onClick={aoVerNoPpc}>
            <FileSearchIcon /> Ver no PPC
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() =>
              void navigator.clipboard
                .writeText(trecho)
                .then(() => setCopiado(true))
                .catch(() => undefined)
            }
          >
            <ClipboardCopyIcon /> {copiado ? "Trecho copiado" : "Copiar trecho"}
          </Button>
        </span>
      </div>
      <blockquote className={cn("border-l-[3px] pl-4 font-serif text-quote", filete)}>{trecho}</blockquote>
    </div>
  );
}

/**
 * As pontas de um cruzamento transversal: um bloco compacto por evidência, com seção, papel (quando há),
 * citação literal, "Ver no PPC" para aquela ponta e "Copiar trecho".
 */
function PontosComparados({
  evidencias,
  filete,
  aoVerPonta,
}: {
  readonly evidencias: ReadonlyArray<EvidenciaRevisao>;
  readonly filete: string;
  readonly aoVerPonta: (indice: number, evento: MouseEvent) => void;
}) {
  return (
    <div className="flex max-w-[68ch] flex-col gap-2" data-pontos-comparados>
      <Rotulo>Pontos comparados no PPC</Rotulo>
      <ul className="flex flex-col gap-2">
        {evidencias.map((ev, i) => (
          // A ordem das evidências é fixa para a pendência.
          // oxlint-disable-next-line react/no-array-index-key
          <CartaoPonta key={i} evidencia={ev} indice={i} filete={filete} aoVer={(e) => aoVerPonta(i, e)} />
        ))}
      </ul>
    </div>
  );
}

function CartaoPonta({
  evidencia,
  indice,
  filete,
  aoVer,
}: {
  readonly evidencia: EvidenciaRevisao;
  readonly indice: number;
  readonly filete: string;
  readonly aoVer: (evento: MouseEvent) => void;
}) {
  const [copiado, setCopiado] = useState(false);
  const tituloSecao = evidencia.secao?.trim() || null;
  const papel = evidencia.papel?.trim() || null;
  return (
    <li className="flex flex-col gap-2 rounded-lg border border-border/80 bg-muted/35 p-3">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5 text-small">
          {papel !== null ? <span className="font-semibold text-foreground">{papel}</span> : null}
          {tituloSecao !== null ? (
            <span className={papel === null ? "font-semibold text-foreground" : "text-muted-foreground"}>
              {tituloSecao}
            </span>
          ) : papel === null ? (
            <span className="font-semibold text-foreground">Ponto {indice + 1}</span>
          ) : null}
        </div>
        <span className="flex shrink-0 items-center gap-1">
          <Button size="xs" variant="ghost" onClick={aoVer}>
            <FileSearchIcon /> Ver no PPC
          </Button>
          <Button
            size="xs"
            variant="ghost"
            onClick={() =>
              void navigator.clipboard
                .writeText(evidencia.trecho)
                .then(() => setCopiado(true))
                .catch(() => undefined)
            }
          >
            <ClipboardCopyIcon /> {copiado ? "Trecho copiado" : "Copiar trecho"}
          </Button>
        </span>
      </div>
      <blockquote className={cn("border-l-[3px] pl-3 font-serif text-quote", filete)}>{evidencia.trecho}</blockquote>
    </li>
  );
}

/**
 * A seção do PPC que a pendência julga inteira (sem trecho isolado que a mostre): o título dela e "Ver no
 * PPC", que abre o documento no começo da seção. Sem citação nem "Copiar trecho": não há trecho.
 */
export function SecaoNoPpc({
  secao,
  aoVerNoPpc,
}: {
  readonly secao: string;
  readonly aoVerNoPpc: (evento: MouseEvent) => void;
}) {
  return (
    <div className="flex max-w-[68ch] flex-wrap items-center justify-between gap-x-3" data-secao-no-ppc>
      <p className="text-small">
        <span className="font-semibold text-muted-foreground">Seção no PPC:</span> {secao}
      </p>
      <Button size="sm" variant="ghost" onClick={aoVerNoPpc}>
        <FileSearchIcon /> Ver no PPC
      </Button>
    </div>
  );
}

function Painel({ titulo, children }: { readonly titulo: string; readonly children: ReactNode }) {
  return (
    <div role="group" aria-label={titulo} className="flex max-w-[68ch] flex-col gap-2 rounded-xl bg-muted/60 p-3">
      <p className="font-semibold text-small">{titulo}</p>
      {children}
    </div>
  );
}

export function Confirmar({
  titulo,
  descricao,
  botao,
  aoConfirmar,
  aoFechar,
  ocupada,
}: {
  readonly titulo: string;
  readonly descricao: string;
  readonly botao: string;
  readonly aoConfirmar: () => void;
  readonly aoFechar: () => void;
  readonly ocupada: boolean;
}) {
  return (
    <Painel titulo={titulo}>
      <p className="text-muted-foreground text-small">{descricao}</p>
      <div className="flex gap-2">
        <Button size="sm" disabled={ocupada} onClick={aoConfirmar}>
          {ocupada ? <Spinner /> : null} {botao}
        </Button>
        <Button size="sm" variant="ghost" onClick={aoFechar}>
          Cancelar
        </Button>
      </div>
    </Painel>
  );
}

function Discordar({
  nome,
  doCodigo,
  aoEnviar,
  aoFechar,
  ocupada,
}: {
  readonly nome: string;
  /** Pendência da conferência automática: não vai à IA, só registra a discordância. */
  readonly doCodigo: boolean;
  readonly aoEnviar: (motivo: string) => void;
  readonly aoFechar: () => void;
  readonly ocupada: boolean;
}) {
  const [motivo, setMotivo] = useState("");
  const enviar = (evento: FormEvent) => {
    evento.preventDefault();
    if (motivo.trim()) aoEnviar(motivo.trim());
  };
  return (
    <Painel titulo="Discordar">
      <form className="flex flex-col gap-2" onSubmit={enviar}>
        <label htmlFor="motivo-discordar" className="text-small">
          Por que você discorda? Um trecho do PPC ou uma norma ajudam.
        </label>
        <Textarea
          id="motivo-discordar"
          value={motivo}
          maxLength={1500}
          onChange={(e) => setMotivo(e.currentTarget.value)}
        />
        <p className="text-muted-foreground text-small">
          {doCodigo
            ? "Este ponto vem da conferência automática, que só muda com o arquivo corrigido. Sua discordância fica registrada e ajuda a corrigir a regra; não vai à IA."
            : `O ${nome} reavalia, mas quem decide é o app: só retira o ponto com um trecho do PPC que ele consiga conferir.`}
        </p>
        <div className="flex gap-2">
          <Button type="submit" size="sm" disabled={ocupada || !motivo.trim()}>
            {ocupada ? <Spinner /> : null} {doCodigo ? "Registrar" : `Enviar ao ${nome}`}
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={aoFechar}>
            Cancelar
          </Button>
        </div>
      </form>
    </Painel>
  );
}

function Reconferir({
  aoEscolher,
  aoFechar,
  ocupada,
}: {
  readonly aoEscolher: (arquivo: string) => void;
  readonly aoFechar: () => void;
  readonly ocupada: boolean;
}) {
  const escolherDocx = ponteDesktop()?.escolherDocx;
  const [caminho, setCaminho] = useState("");
  return (
    <Painel titulo="Reconferir com arquivo novo">
      <p className="text-muted-foreground text-small">
        O app lê só este critério no arquivo corrigido, e a situação passa a ser a do resultado.
      </p>
      <div className="flex flex-wrap gap-2">
        {escolherDocx === undefined ? (
          <>
            <Input
              nativeInput
              aria-label="Caminho do arquivo corrigido (.docx)"
              placeholder="/Users/voce/Documents/PPC corrigido.docx"
              value={caminho}
              onChange={(e) => setCaminho(e.currentTarget.value)}
              className="max-w-md"
            />
            <Button size="sm" disabled={ocupada || !caminho.trim()} onClick={() => aoEscolher(caminho.trim())}>
              {ocupada ? <Spinner /> : null} Reconferir
            </Button>
          </>
        ) : (
          <Button
            size="sm"
            disabled={ocupada}
            onClick={async () => {
              const arquivo = await escolherDocx().catch(() => null);
              if (arquivo !== null) aoEscolher(arquivo);
            }}
          >
            {ocupada ? <Spinner /> : null} Escolher o arquivo corrigido
          </Button>
        )}
        <Button size="sm" variant="ghost" onClick={aoFechar}>
          Cancelar
        </Button>
      </div>
    </Painel>
  );
}

function Detalhes({
  viva,
  rotuloJulgadaPor,
  aoVerCriterio,
  aoFechar,
}: {
  readonly viva: PendenciaViva;
  readonly rotuloJulgadaPor: string | null;
  /** Abre a ficha do critério; sem ela (a triagem), o critério é só texto. */
  readonly aoVerCriterio: ((evento: MouseEvent) => void) | undefined;
  readonly aoFechar: () => void;
}) {
  const p = viva.pendencia;
  return (
    <Painel titulo="Detalhes">
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-small">
        <dt className="text-muted-foreground">Critério</dt>
        <dd>
          {aoVerCriterio === undefined ? (
            p.tituloFicha
          ) : (
            <button type="button" className="text-left link-grifo" onClick={aoVerCriterio}>
              {p.tituloFicha}
            </button>
          )}{" "}
          <span className="text-muted-foreground">({p.ficha})</span>
        </dd>
        <dt className="text-muted-foreground">Escopo</dt>
        <dd>{p.escopo === "transversal" ? "Cruzamento entre seções" : "Local"}</dd>
        <dt className="text-muted-foreground">Quem apontou</dt>
        <dd>
          {p.origem === "ia"
            ? `a conferência com IA${rotuloJulgadaPor === null ? "" : ` (${rotuloJulgadaPor.charAt(0).toLowerCase()}${rotuloJulgadaPor.slice(1)})`}, com o trecho e as normas conferidos pelo app`
            : "a conferência automática"}
        </dd>
        <dt className="text-muted-foreground">Tema</dt>
        <dd>{p.tema}</dd>
        {p.tambemEm.length ? (
          <>
            <dt className="text-muted-foreground">Também em</dt>
            <dd>{p.tambemEm.map((t) => t.titulo).join("; ")}</dd>
          </>
        ) : null}
      </dl>
      {viva.historico.length ? (
        <ul className="flex flex-col gap-1 text-small">
          {viva.historico.map((e) => (
            <li key={`${e.em}|${e.acao}|${e.texto}`}>
              <span className="text-muted-foreground tabular-nums">{dataCurta(e.em)}: </span>
              {e.motivo === null ? null : <span className="italic">Você: “{e.motivo}”. </span>}
              {e.texto}
            </li>
          ))}
        </ul>
      ) : null}
      <div>
        <Button size="sm" variant="ghost" onClick={aoFechar}>
          Fechar
        </Button>
      </div>
    </Painel>
  );
}

export function Sugestao({ sugestao, nome }: { readonly sugestao: SugestaoTexto; readonly nome: string }) {
  const [copiada, setCopiada] = useState(false);
  return (
    <div className="flex max-w-[68ch] flex-col gap-2">
      <Rotulo>Sugestão do {nome}, para você revisar antes de usar</Rotulo>
      <p className="whitespace-pre-line rounded-xl bg-muted/60 p-4 font-serif text-quote">{sugestao.texto}</p>
      {sugestao.naoConferidos.length ? (
        <p className="text-grav-conferir-texto text-small">
          O app não achou estes fatos no PPC, no CNCT nem nas normas consultadas; confira antes de usar:{" "}
          {sugestao.naoConferidos.map((f) => `“${f.fato}”`).join("; ")}.
        </p>
      ) : null}
      {sugestao.completar.length ? (
        <p className="text-muted-foreground text-small">Para completar: {sugestao.completar.join("; ")}.</p>
      ) : null}
      {sugestao.observacao ? <p className="text-muted-foreground text-small">{sugestao.observacao}</p> : null}
      <div className="flex flex-wrap items-center gap-3">
        <Button
          size="sm"
          variant="outline"
          onClick={() =>
            void navigator.clipboard
              .writeText(sugestao.texto)
              .then(() => setCopiada(true))
              .catch(() => undefined)
          }
        >
          <ClipboardCopyIcon /> {copiada ? "Copiada" : "Copiar"}
        </Button>
        <span className="text-muted-foreground text-small">O app nunca altera o seu documento.</span>
      </div>
    </div>
  );
}
