# Desenvolvimento de Skills e Tarefas

## Papel das Skills

As skills são procedimentos operacionais para agentes de IA. Elas transformam uma tarefa recorrente em fluxo reprodutível, com prompts, scripts, testes e artefatos de apoio.

Há dois lugares para skill, e cada skill mora num só:

- **`catalogo/skills/<nome>/` — skills do app** (ex.: `verificar-fundamentacao-normativa`): viajam para o app, que não tem o repositório, nem terminal, nem a CLI `kb`. O texto só usa as ferramentas MCP `ifpr` e os arquivos da própria skill.
  - Toda skill dali tem o bloco `simplifica:` no front matter do `SKILL.md`, **apenas** com campos da skill: `versao` (`X.Y.Z`), `app_minimo`, `base_minima`, `ferramentas`, `arquivos` e `etapas`. Outro campo ali (título, área, entradas — que pertencem à tarefa) é erro no `validar_base.ts` e no build do desktop.
  - Acrescente a `simplifica.arquivos` todo arquivo novo que o texto cite.
  - **Toda edição sobe a `versao`:** o app só troca uma skill pela de versão maior, e a fábrica recusa publicar conteúdo novo com a versão anterior.
  - Essas skills não são skills do agente neste checkout: teste pelo app (`pnpm app:dev`, que lê `catalogo/` direto) ou por `pnpm avaliacao:skill`.
- **`.agents/skills/<nome>/` — skills de manutenção do repositório** (ex.: `revisar-conversao-ppc`): rodam no checkout, com a CLI `kb`, os scripts e o git, e nunca vão para o app (`.claude/skills` é symlink para cá). Não têm o bloco `simplifica:` (tê-lo ali é erro no `validar_base.ts`). Leia antes o `README.md` da skill, quando existir, e rode a regeneração ou validação que ele indicar.

### Retirada de uma skill já publicada

Para tirar do app uma skill já publicada, apagar a pasta não basta (a versão do instalador continua nos computadores): apague a pasta e acrescente o nome a `catalogo/skills/retiradas.yaml`, que é somente de acréscimos (formato no próprio arquivo e em [`packages/atualizacao/src/retiradas.ts`](../../packages/atualizacao/src/retiradas.ts)). Um nome retirado não volta.

## Catálogo de Tarefas (`catalogo/tarefas/`)

O cartão do app é a **tarefa**, um arquivo `catalogo/tarefas/<id>.yaml` (schema `ManifestoTarefa` em [`packages/mcp/src/tarefas.ts`](../../packages/mcp/src/tarefas.ts)): título, resumo, área, público, mantenedor, situação e o campo `abre`, que é exatamente uma de:

- `link`: somente `https`; abre no navegador;
- `conversa`: traz `pedido`, `entradas` do formulário e, se houver, `skill` (`abre.conversa.web: false` retira busca e leitura web);
- `modulo`: um dos módulos do app em [`packages/mcp/src/modulos.ts`](../../packages/mcp/src/modulos.ts).

Regras do catálogo:

- A conversa aberta por um cartão leva somente a skill da tarefa (ou nenhuma); a conversa livre leva todas as skills.
- Uma tarefa `experimental` só aparece e só abre conversa no canal beta.
- Uma skill do app sem tarefa viaja sem cartão, disponível apenas nas conversas livres (`validar_base.ts` emite aviso, para garantir que é escolha deliberada).
- O `id` é o nome do arquivo e é **permanente** (as conversas gravadas o referenciam): para retirar uma tarefa do catálogo sem perder o título de conversas antigas, mude `situacao` para `descontinuada`.
- O catálogo viaja inteiro pelo canal de atualização e o app o troca de uma vez: tarefa cujo arquivo sai do repositório some do app, e tarefa não tem versão.
- Não invente URL de link nem campo novo: campo só entra no schema junto com quem o consome.

## Integração com a Base

A Base de Conhecimento local em `base-conhecimento/` é a fonte de verdade para normas, metadados institucionais, PPCs de referência e catálogos. Antes de duplicar conteúdo normativo dentro de uma skill, verifique pela CLI `kb` (skill do repositório) ou pelas ferramentas `ifpr` do `simplifica-mcp` (skill do app) se o dado já está na base.

Ao criar ou revisar uma skill:

1. Defina quais comandos `kb` ou ferramentas `ifpr` a skill usa para consultar a base.
2. Prefira referências por ID canônico e `path` em vez de texto copiado.
3. Quando a skill precisar funcionar instalada em outro projeto sem a base completa, documente quais dados foram empacotados e qual é a origem.
4. Inclua testes ou validações que indiquem quando uma base gerada, índice ou cópia empacotada ficou desatualizada.

## Convenções

- Cada skill deve ter `SKILL.md`.
- Cada skill com fluxo próprio deve ter `README.md`.
- Scripts de skill devem ficar dentro da própria pasta da skill.
- Dados canônicos compartilhados devem ficar na base, não dentro da skill, salvo quando houver motivo de portabilidade.
- Prompts devem orientar o agente a declarar lacuna ou `INCONCLUSIVO` quando uma norma necessária não estiver disponível na base ou no contexto enviado.

## Validação

Depois de mexer em `catalogo/` ou `.agents/skills/`:

```bash
node scripts/validar_base.ts
```

O `validar_base.ts` confere o schema das tarefas e das skills, a skill e o módulo citados, as retiradas, os dados pessoais (inclusive em `.agents/skills/`) e as fichas da tarefa "Revisar um PPC" (`base-conhecimento/revisao-ppc/`). Regras compartilhadas ficam em `packages/kb` e são importadas como `@simplifica-if/kb/...`.
