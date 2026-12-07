# Planos

Planos vivos do projeto: decisões, o que está em `main` e o que falta. O trabalho concluído sai do plano e fica no histórico do git.

| Plano | Escopo | Situação |
|---|---|---|
| [app-simplifica-if.md](app-simplifica-if.md) | App desktop Simplifica IF até o Marco 2: decisões, arquitetura, situação dos marcos e o que falta | Marcos M0 e M1 em `main`, salvo assinatura, feed de produção, avaliação real com Codex e Antigravity e o piloto; Marco 2 por fazer |
| [arquitetura-base.md](arquitetura-base.md) | Base de conhecimento, `packages/kb`, CLI `kb` e MCP: IDs canônicos, banco derivado, proveniência, vigência | Em `main`; em aberto as revisões humanas e jurídicas |
| [multitarefa.md](multitarefa.md) | Multitarefa no app: o painel do app (Ler, Conversar, Pasta; a busca na paleta), a conversa ao lado com o contexto da tela, a bandeja "Em andamento", o limite da assinatura com a troca de IA, a continuidade ao reabrir, o modo compacto e a conferência ao salvar ao lado do Word, o Comparar normas e as várias janelas; [mockups](multitarefa-mockups.html) | Decisões de 27/11/2026; as dez etapas em `main`, com as correções da revisão de conjunto; a dividir arquivos grandes e a conferir no Word e no Electron de verdade |
| [navegacao.md](navegacao.md) | Navegação: o trilho com os lugares do app, a lista "Seus trabalhos" (as revisões com as conversas delas e as conversas livres, com o estado na linha) e a regra de largura no notebook; [mockups](navegacao-mockups.html) | Decisões de 30/11/2026; etapa 1 (a conversa abre na origem) em `main`; etapas 2 a 5 por fazer |
| [revisao-ppc.md](revisao-ppc.md) | Revisão de PPC: fichas locais com escopo estreito vs. cruzamentos transversais, tratamento separado na UI com múltiplas evidências e remoção dos comentários no Word (fluxo centrado no leitor Markdown) | Decisões de 06/12/2026 (Decisão 7 = Opção B); etapas 1 a 4 implementadas na árvore de trabalho |
| [tarefas.md](tarefas.md) | Tarefas do app: tarefa, skill e módulo, o manifesto da tarefa, o catálogo no canal e a "Revisar um PPC" como módulo | Decisões de 26/11/2026; etapas 1 (catálogo de tarefas), 3 (conversa por tarefa) e 4 (limpezas da revisão) implementadas na árvore de trabalho, sem commit; etapas 2, 5 e 6 por fazer |

Documentos de apoio:

| Documento | Para quê |
|---|---|
| [upstream-t3.md](../upstream-t3.md) | Código copiado do T3 Code: origem, commit e adaptações |
| [guia-simplifica-mcp.md](../guia-simplifica-mcp.md) | Guia de uma página para usar o `simplifica-mcp` fora do app, no app de IA que a pessoa já usa |
| [packages/motor/README.md](../../packages/motor/README.md) | Como cada provider recebe o MCP, detecção, armadilhas |
