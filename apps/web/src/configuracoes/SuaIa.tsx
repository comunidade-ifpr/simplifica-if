/**
 * "Configurações › Sua IA": os cartões das IAs (instalar, entrar, o estado de cada uma e "Não usar no app") e,
 * abaixo deles, o aviso de uso recolhido.
 */
import { AvisoUso } from "../components/AvisoUso.tsx";
import { CartaoProvider } from "../components/CartaoProvider.tsx";
import { useEstadoConexao } from "../contexto.tsx";
import { PROVIDERS } from "../providers.ts";
import { usePreferencias } from "../tarefas/perfil.ts";

export function SuaIa() {
  const semServidor = useEstadoConexao().fase === "sem-servidor";
  const { preferencias, usarIa } = usePreferencias();
  return (
    <>
      {semServidor ? null : (
        <>
          {/* Os cartões lado a lado enquanto cabem com uns 14rem cada; senão, um abaixo do outro. */}
          <div className="grid grid-cols-[repeat(auto-fill,minmax(14rem,1fr))] gap-4">
            {PROVIDERS.map((provider) => (
              <CartaoProvider
                key={provider}
                provider={provider}
                uso={{
                  usada: !(preferencias?.iasDesligadas ?? []).includes(provider),
                  aoMudar: (usar) => void usarIa(provider, usar),
                }}
              />
            ))}
          </div>
          <p className="max-w-prose text-muted-foreground text-small">
            "Não usar no app" só tira a IA da escolha das conversas: a conta continua conectada no computador. Para sair
            da conta de vez, use o próprio programa da IA.
          </p>
        </>
      )}
      <AvisoUso forma="recolhido" />
    </>
  );
}
