# Plano da revisão de PPC: fichas focadas, cruzamentos e fluxo centrado em Markdown

Situação em 06/12/2026. Plano aprovado com Decisão 7 = Opção B (remoção completa de cópia comentada, acompanhamento de salvamento e janela compacta) e sem compatibilidade legada. Etapas 1 a 4 implementadas na árvore de trabalho.

Complementa o [plano do app](app-simplifica-if.md), o [plano das tarefas](tarefas.md) (onde "Revisar um PPC" virou módulo) e o [plano de multitarefa](multitarefa.md) (cuja parte de cópia comentada e acompanhamento de salvamento no Word é substituída por este plano).

## Problema

O diagnóstico de uma revisão real completa (PPC Técnico em Radiologia — Subsequente, Campus Curitiba) expôs três acoplamentos que prejudicam tanto a qualidade dos achados quanto a experiência de uso:

1. **Blocos largos demais e vazamento de escopo entre critérios.**
   Entre cada ficha e as seções do PPC existem hoje duas camadas grossas: `topicos.json` (onde `concepcao_metodologias` junta `concepcao_pedagogica`, `organizacao_curricular` e `ensino_pesquisa_extensao`) e `TEMAS` em `packages/ppc/src/temas.ts` (que junta dois tópicos no mesmo bloco `tematico`). Na revisão de Radiologia, o bloco `tematico-08` entregou 12 seções juntas (de `2.1.1 Contexto histórico` a `7.1.4 Inovação`) para 5 critérios. O resultado foi duplo:
   - **Vazamento:** `concepcao-ept` (*Concepção de EPT explicitada*) apontou a Resolução CNE/CEB nº 6/2012 revogada na seção `5.2 METODOLOGIAS`, repetindo um achado já capturado pelo verificador em código em `base-legal-identidade`.
   - **Encurtamento:** o bloco estourou o teto de 30.000 caracteres (`LIMITE_SECOES_J`) e **todas as 12 seções foram encurtadas proporcionalmente**, inclusive o final da própria seção `3 CONCEPÇÃO DO CURSO`. O mesmo ocorreu em blocos `focal` largos (`focal-01-1`: 11 seções encurtadas; `focal-06-1`: 13).
   - O `kb` já classifica o PPC em tipos finos de seção (`packages/kb/src/ppcs/secoes.ts`, alinhados ao art. 28 da Res. CNE/CP nº 2/2026), mas as fichas não apontam diretamente para eles.

2. **Critérios transversais tratados como pendências pontuais.**
   Os critérios que cruzam duas ou mais seções (`cruzamento-*`) são onde a revisão encontra contradições críticas — em Radiologia, `cruzamento-estagio` e `cruzamento-carga-horaria` encontraram divergências objetivas entre `1.1 Dados gerais` (1200h, 4 semestres), `5.4 Matriz` (1600h, 3 semestres), `5.8 Atividades complementares` e `5.9 Estágio`, devolvendo 5 trechos de seções distintas. Porém:
   - `packages/ppc/src/revisao-previa.ts` corta para `trechos.slice(0, 1)` (herança da cópia comentada no Word, para não criar múltiplos balões) e `PendenciaRevisao` só carrega um único `trecho` e uma única `secao`. Quatro das cinco provas se perdem.
   - Na UI, "Coerência do conjunto" é apenas o 12º item de `NavTemas`, e o cartão mostra a contradição como se pertencesse a uma única seção.
   - Além disso, 7 dos 9 `cruzamento-*` produziram `a_conferir` genéricos (julgamentos amplos de coerência pedagógica sobre resumos parciais), diluindo o sinal das contradições concretas.

3. **Cópia comentada no Word drena complexidade e limita a UX.**
   Grande parte do código do módulo existe apenas para gerar, versionar, proteger contra sobrescrita e regravar um `.docx` com balões de comentário (`packages/docx/src/comentarios.ts`, `CopiasComentadas.ts`, `regravarCopia`, `SUFIXO_REVISAO_PREVIA`, `LocalNoDocumento`, `marcasDaCopia`, limites de 1 balão por pendência, travas de arquivo no Windows). Ao mesmo tempo, o app já possui um leitor de PPC em Markdown (`LeitorRevisao.tsx`) com anotações coloridas clicáveis, índice de seções com indicadores e sincronização bidirecional com a lista — mas esse leitor ainda aparece como ação secundária ("Ver PPC") atrás de "Corrigir no Word".

## Decisões (06/12/2026)

1. **Dois eixos ortogonais para as fichas: *escopo* e *execução*.**
   Os 4 modos atuais (`hibrido`, `focal`, `tematico`, `transversal`) misturam *onde a ficha olha* com *como o app a executa*. Passamos a separar:
   - **Escopo** (`local` | `transversal`): governa o que a IA lê, o contrato de evidências e a apresentação na UI.
   - **Execução** (`hibrido` | `ia`): detalhe interno de verificação (hoje todas as 12 fichas com verificador em `packages/ppc/src/verificadores/registro.ts` podem escalar para a IA — não existe modo `codigo` puro). Desaparece a distinção `focal` vs. `tematico`.

2. **Fichas locais têm escopo estreito e explícito, executadas em lotes isolados com conferência em código.**
   - Cada ficha local declara diretamente `escopo.secoes` (tipos finos do `kb`) e `escopo.estruturas` (substituindo heurísticas implícitas de `comumDoBloco` em `estrutura.ts`).
   - Em vez de disparar uma sessão por combinação exata de `secoes` (o que dobraria de ~16 para ~30+ sessões e adicionaria ~100k–140k tokens de system prompt/contexto no Codex e no Gemini, além de penalizar latência com `PARALELISMO = 2`), o planejador agrupa fichas locais do mesmo `tema_ui` em **lotes de até ~5–6 fichas ou teto de ~30–35k caracteres de seções únicas** (quebrando em segundo lote só quando estourar o teto; ementário segue em bloco próprio).
   - **A garantia contra vazamento é determinística, em código:** `alvos[fichaId]` em `packages/ppc/src/revisao-ia/conferencia.ts` contém **estritamente** as seções do `escopo.secoes` daquela ficha (mais as `estruturas` dela). Se `concepcao-ept` tentar citar um trecho da `5.2 METODOLOGIAS`, `conferirResposta` recusa. O prompt reforça a fronteira por ficha.

3. **Separação `concepcao_pedagogica` vs. `metodologias` na taxonomia de seções.**
   Nos 102 PPCs técnicos da base, 62/102 (~61%) têm títulos distintos para Concepção e Metodologias; 2/102 juntam ambos num título misto; 29/102 (maioria 2013–2017) não têm nenhum dos dois títulos; e 2 PPCs repetem cabeçalhos `Metodologia` dentro do ementário. Portanto:
   - `packages/kb/src/ppcs/secoes.ts` separa `metodologias` de `concepcao_pedagogica`, respeitando `RE_ROTULO_EMENTARIO` e atualizando `SECOES_ESPERADAS` (`pre-conferencia.ts`) e `sinonimos.yaml`.
   - Títulos mistos (ex.: *"Pressupostos pedagógicos e orientações metodológicas"*) entram como seção elegível para ambos os escopos sem deixar nenhum vazio.
   - Se a seção do escopo existir no PPC (caso de Radiologia), a ficha julga estritamente aquela seção; o fallback controlado por termos (`consultas`) só entra quando o tipo de seção não existir no PPC.

4. **Fichas transversais declaram `pontas` e `estruturas`, rodam em 2 blocos e preservam múltiplas evidências.**
   - Um critério só é `transversal` quando exige comparar duas ou mais partes distintas do PPC. Ele declara `subtipo` (`consistencia` | `coerencia`), `pontas` (tipos de seção) e `estruturas` (`quadro_identificacao`, `matriz_tsv`, `indice_ementario`).
   - Em vez de um bloco único sobrecarregado, os transversais rodam em **2 blocos**: `transversal-consistencia` (contradições objetivas: carga horária × duração × horário, estágio ao longo do PPC, vagas × infraestrutura) e `transversal-coerencia` (coerência pedagógica com rubrica exigindo conflito/lacuna nomeada entre itens concretos, evitando `a_conferir` genéricos).
   - Remove-se `trechos.slice(0, 1)` em `revisao-previa.ts`: todas as evidências conferidas são preservadas em `PendenciaRevisao.evidencias[]`.

5. **Tratamento separado na UI para locais e cruzamentos — pensando em 1366×768.**
   - Tanto `NavTemas` (≥ 960 px) quanto `SeletorTema` (< 960 px — que é o que aparece em notebooks 1366×768 assim que o painel do PPC abre ao lado!) separam visualmente **Por seção do PPC** de **Cruzamentos entre seções**.
   - `ReguaCriterios` separa visualmente a cobertura por seção dos cruzamentos com um divisor.
   - `LinhaPendencia` renderiza dois formatos: cartão local (1 seção, 1 trecho, 1 `Ver no PPC`) e cartão de cruzamento (cabeçalho com as seções relacionadas, ex. `1.1 Dados gerais ↔ 5.4 Matriz curricular`, e bloco compacto **Pontos comparados no PPC** com `Copiar trecho` e `Ver no PPC` por ponta, reduzindo o recuo fixo de ~100 px em telas estreitas).
   - **Âncoras sob demanda para transversais no Markdown:** para não poluir o texto do PPC com dezenas de etiquetas inline (`cruzamento-carga-horaria (1/4)`, `cruzamento-estagio (1/5)`…), o `LeitorRevisao` exibe permanentemente apenas as anotações **locais**; as pontas de uma pendência **transversal** acendem no Markdown quando aquela pendência está aberta, acompanhadas de uma barra compacta no topo do leitor (`1/4 · 2/4 · 3/4 · 4/4` com salto rápido entre pontas).
   - O painel do PPC **não** abre automaticamente ao clicar numa linha (evita layout shift brusco em 1366×768 quando `NavTemas` vira `SeletorTema`): abre por **Abrir PPC ao lado** ou **Ver no PPC**, e a partir daí sincroniza com os cliques na lista.

6. **Sem comentários no Word: Word apenas como importação; toda a UX gira em torno do PPC em Markdown.**
   - Remove-se integralmente a cópia comentada em `.docx` (`packages/docx/src/comentarios.ts`, `CopiasComentadas.ts`, `regravarCopia`, `arquivoComentado`, `LocalNoDocumento`, `SUFIXO_REVISAO_PREVIA`, `marcasDaCopia`, etapa `"gravando"`).
   - **Abrir PPC ao lado** torna-se a ação principal no `CabecalhoDocumento`.
   - O app **não** edita nem exporta `.docx`: a pessoa edita o PPC no editor que preferir (Word, LibreOffice, Google Docs), usa o app para navegar pelas pendências, consultar normas, copiar trechos/sugestões e exportar o relatório em Markdown, e usa **"Importar nova versão do PPC…"** para reconferir na mesma lista.
   - **Fechamento do ciclo após importar nova versão:** adaptar `revisarDeNovo` para reconferir diretamente sobre o **Markdown já importado na lista** (sem pedir o `.docx` de novo por pendência) e oferecer a ação em lote **"Reconferir com a IA os N pontos marcados como Feito"** assim que uma nova versão for importada.

7. **Acompanhamento de salvamento (`vigia.ts`) e janela compacta (`VistaCompacta.tsx`): removidos por completo (Opção B confirmada).**
   - Remove-se na Etapa 1: cópia comentada, `vigia.ts`, `Acompanhamento.tsx`, `arquivoAcompanhado`, `VistaCompacta.tsx`, `apps/web/src/janela-compacta.ts` e `apps/desktop/src/compacta.ts`. Todo o fluxo de revisão fica dentro da janela principal do app ao redor do leitor Markdown.
   - Sem compatibilidade legada nem código legado: tabelas/colunas descontinuadas saem via migração limpa no `conversas.sqlite`, sem manter campos mortos (`arquivoComentado`, `noDocumento`, `trecho`/`secao` singulares) no contrato.

---

## Modelo de fichas e escopos

### Novo contrato da ficha

```json
{
  "id": "concepcao-ept",
  "titulo": "Concepção de EPT explicitada",
  "escopo": {
    "tipo": "local",
    "secoes": ["concepcao_pedagogica"],
    "estruturas": [],
    "tema_ui": "concepcao_curso"
  },
  "execucao": {
    "modo": "ia",
    "justificativa": "Julgamento conceitual sobre a seção de concepção do curso."
  }
}
```

Para uma ficha transversal:

```json
{
  "id": "cruzamento-carga-horaria",
  "titulo": "Fechamento aritmético entre horário, dias letivos e carga horária",
  "escopo": {
    "tipo": "transversal",
    "subtipo": "consistencia",
    "pontas": [
      "identificacao",
      "carga_horaria",
      "prazo_integralizacao",
      "matriz_curricular"
    ],
    "estruturas": ["quadro_identificacao", "matriz_tsv"]
  },
  "execucao": {
    "modo": "ia",
    "justificativa": "Cruza carga horária, duração e horário entre identificação e matriz."
  }
}
```

### Compatibilidade com `kb.sqlite`, MCP e canal de atualização

Mudar o formato das fichas afeta o `kb.sqlite`, o `simplifica-mcp` e apps já instalados que recebem a base pelo canal de atualização:

- **`VERSAO_ESQUEMA` e `--app-minimo`:** a Etapa 3 sobe `VERSAO_ESQUEMA` em `packages/kb/src/db/esquema.ts` (`14 → 15`) e exige publicar a nova base no canal com `--app-minimo` apontando para o release do app que entende o novo schema (`packages/atualizacao/src/fabrica.ts`), impedindo que apps antigos baixem o JSON novo e caiam silenciosamente no fallback `"tematico"` ou `"Coerência do conjunto"`.
- **`topicos.json`, MCP e `impacto.ts`:** para não quebrar `criterios_revisao_ppc --topico`, `pacote_revisao_ppc <topico>` nem `criteriosAtingidosEm` (`packages/kb/src/normas/impacto.ts`, que usa `topicosFichas.termos_busca`), a tabela `revisao_ppc_fichas_topicos` no `kb.sqlite` continua preenchida a partir do novo mapeamento (`tema_ui` / taxonomia atualizada em `topicos.json`).

### Organização proposta na UI (navegação lateral e `SeletorTema`)

| Bloco na navegação | Item (`tema_ui`) | Tipos de seção principais |
|---|---|---|
| **Por seção do PPC** | Identificação e oferta | `pretextual`, `identificacao`, `formato_oferta`, `carga_horaria`, `prazo_integralizacao`, `requisitos_acesso` |
| | Justificativa e objetivos | `contexto_institucional`, `justificativa`, `objetivos` |
| | Concepção do curso | `concepcao_pedagogica` |
| | Perfil do egresso e CNCT | `perfil_egresso`, `mundo_trabalho` |
| | Organização curricular e matriz | `organizacao_curricular`, `matriz_curricular`, `itinerario_formativo` |
| | Ementário e bibliografias | `ementas` |
| | Estágio, aproveitamento e TFC | `estagio_praticas`, `aproveitamento_estudos`, `certificados_diplomas`, `trabalho_conclusao` |
| | Metodologias e avaliação | `metodologias`, `avaliacao`, `avaliacao_curso`, `acompanhamento_egresso` |
| | Atendimento, inclusão e AEE | `atendimento_estudante`, `acessibilidade_inclusao` |
| | Equipe, gestão e infraestrutura | `corpo_docente`, `gestao_curso`, `infraestrutura` |
| | Base legal e referências | `legislacao`, `referencias` |
| *(divisor)* | | |
| **Cruzamentos** | **Cruzamentos entre seções** | Todas as fichas `escopo.tipo === "transversal"` (`consistencia` e `coerencia`) |

> **Separação UI × IA:** `tema_ui` agrupa lotes com bom aproveitamento de tokens (~14–18 blocos no completo), mas dentro do lote cada ficha tem `alvos[fichaId]` restrito estritamente ao seu `escopo.secoes` e `escopo.estruturas`.

---

## Contratos, evidências múltiplas e UI em Markdown

### Contrato de dados (`packages/contratos-app/src/modulos/revisao-ppc.ts`)

```ts
export const EvidenciaRevisao = Schema.Struct({
  secao: Schema.NullOr(Schema.String),
  trecho: Schema.String,
  /** Rótulo curto opcional em cruzamentos (ex.: "Na identificação", "Na matriz"). */
  papel: Schema.optionalKey(Schema.String),
});
```

`PendenciaRevisao` passa a carregar:
- `escopo: Schema.Literals(["local", "transversal"])` (com default `"local"` na decodificação de registros antigos);
- `evidencias: Schema.Array(EvidenciaRevisao)` (com migração/decodificação retrocompatível convertendo `trecho`/`secao` legados);
- Retira `noDocumento` (`LocalNoDocumento`) e `ResultadoRevisaoPpc.arquivoComentado` (ignorando/tolerando os campos antigos na leitura do `conversas.sqlite`, ou migrando os JSONs em migração do banco).

### Consumidores de `trecho`/`secao` singulares a atualizar na Etapa 2

Além de `revisao-previa.ts`, `documento-revisado.ts` e `LinhaPendencia.tsx`, a auditoria no código mapeou estes pontos que hoje assumem evidência singular:

1. **`chavePendencia` (`packages/ppc/src/revisao-previa.ts`):** manter o hash usando `evidencias[0]?.trecho ?? ""` nas locais para preservar compatibilidade com chaves já gravadas em `revisao_ppc_pendencias_vivas` e `revisao_ppc_conversas`.
2. **`ListaViva.contestar` + `conferirContestacao` (`ListaViva.ts`, `packages/ppc/src/revisao-ia/conversa.ts`):** trocar `trechoApontado: string | null` por `trechosApontados: readonly string[]` para que `repeteApontado` bloqueie retirada que apenas repete qualquer uma das pontas já apontadas.
3. **`ListaViva.sugerir` + `conferirSugestao` (`ListaViva.ts`, `conversa.ts`):** passar todas as evidências; em pendências transversais com múltiplas seções, avaliar desabilitar "Sugerir texto" único em favor de **"Conversar sobre esta pendência"** (onde a coordenação decide qual ponta ajustar).
4. **`ListaViva.revisarDeNovo` + `contextoDaFicha` (`ListaViva.ts`, `preparo.ts`):** suportar `escopo.tipo === "transversal"` montando `pontas` + `estruturas` (em vez de tratar tudo como recorte focal simples).
5. **`casarPendencias` (`arquivo-novo.ts`):** comparar pelo conjunto/primeira evidência compatível ao importar nova versão.
6. **`ListaViva.exportarDiscordancias` (`ListaViva.ts`):** serializar todas as evidências no CSV.
7. **`ConversaAoLado.ts` e `apps/web/src/modulos/revisao-ppc/conversa.ts`:** formatar todas as seções/trechos em `textoDaPendencia` e orientar a IA a olhar todas as pontas em `conversarSobre`.
8. **`Criterios.ts` e `LeitorCriterio.tsx`:** atualizar `FichaCriterio.nestePpc.pendencia` para expor `evidencias`.
9. **`apps/web/src/modulos/revisao-ppc/relatorio.ts`:** renderizar a lista de evidências no relatório `.md` exportado.
10. **`lista.ts` (`correspondeBusca`, `ordenar("documento")`, `agruparPorSecao`):** buscar em todas as evidências; na ordenação `"documento"`, agrupar transversais num bloco próprio (**Cruzamentos entre seções**).
11. **Âncoras no leitor (`documento-revisado.ts`, `Leitura.tsx`, `LeitorRevisao.tsx`, `rehypeDispositivos.ts`):**
    - Como `chave` já contém `-` e `:` (`cruzamento-carga-horaria:a1b2c3d4`), usar separador inequívoco `p-<chave>~<i>` (ou campo explícito `chave` em `DocumentoRevisado.ancoras`/`trechos`) e ajustar o parsing em `Leitura.tsx` e `LeitorRevisao.tsx` (que hoje fazem `a.id.slice(2)`).
    - Em `LeitorRevisao.tsx` (`secoesComIndicador`) e `rehypeDispositivos.ts`: deduplicar por `chave` para não inflar contagens por seção nem travar o clique cíclico quando duas evidências da mesma transversal caírem no mesmo bloco; exibir etiquetas de transversais **sob demanda** (só quando a pendência transversal está aberta) com barra de salto `1/N … N/N` no topo do leitor.

---

## O que sai do código com a remoção dos comentários no Word

### Remoção garantida (Etapa 1)
- `packages/docx/src/comentarios.ts` (e seus testes) — `packages/docx` fica restrito à leitura/conversão `.docx`/`.odt` → Markdown.
- `packages/ppc/src/revisao-previa.ts`: saem `revisarDocx` com geração de bytes comentados, `comentarDocx`, `MarcaPendencia`, `noDocumento`, etapa `"gravando"`.
- `apps/server/src/modulos/revisao-ppc/persistencia/CopiasComentadas.ts`, `vigia.ts`, `regravarCopia`, `marcasDaCopia`, `arquivoComentado`, `arquivoAcompanhado`, `SUFIXO_REVISAO_PREVIA` e colunas/tabela correspondentes via migração nova no `conversas.sqlite` (preservando leitura de listas antigas).
- Endpoints/IPC exclusivos de cópia comentada e acompanhamento: `GET /arquivos/liberados`, `listarLiberadosNoServidor`, `abrirDocumento`, `mostrarNaPasta` (`apps/server/src/servidor.ts`, `packages/contratos-app/src/ponte.ts`, `apps/desktop/src/modulos/revisao-ppc/ipc.ts` e `seguranca.ts`). **Mantêm-se** `POST /arquivos/liberar` e `ArquivosLiberados` (usados na importação/reimportação de `.docx` e nos anexos das tarefas).
- `apps/web/src/modulos/revisao-ppc/Acompanhamento.tsx`, `EtapaLeituraPpc` `"gravando"` (`Lendo.tsx`), ações "Corrigir no Word" / "Abrir cópia comentada" / "Acompanhar outro arquivo…" (`CabecalhoDocumento.tsx`) e referências a salvamentos no Word em `ConversaAoLado.ts` e `Leitura.tsx`.
- Script `apps/server/scripts/modulos/revisao-ppc/revisao-ia-real.ts` e READMEs (`packages/ppc`, `apps/server`, `apps/desktop`, `docs/plans/multitarefa.md`, `docs/plans/app-simplifica-if.md`).

### Remoção condicional (depende da confirmação da Opção A vs. B na Decisão 7)
- `apps/web/src/modulos/revisao-ppc/VistaCompacta.tsx`, `apps/web/src/janela-compacta.ts`, `apps/desktop/src/compacta.ts` (e ganchos em `avisos.ts`, `janelas.ts`, `main.ts`, `routes/__root.tsx`, `LeitorCriterio.tsx`, `ponte.ts` e suíte `compacta*.test.*`).

---

## Etapas de implementação

1. **Etapa 1 — Remoção dos comentários no Word e fechamento do ciclo em Markdown**
   - Remover cópia comentada, `CopiasComentadas.ts`, `vigia.ts`, `Acompanhamento.tsx`, `arquivoComentado`, `arquivoAcompanhado`, `noDocumento`, etapa `"gravando"` e IPCs/endpoints exclusivos.
   - Migração no `conversas.sqlite` com leitura retrocompatível de listas gravadas antes da mudança.
   - Promover **Abrir PPC ao lado** a ação principal no `CabecalhoDocumento`; manter **Importar nova versão do PPC…** e adicionar reconferência com IA sobre o **Markdown já importado na lista** (individual e em lote para pontos marcados como "Feito", sem pedir o `.docx` de novo).
   - Aplicar a escolha da Decisão 7 para `VistaCompacta.tsx` (desacoplar do `vigia.ts` ou remover).

2. **Etapa 2 — Múltiplas evidências e UI dedicada para cruzamentos transversais**
   - Evoluir `PendenciaRevisao` com `escopo` e `evidencias[]` (retrocompatível) e remover `trechos.slice(0, 1)` em `revisao-previa.ts`.
   - Atualizar todos os 11 consumidores singulares mapeados acima (incluindo `conferirContestacao`, `ConversaAoLado`, `relatorio.ts`, `LeitorCriterio`, `lista.ts` e âncoras `p-<chave>~<i>`).
   - Atualizar `NavTemas.tsx`, `SeletorTema`, `ReguaCriterios.tsx`, `LinhaPendencia.tsx`, `Leitura.tsx` e `LeitorRevisao.tsx` com a separação **Por seção do PPC / Cruzamentos entre seções**, cartão comparativo de múltiplos pontos e **âncoras sob demanda** com barra de salto `1/N … N/N` no leitor Markdown.

3. **Etapa 3 — Baseline, classificador de seções e fichas locais com escopo estreito**
   - Capturar baseline de métricas (blocos, caracteres encurtados, tokens, tempo, vazamentos) no PPC de Radiologia e amostra da base antes de alterar o motor.
   - Separar `metodologias` de `concepcao_pedagogica` em `packages/kb/src/ppcs/secoes.ts` (tratando títulos mistos, os 29/102 PPCs sem os títulos e `RE_ROTULO_EMENTARIO`, atualizando `SECOES_ESPERADAS` e `sinonimos.yaml`).
   - Atualizar o schema das fichas (`scripts/base/revisao-ppc/esquemas.ts`, `packages/kb/src/revisao-ppc/constantes.ts`), subir `VERSAO_ESQUEMA` (`14 → 15`), manter `revisao_ppc_fichas_topicos` compatível com o MCP e `impacto.ts`, e documentar `--app-minimo` para o canal.
   - Migrar as 77 fichas para `escopo` + `execucao` (`hibrido` | `ia`) e atualizar `planejarBlocos`/`preparar`/`conferencia` para **lotes isolados por `tema_ui` com `alvos[fichaId]` estrito em código** e `contextoDaFicha` compatível com transversais.

4. **Etapa 4 — Revisão editorial dos transversais e avaliação comparativa**
   - Dividir a execução transversal em 2 blocos (`transversal-consistencia` e `transversal-coerencia`), declarar `pontas`/`estruturas` exatas em cada `cruzamento-*` e afinar rubricas de coerência pedagógica para exigir lacunas/conflitos concretos.
   - Rodar avaliação comparativa contra o baseline da Etapa 3 (encurtamentos, vazamentos, tokens, tempo e taxa de `a_conferir` genéricos).

---

## Para depois (fora deste ciclo)

- **Importação de PPC por `.odt` e `.pdf`:** com o Word restrito à importação e o motor já rodando sobre Markdown, abrir a entrada do revisor para `.odt` (`packages/docx/src/odt.ts`) e `.pdf` (`packages/pdf`) fica natural num ciclo seguinte, sem misturar riscos de conversão de PDF com a validação desta mudança.
