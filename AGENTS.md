# Instruções para agentes

Este é o repositório do **Simplifica IF**, um app desktop para os servidores do IFPR que entrega à IA da assinatura de cada pessoa (Claude, ChatGPT ou Gemini) a base de conhecimento do Instituto e tarefas prontas sobre ela. O repositório reúne o app, a base publicada, o catálogo de tarefas e skills do app, e as ferramentas de curadoria.

## Mapa

- `apps/desktop`: processo principal do Electron; sobe o servidor local e abre a interface (`pnpm app:dev`).
- `apps/server`: servidor local em Effect (motor de conversa, MCP `ifpr` por HTTP, RPC da base, pastas de trabalho, relatos, atualização).
- `apps/web`: interface em React 19 + TanStack Router + Tailwind 4.
- `modulos/<nome>/` (em `apps/server`, `apps/web`, `apps/desktop` e `packages/contratos-app`): fluxo de uma tarefa com tela, RPC e tabelas próprias (hoje: `revisao-ppc`).
- `packages/kb`: núcleo da base (citações, vigência, `kb.sqlite`, CLI `kb`).
- `packages/mcp`: `simplifica-mcp` (ferramentas `ifpr` somente leitura + `etapa`), no app e como executável avulso.
- `packages/motor`: motor de conversa com drivers por IA (Claude Agent SDK, `codex app-server`, `agy acp`).
- `packages/ppc`, `packages/docx`, `packages/pdf`: conversão de `.docx`/`.odt`/`.pdf` em Markdown, pré-conferência e revisão de PPC.
- `packages/contratos-app`: contratos RPC entre interface e servidor.
- `packages/atualizacao`: manifesto do canal, assinatura minisign e pacotes da base/skills.
- `packages/effect-acp`, `packages/effect-codex-app-server`: copiados do T3 Code ([docs/upstream-t3.md](docs/upstream-t3.md)).
- `base-conhecimento/`: fonte publicada da base (normas, registros institucionais JSON, PPCs, CNCT, fichas de revisão de PPC).
- `catalogo/`: dados distribuídos ao app (`tarefas/<id>.yaml`, `skills/<nome>/`, `skills/retiradas.yaml`).
- `.agents/skills/`: skills de curadoria do repositório (nunca vão para o app; `.claude/skills` é symlink).
- `scripts/`: pipeline da base (`gerar_base.ts`, `validar_base.ts`), importação, fábrica de atualização e avaliação.

## Fase do projeto

- O app está em desenvolvimento pré-piloto. Refatorações que deixem o código mais claro, simples ou coeso são desejadas no código que a tarefa já toca, mesmo que a issue não as peça: renomear conceitos, remover código morto e caminhos antigos, consolidar duplicações e ajustar os testes junto. Refatorações fora desse escopo viram issues novas.
- Não preserve compatibilidade de código interno: serviços, handlers RPC, componentes, tipos e nomes podem mudar sem aliases, wrappers ou camadas de transição.
- **Exceções de compatibilidade:**
  - **Migrações do `conversas.sqlite`** (`apps/server/src/persistencia/migracoes/`): toda mudança de schema entra em migração nova registrada em `Banco.ts`, com teste de upgrade em [apps/server/test/migracoes.test.ts](apps/server/test/migracoes.test.ts) (desde a migração 2).
  - **IDs permanentes publicados:** IDs canônicos de normas e PPCs, `id` de tarefas em `catalogo/tarefas/` (use `situacao: descontinuada` para aposentar) e nomes retirados em `catalogo/skills/retiradas.yaml`.
  - **Compatibilidade de versão do canal/banco** (`versao_esquema` do `kb.sqlite` e `versao` de skills do app).

## Revisão de código

- Ao revisar código, leia [CODING_STANDARDS.md](CODING_STANDARDS.md) para os critérios que exigem julgamento e [docs/internals/servicos-effect.md](docs/internals/servicos-effect.md) quando a mudança tocar código Effect.

## Fluxo de trabalho: issue → branch → PR → merge

O estado do trabalho e o histórico de planos vivem no GitHub (issues e PRs), não em arquivos locais, máquinas, threads ou assistentes.

- **Issue primeiro.** Toda tarefa tem uma issue com o problema ou objetivo e como saber que terminou. A issue pode reunir mudanças em vários lugares quando todas resolvem o mesmo problema, e detalhes desse problema entram nela em vez de virar issues próprias. Ideias que surgem no caminho, extensões adiadas e bugs fora do escopo viram issues novas, não entram na branch atual; refatorações no código que a tarefa já toca são a exceção descrita em _Fase do projeto_.
- **Uma issue, uma branch `<número>-<slug>`, um worktree, um PR.** Mantenha o checkout principal sempre na `main` (para `merge --ff-only` e correções triviais de documentação) e trabalhe em cada issue em um worktree próprio (criado pelo T3 Code ou com `gh issue develop <n> --name <n>-<slug> --base main && git worktree add ../<n>-<slug> <n>-<slug>`). Mantenha no máximo 2–3 PRs/worktrees ativos e remova o worktree após o merge.
- **Ambiente em worktrees.** `tmp/kb.sqlite` e `.env.local` ficam fora do Git: rode `pnpm kb:compilar` no worktree (ou aponte `SIMPLIFICA_KB`) quando precisar do banco compilado, e copie/linke `.env.local` apenas para scripts que usam segredos (`scripts/configuracao.ts`). Rode `pnpm app:dev` em apenas um worktree por vez, pois todos compartilham a porta `5190` (`strictPort`) e a pasta `~/Library/Application Support/Simplifica IF (dev)`.
- **PR draft desde o primeiro push**, com `Closes #<n>` no corpo: `git push -u origin HEAD && gh pr create --draft --fill --body "Closes #<n>"`. Para continuar em outra máquina ou outra thread: `gh pr checkout <pr>`.
- **Push antes de largar.** Não deixe trabalho só numa máquina ou thread. Commit `wip:` vale. Decisões relevantes vão como comentário curto no PR, para a próxima sessão ou outro desenvolvedor/agente ler o PR em vez de reconstruir a conversa.
- **Code review por subagente antes do merge.** Com a implementação pronta, um subagente sem o contexto da conversa revisa `git diff main...<branch>` contra a issue, seguindo [CODING_STANDARDS.md](CODING_STANDARDS.md) (e [docs/internals/servicos-effect.md](docs/internals/servicos-effect.md) quando houver Effect). Passe a issue e o diff, não a sua conclusão. Corrija os achados na branch e registre no PR o que foi corrigido e o que ficou de fora, com o motivo.
- **Validação local antes do merge.** Depois do review, transforme os `wip:` em commits com mensagem final, atualize a branch sobre `origin/main` e, sem alterações locais, execute as verificações direcionadas da área alterada (formatação, lint, typecheck e testes afetados — ou `pnpm check` quando o usuário pedir). Com elas verdes, publique esse SHA como head do PR (`git push --force-with-lease`) e registre no PR o SHA e o resultado; qualquer commit posterior exige nova execução.
- **CI verde antes do merge.** A validação direcionada não roda tudo: espere o CI do PR passar no SHA validado (`gh pr checks <pr> --watch`; o job "Executável" só roda em tag ou disparo manual, e no PR aparece como pulado). Se ele falhar por algo que já vem da `main`, a correção da `main` entra primeiro, em issue e PR próprios; não faça merge sobre CI vermelho.
- **Merge por fast-forward local, depois do review, da validação e do CI verdes.** O fast-forward integra exatamente o SHA validado; squash ou "Rebase and merge" do GitHub geram outro SHA: `git switch main && git pull --ff-only && git merge --ff-only <branch> && git push && git push origin --delete <branch>`. O GitHub marca o PR como merged e fecha a issue automaticamente.
- Correções triviais (texto, documentação) podem ir direto na `main`; confira depois o CI dela (`gh run list --branch main --limit 1`).

## Guias sob demanda

Leia o guia correspondente antes de operar em cada área:

| Quando a tarefa envolver… | Leia antes |
|---|---|
| Operar GitHub Issues | [docs/agents/issue-tracker.md](docs/agents/issue-tracker.md) |
| Classificar ou triar issues | [docs/agents/triage-labels.md](docs/agents/triage-labels.md) |
| Revisar código | [CODING_STANDARDS.md](CODING_STANDARDS.md) |
| Escrever ou revisar código Effect 4 | [docs/internals/servicos-effect.md](docs/internals/servicos-effect.md) e [`.repos/effect/LLMS.md`](.repos/effect/LLMS.md) |
| Consultar a base, citar normas/PPCs ou avaliar respostas | [docs/agents/consulta-base.md](docs/agents/consulta-base.md) |
| Curar `base-conhecimento/` (normas, PPCs, metadados, fichas) | [docs/agents/curadoria-base.md](docs/agents/curadoria-base.md) |
| Criar ou editar skills e tarefas (`catalogo/`, `.agents/skills/`) | [base-conhecimento/docs/desenvolvimento-skills.md](base-conhecimento/docs/desenvolvimento-skills.md) |
| Depurar erros ou traces do app | [apps/server/README.md](apps/server/README.md#depurar-pelo-código-do-erro) |

## Invariantes do repositório

- **Base e privacidade:** consulte a base por `pnpm kb` (nunca navegue por manifestos/índices) e abra o arquivo apontado antes de citar. A base é pública: nunca inclua CPF, RG, celular, matrícula, SIAPE, e-mail particular ou URL interna/pré-assinada (`validar_base.ts` barra os automatizáveis; e-mail particular sai à mão). Após alterar `base-conhecimento/`, rode `node scripts/gerar_base.ts`, `node scripts/validar_base.ts`, se mexeu em normas, stubs ou relações, `pnpm exec vp test run --project pacotes packages/kb` e, se afetar o banco, `pnpm kb:compilar`.
- **Skills e tarefas:** `catalogo/skills/` viaja ao app (toda edição sobe `versao`; retirada exige `catalogo/skills/retiradas.yaml`); `.agents/skills/` fica só no repo (sem bloco `simplifica:`). Após mexer em `catalogo/` ou `.agents/skills/`, rode `node scripts/validar_base.ts`.
- **Módulos:** o núcleo não importa de `modulos/` e um módulo não importa de outro. Exceções existem apenas nos arquivos de composição listados em [ferramentas/oxlint-plugin/modulos.ts](ferramentas/oxlint-plugin/modulos.ts) (enforçado pelo `pnpm lint` e por teste da raiz). Tabelas de módulo usam o nome dele como prefixo (`revisao_ppc_*`). Não crie registro genérico de módulos antes de existir um segundo módulo.
- **Código e Effect:** TypeScript em tudo, rodando no Node de `.node-version`; regras compartilhadas entre `scripts/` e o app moram em `packages/kb` (que nunca importa de `scripts/`). Capacidades moram em serviços Effect e os transportes (RPC, MCP, CLI, scripts) são casca fina. Identificadores, mensagens e comentários em português (salvo código copiado do T3). `.repos/effect` é referência somente leitura — nunca edite nem importe de lá (`pnpm sync:repos` ao atualizar o `effect`).

## Ferramentas, validação e depuração

- **Nunca use `npx`** nem rode `oxfmt` ou `prettier` direto: use `pnpm`, `pnpm exec` e sempre `pnpm fmt` (que respeita os diretórios de dados e ignora Markdown/JSON/YAML).
- **Validação direcionada no dia a dia:** rode a menor suíte que exercite o comportamento alterado — `pnpm fmt`, `pnpm lint`, `pnpm typecheck`, `pnpm exec vp test run <arquivo>` (ou `pnpm --filter <pacote> test`, ex.: `pnpm --filter @simplifica-if/docx --filter @simplifica-if/ppc test` para conversão `.docx`, cujos gabaritos em `packages/ppc/test/fixtures/conversao-docx/` travam a saída byte a byte) e `node scripts/validar_base.ts` quando mexer em `base-conhecimento/` ou `catalogo/`. Para alterações só de documentação, confira que não há links quebrados nem erro de validação.
- **Checagem completa sob demanda (`pnpm check`):** roda o conjunto do CI (`fmt:check`, `lint`, `typecheck`, `kb:compilar`, `test`, `test:base`, `test:browser`, `mcp:smoke` e `validar_base.ts`). Execute `pnpm check` somente quando o usuário pedir — a IA pode sugerir quando valer a pena (ao fechar uma fase maior ou antes de publicar). Em trabalho dividido em passos/commits, mantenha cada commit verde com as verificações direcionadas.
- **Qualidade de testes:** ao corrigir um bug, acrescente uma regressão pelo fluxo real e confirme a falha antes da correção quando viável. Evite testes de ausência frágeis (que prendem texto pontual ou CSS); prefira testar o invariante positivo ou o contrato. Reutilize resultados sobre o mesmo código, repita verificações afetadas após novas mudanças e informe comandos executados, resultados e limitações (testes pulados não contam como aprovação).
- **Depurar o app:** logs de dev no macOS ficam em `~/Library/Application Support/Simplifica IF (dev)/logs`; nada sai da máquina. Com o código de 8 caracteres do erro (`codigo=` no log ou "Detalhes técnicos"), rode `pnpm traces --codigo ABCD1234` (mais opções em [apps/server/README.md](apps/server/README.md#depurar-pelo-código-do-erro)).

## Documentação e commits

- **Documentação:** ao concluir uma issue que altere arquitetura, contratos, regras de negócio, módulos ou migrações, leve as decisões permanentes para `docs/` ou para o `README.md` do pacote/app afetado. Comentários de código e testes explicam a regra, em vez de citar números de issue.
- **Commits:** mensagens explicativas em português, não apenas uma linha curta — primeira linha objetiva com o resumo da mudança, seguida de corpo explicando contexto, principais alterações e validação feita quando houver. Não adicione `Signed-off-by:` (DCO) nem `Co-Authored-By:` de IA nos commits gerados por agentes.
