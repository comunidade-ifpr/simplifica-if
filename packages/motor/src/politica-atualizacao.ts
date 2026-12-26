/**
 * O atributo de atualização da política de fábrica (M1.10), num módulo sem dependências: o processo
 * principal do desktop (sem Effect) o importa para resolver a proxy do feed, e `politica.ts` o põe no
 * `POLITICA_FABRICA`, onde o Effect Schema o confere.
 *
 * - `feed`: a pasta do manifesto do canal, com `{canal}`. Hospedagem decidida em 16/11/2026: GitHub
 *   Releases do próprio repositório, por link direto, sem a API (`feedGitHub("dono/repo")` de
 *   `@simplifica-if/atualizacao/hospedagem` dá
 *   `https://github.com/<dono>/<repo>/releases/download/canal-{canal}/`). Os apps instalados o levam
 *   dentro: mudar de endereço pede uma versão de transição, publicada ainda no antigo.
 * - `canal`: o padrão, `beta` no piloto; a pessoa troca em "Configurações › Atualizações".
 * - `canaisPublicados`: os canais que já têm manifesto, os que a tela oferece. O `estavel` entra aqui
 *   quando a primeira promoção sair; antes, quem o escolhesse só veria erro.
 * - `chavesPublicas`: a linha base64 de cada chave pública minisign aceita (`pnpm fabrica gerar-chave`), para a
 *   base e para a versão do app: a principal, que assina, e a reserva, guardada em outro lugar. Perdida a principal, a fábrica assina com
 *   a reserva, e os apps instalados a aceitam. Chave vazada sai da lista, numa versão nova do app.
 */
export const ATUALIZACAO_FABRICA = {
  feed: "https://github.com/comunidade-ifpr/simplifica-if/releases/download/canal-{canal}/" as string | null,
  canal: "beta" as "beta" | "estavel",
  canaisPublicados: ["beta"] as ReadonlyArray<"beta" | "estavel">,
  chavesPublicas: [
    // principal (DCFED7DC0E125820)
    "RWQgWBIO3Nf+3IlHeofa75IY4yBwYITFfLmo/wKfoV7jYvi2HfcwfSNw",
    // reserva (0232EBC53AC491F6)
    "RWT2kcQ6xesyAuai3jDt/ybWURfnZwIqnaQzG6nVhFa3+chGouDNhJX5",
  ] as ReadonlyArray<string>,
};
