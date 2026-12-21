# Padrões de código

Critérios de julgamento para a revisão de código em todo o repositório. As instruções obrigatórias de implementação e operação estão no [AGENTS.md](./AGENTS.md); as convenções específicas de Effect 4 estão em [Serviços Effect](./docs/internals/servicos-effect.md).

Regras mecânicas pertencem às verificações automáticas do projeto (`pnpm fmt`, `pnpm lint`, `pnpm typecheck`, testes e `node scripts/validar_base.ts`). A revisão concentra-se nas decisões que dependem de contexto e nos riscos da mudança.

## Simplicidade e desenho

- Avalie a solução a partir do problema e do fluxo real de ponta a ponta, incluindo os callers afetados. Questione complexidade dispensável e capacidades sem necessidade atual.
- Prefira reutilizar o código existente, a biblioteca padrão, recursos nativos da plataforma ou dependências já instaladas antes de escrever uma solução ou acrescentar dependências. Respeite as escolhas arquiteturais do `AGENTS.md` (fronteira de módulos, serviços Effect e transportes finos).
- Prefira a menor solução que preserve correção, clareza e contratos. Elimine código e camadas dispensáveis; entre alternativas do mesmo tamanho, escolha a que trate corretamente os casos de borda.
- Introduza abstrações quando resolverem uma necessidade atual e reduzirem a complexidade para os callers; justifique a variação ou o conhecimento que concentram. Um módulo deve esconder complexidade atrás de uma interface pequena, com conhecimento e decisões próximos de quem os governa.
- Correções tratam a causa comum: busque todos os callers da função alterada e corrija o ponto compartilhado quando a mesma falha atingir caminhos irmãos.
- Simplificações deliberadas com um teto conhecido (como lock global, busca O(n²) ou heurística ingênua) deixam um comentário próximo indicando esse teto e o caminho de evolução.
- Simplicidade preserva validação nas fronteiras de confiança, tratamento de falhas que evita perda de dados, privacidade (sem vazar dados pessoais ou caminhos sensíveis em logs, erros ou na base pública), acessibilidade, calibração no ambiente real e requisitos explícitos da tarefa.

## Documentação de código

A documentação integra a interface do módulo: registre o que nomes e tipos não revelam, como intenção, invariantes, ordem das operações, modos de falha, configuração necessária e características relevantes de desempenho.

Para fluxos de domínio pouco óbvios, integrações e pontos de fronteira importantes, prefira blocos narrativos concisos em português. Explique o que chega, por que a decisão existe, quais caminhos podem seguir e o que o sistema deliberadamente evita. Registre razões, premissas e tradeoffs em vez de repetir a implementação.

Use docstrings em módulos e símbolos públicos quando o contexto se perderia; visibilidade pública, sozinha, não exige comentário. Comentários inline são curtos e explicam detalhes técnicos locais que o código não torna evidentes. Toda supressão de lint ou de diagnóstico precisa explicar o motivo. O código deve permanecer legível por si só.

Mantenha a documentação perto do conhecimento que explica e atualize-a quando o comportamento mudar.

## Vocabulário e idioma

- Identificadores, mensagens de erro, textos visíveis para a pessoa e documentação do projeto são escritos em português, com acentuação correta.
- Exceção: o código copiado do T3 Code (`packages/motor/src/t3`, `apps/server/src/t3`, `packages/effect-acp`, `packages/effect-codex-app-server`, `apps/desktop/scripts/t3`, registrado em [docs/upstream-t3.md](./docs/upstream-t3.md)) permanece como veio, em inglês.
- Mantenha a consistência com o vocabulário do app e da base (por exemplo, **tarefa**, **skill**, **módulo**, **pasta de trabalho**, **revisão de PPC**, **ficha**).
