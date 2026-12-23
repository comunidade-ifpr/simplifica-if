/**
 * O começo de uma tarefa (M1.9), comum à caixa do Início e ao formulário da tarefa: a pasta em
 * `Documentos/Simplifica IF/<título>` (`pasta.criar`), os anexos levados a ela (`Anexos.tsx`), a
 * conversa com a tarefa e o pedido enviado (o servidor avisa a IA dos anexos). E a escolha da IA, com o
 * modelo e o raciocínio.
 */
import type { ModeloProvider, Provider } from "@simplifica-if/contratos-app";
import { ChevronDownIcon } from "lucide-react";
import { useEffect } from "react";
import { MarcaIa } from "../components/MarcaIa.tsx";
import { Button } from "../components/ui/button.tsx";
import {
  Menu,
  MenuGroup,
  MenuGroupLabel,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuTrigger,
} from "../components/ui/menu.tsx";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../components/ui/select.tsx";
import type { Api } from "../conexao/api.ts";
import type { GerenteConversas } from "../conversa/GerenteConversas.ts";
import { DESCRICOES, PROVIDERS } from "../providers.ts";
import { type Anexo, anexarNaPasta } from "./Anexos.tsx";
import {
  comModelo,
  comRaciocinio,
  dicaDoModelo,
  type EscolhaDaIa,
  modeloEfetivo,
  rotuloDaEscolha,
  useIasProntas,
  useModelos,
} from "./modelos.ts";
import { usePreferencias } from "./perfil.ts";

/**
 * Começa a tarefa e, com a conversa aberta, `mostrar` (a navegação até ela): o controle fica pego até
 * lá, para a tela da conversa o receber com a mensagem já enviada, e se solta depois, também na falha.
 */
export async function comecarTarefa(
  api: Api,
  conversas: GerenteConversas,
  pedido: {
    readonly titulo: string;
    /** O `id` da tarefa do cartão; sem ele, conversa livre (a caixa do Início). */
    readonly tarefa?: string;
    readonly ia: EscolhaDaIa;
    readonly anexos: ReadonlyArray<Anexo>;
    readonly texto: string;
  },
  mostrar: (sessao: string) => Promise<unknown>,
): Promise<void> {
  const { pasta } = await api.chamar((cliente) => cliente["pasta.criar"]({ titulo: pedido.titulo }));
  for (const anexo of pedido.anexos) await anexarNaPasta(api, pasta, anexo);
  const { controle, soltar } = conversas.novo(pedido.ia.provider);
  try {
    const sessao = await controle.comecarTarefa({ ia: pedido.ia, pasta, tarefa: pedido.tarefa, pedido: pedido.texto });
    await mostrar(sessao);
  } finally {
    soltar();
  }
}

const NOMES_IA: Readonly<Record<Provider, string>> = {
  claude: "Claude",
  codex: "ChatGPT",
  antigravity: "Gemini",
};

/**
 * O valor da opção "Automático" no grupo dos modelos (nenhum `id` de modelo é vazio); ela só existe
 * quando o provider não diz qual é o padrão da conta.
 */
const AUTOMATICO = "";

/**
 * O botão do modelo, ao lado da IA: o padrão da conta, já escolhido e marcado "recomendado", ou outro
 * dos modelos que a conta oferece e, para o modelo que aceita, o raciocínio "Normal" ou "Aprofundado".
 * Não aparece para a IA que não lista modelos nem antes de a lista chegar.
 */
function EscolhaModelo({
  valor,
  aoMudar,
  modelos,
}: {
  readonly valor: EscolhaDaIa;
  readonly aoMudar: (escolha: EscolhaDaIa) => void;
  readonly modelos: ReadonlyArray<ModeloProvider>;
}) {
  const rotulo = rotuloDaEscolha(valor, modelos);
  const padrao = modeloEfetivo(modelos, undefined);
  const aceitaRaciocinio = modeloEfetivo(modelos, valor.modelo)?.esforcoAprofundado !== undefined;
  return (
    <Menu>
      <MenuTrigger
        render={
          <Button type="button" size="sm" variant="ghost" className="rounded-full font-medium text-muted-foreground" />
        }
        aria-label={`Modelo: ${rotulo}`}
        title={`Modelo: ${rotulo}`}
      >
        {rotulo}
        <ChevronDownIcon aria-hidden className="-me-1 size-3.5 opacity-70" />
      </MenuTrigger>
      <MenuPopup>
        <MenuGroup>
          <MenuGroupLabel>Modelo</MenuGroupLabel>
          <MenuRadioGroup
            value={valor.modelo ?? padrao?.id ?? AUTOMATICO}
            onValueChange={(modelo: string) =>
              // O padrão da conta não vira modelo da sessão: fica sem escolha, como em "Automático".
              aoMudar(comModelo(valor, modelos, modelo === AUTOMATICO || modelo === padrao?.id ? undefined : modelo))
            }
          >
            {padrao === undefined ? (
              <MenuRadioItem value={AUTOMATICO} dica="recomendado">
                Automático
              </MenuRadioItem>
            ) : null}
            {modelos.map((modelo) => (
              <MenuRadioItem key={modelo.id} value={modelo.id} dica={dicaDoModelo(modelo)}>
                {modelo.nome}
              </MenuRadioItem>
            ))}
          </MenuRadioGroup>
        </MenuGroup>
        {aceitaRaciocinio ? (
          <>
            <MenuSeparator />
            <MenuGroup>
              <MenuGroupLabel>Raciocínio</MenuGroupLabel>
              <MenuRadioGroup
                value={valor.esforco === undefined ? "normal" : "aprofundado"}
                onValueChange={(raciocinio: string) =>
                  aoMudar(comRaciocinio(valor, modelos, raciocinio === "aprofundado"))
                }
              >
                <MenuRadioItem value="normal">Normal</MenuRadioItem>
                <MenuRadioItem value="aprofundado" dica="demora mais">
                  Aprofundado
                </MenuRadioItem>
              </MenuRadioGroup>
            </MenuGroup>
          </>
        ) : null}
      </MenuPopup>
    </Menu>
  );
}

/**
 * A escolha da IA, com a marca de cada uma ao lado do nome (no botão e na lista), e, ao lado, a do
 * modelo (`EscolhaModelo`). A da IA é o `Select` do Base UI (combobox com teclado e leitor de tela),
 * não o `<select>` nativo, cujas opções não aceitam ícone. Trocar de IA volta o modelo ao padrão da conta.
 * A lista só traz as IAs prontas (`useIasProntas`). O mesmo controle em toda tela (a caixa de pedido, a
 * página da tarefa): só a marca, o nome e um chevron, discretos, em pílula, e "IA: " antes do nome só para
 * o leitor de tela.
 */
export function EscolhaIa({
  valor: escolhida,
  aoMudar: aoEscolher,
}: {
  readonly valor: EscolhaDaIa;
  readonly aoMudar: (escolha: EscolhaDaIa) => void;
}) {
  const valor = escolhida.provider;
  const aoMudar = (provider: Provider) => provider !== valor && aoEscolher({ provider });
  // Antes dos modelos: a detecção nova já está em andamento quando `useModelos` pede a dele.
  const prontas = useIasProntas();
  const modelos = useModelos(valor);
  const modelo =
    modelos.length === 0 ? null : <EscolhaModelo valor={escolhida} aoMudar={aoEscolher} modelos={modelos} />;
  // Só entra na lista a IA pronta (instalada e com login) que a pessoa não deixou de usar no app
  // (Configurações › Sua IA), além da escolhida. Antes de a detecção terminar, só a escolhida.
  const desligadas = usePreferencias().preferencias?.iasDesligadas ?? [];
  const usaveis = (prontas ?? []).filter((provider) => !desligadas.includes(provider));
  const opcoes = PROVIDERS.filter((provider) => provider === valor || usaveis.includes(provider));
  // A escolhida que não está pronta dá lugar à primeira que está; sem nenhuma, fica (o Início avisa).
  const troca = prontas === undefined || prontas.includes(valor) ? undefined : usaveis[0];
  useEffect(() => {
    if (troca !== undefined) aoEscolher({ provider: troca });
  }, [troca, aoEscolher]);
  return (
    <span className="flex items-center">
      <Select
        value={valor}
        onValueChange={(provider) => provider !== null && aoMudar(provider)}
        itemToStringLabel={(provider: Provider) => NOMES_IA[provider]}
      >
        <SelectTrigger
          variant="ghost"
          size="sm"
          className="w-auto rounded-full font-medium"
          title={`IA: ${DESCRICOES[valor].nome}`}
          // O nome contém o texto à vista (critério "rótulo no nome"): "IA: Claude".
          aria-label={`IA: ${NOMES_IA[valor]}`}
        >
          <SelectValue className="flex items-center gap-1.5">
            {(provider: Provider) => (
              <>
                <MarcaIa provider={provider} />
                {NOMES_IA[provider]}
              </>
            )}
          </SelectValue>
        </SelectTrigger>
        <SelectPopup alignItemWithTrigger={false}>
          {opcoes.map((provider) => (
            <SelectItem key={provider} value={provider}>
              <span className="flex items-center gap-2">
                <MarcaIa provider={provider} />
                {NOMES_IA[provider]}
              </span>
            </SelectItem>
          ))}
        </SelectPopup>
      </Select>
      {modelo}
    </span>
  );
}
