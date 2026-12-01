/**
 * O aviso de uso (M1.8; decisão em aberto 7 do plano), uma fonte só para as boas-vindas e para
 * Configurações › Sua IA: três frases (a conta é pessoal, não um serviço do IFPR; o que não enviar; a IA
 * pode errar) e, recolhido em "Saber mais", o resto (o que a IA lê, o que fica guardado e onde). Nas
 * boas-vindas, as três frases ficam à vista, com "Entendi" gravado pela tela; em Configurações, o aviso
 * inteiro fica recolhido, abaixo dos cartões das IAs.
 *
 * Texto provisório: precisa da revisão do encarregado de dados do IFPR antes do piloto. O que vai junto com
 * a pergunta (`docs/plans/multitarefa.md`, "Dados e aviso de uso") vai à IA; continuar uma conversa com
 * outra IA, no limite da assinatura, leva o histórico a outra empresa.
 *
 * `AvisoUsoPendente` é o lembrete onde a IA foi pedida antes do "Entendi" (a conversa, a aba Conversar), com
 * o caminho para as boas-vindas; com a moldura levando o primeiro uso por fazer às boas-vindas, é só defesa.
 */
import { Link } from "@tanstack/react-router";
import { ChevronRightIcon, CircleCheckIcon, type LucideIcon, ShieldAlertIcon, UserRoundCheckIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Alert, AlertDescription } from "./ui/alert.tsx";
import { buttonVariants } from "./ui/button.tsx";

/** O essencial, em três frases curtas. */
const ESSENCIAL: ReadonlyArray<{ readonly icone: LucideIcon; readonly texto: string }> = [
  {
    icone: UserRoundCheckIcon,
    texto: "A IA é a da sua conta pessoal (Claude, ChatGPT ou Gemini), não um serviço do IFPR.",
  },
  { icone: ShieldAlertIcon, texto: "Não envie dados pessoais nem documentos de acesso restrito." },
  { icone: CircleCheckIcon, texto: "A IA pode errar: confira a fonte antes de usar a resposta." },
];

/** O resto, para quem quer saber mais. */
const DETALHES: ReadonlyArray<{ readonly titulo: string; readonly texto: ReactNode }> = [
  {
    titulo: "Conta pessoal",
    texto: (
      <>
        Você usa a conta que já tem, sob os termos da empresa da IA. O IFPR não contratou esse serviço e não responde
        por ele.
      </>
    ),
  },
  {
    titulo: "O que a IA lê",
    texto: (
      <>
        A base pública do IFPR; o que você escreve ou anexa; o que vai junto com a pergunta (o PPC em revisão, o trecho
        selecionado, o documento aberto); e os arquivos da pasta da tarefa, em <code>Documentos/Simplifica IF</code>. As
        pesquisas na internet também passam pela empresa da IA.
      </>
    ),
  },
  {
    titulo: "O que não enviar",
    texto: (
      <>
        Dados pessoais (CPF, notas, laudos, endereço ou contato) e documentos de acesso restrito (processos sigilosos ou
        documentos internos não publicados): nem anexados, nem colados, nem guardados na pasta da tarefa.
      </>
    ),
  },
  {
    titulo: "Onde fica guardado",
    texto: (
      <>
        Seu perfil, suas conversas e as pastas ficam só neste computador. O que vai para a IA também pode ficar guardado
        pela empresa dela. Continuar uma conversa com outra IA, quando a sua chega ao limite da assinatura, leva o
        histórico a outra empresa.
      </>
    ),
  },
  {
    titulo: "Confira a fonte",
    texto: <>Antes de usar uma resposta em documento oficial, abra a norma ou a fonte citada e confira.</>,
  },
];

function Essencial() {
  return (
    <ul className="flex flex-col gap-3">
      {ESSENCIAL.map(({ icone: Icone, texto }) => (
        <li key={texto} className="flex items-start gap-3">
          <Icone aria-hidden className="mt-0.5 size-5 shrink-0 text-primary" />
          <span>{texto}</span>
        </li>
      ))}
    </ul>
  );
}

function Detalhes() {
  return (
    <dl className="flex flex-col gap-3 text-sm">
      {DETALHES.map((item) => (
        <div key={item.titulo} className="flex flex-col gap-0.5">
          <dt className="font-semibold">{item.titulo}</dt>
          <dd className="text-muted-foreground">{item.texto}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Um bloco recolhido, com a seta que gira ao abrir. */
function Recolhido({ resumo, children }: { readonly resumo: string; readonly children: ReactNode }) {
  return (
    <details className="group">
      <summary className="inline-flex cursor-pointer select-none list-none items-center gap-1 rounded-sm font-medium text-sm hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
        <ChevronRightIcon aria-hidden className="size-4 transition-transform group-open:rotate-90" />
        {resumo}
      </summary>
      <div className="flex flex-col gap-4 pt-3 pl-5">{children}</div>
    </details>
  );
}

/**
 * `aberto`: as três frases à vista e o resto em "Saber mais" (boas-vindas). `recolhido`: tudo dentro de
 * "O que vai para a IA" (Configurações).
 */
export function AvisoUso({ forma }: { readonly forma: "aberto" | "recolhido" }) {
  if (forma === "recolhido") {
    return (
      <section aria-label="O que vai para a IA">
        <Recolhido resumo="O que vai para a IA">
          <Essencial />
          <Detalhes />
        </Recolhido>
      </section>
    );
  }
  return (
    <section aria-label="O que vai para a IA" className="flex flex-col gap-4">
      <Essencial />
      <Recolhido resumo="Saber mais">
        <Detalhes />
      </Recolhido>
    </section>
  );
}

/** A IA foi pedida antes do aviso aceito: o que fazer, sem perder o que a pessoa escreveu. */
export function AvisoUsoPendente() {
  return (
    <Alert variant="warning">
      <AlertDescription className="flex flex-col items-start gap-2">
        <p>Antes de usar a IA, leia o aviso de uso nas boas-vindas e clique em “Entendi, continuar”.</p>
        <Link to="/boas-vindas" className={buttonVariants({ size: "sm", variant: "outline" })}>
          Abrir as boas-vindas
        </Link>
      </AlertDescription>
    </Alert>
  );
}
