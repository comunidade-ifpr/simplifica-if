# Issue tracker: GitHub

Issues e planos de trabalho vivem no GitHub Issues de `comunidade-ifpr/simplifica-if`. Use o CLI `gh` dentro deste clone.

## Operações

- Criar: `gh issue create --title "..." --body-file <arquivo>`.
- Ler: `gh issue view <numero> --json number,title,body,labels,comments`.
- Listar: `gh issue list --state open --json number,title,body,labels`.
- Comentar: `gh issue comment <numero> --body-file <arquivo>`.
- Aplicar ou remover labels: `gh issue edit <numero> --add-label "..."` ou `--remove-label "..."`.
- Fechar: `gh issue close <numero>`.

Para textos com várias linhas, escreva o conteúdo em um arquivo temporário e use `--body-file`. Consulte [Labels de triagem](./triage-labels.md) para classificar issues.

Quando uma tarefa ou skill pedir registro de plano, especificação ou pendência futura, crie ou atualize uma issue. Ao retomar um trabalho, leia a issue com seus comentários e o PR associado.

## Relações entre issues

Use sub-issues e dependências nativas do GitHub quando disponíveis. Para operações via API, use o ID numérico de banco da issue relacionada, obtido por `gh api repos/comunidade-ifpr/simplifica-if/issues/<numero> --jq .id`.

Se esses recursos não estiverem disponíveis, registre `Part of #<numero>` ou `Blocked by: #<numero>` no início do corpo. Uma issue fica desbloqueada quando todos os bloqueadores estiverem fechados.

## Pull requests como superfície de triagem

**PRs as a request surface: no.** Novas demandas, bugs descobertos e ideias fora do escopo do PR viram issues próprias.
