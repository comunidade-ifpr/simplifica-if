# Base da revisão de PPC

As fichas da revisão de PPC são os critérios com que a tarefa "Revisar um PPC" do app confere um Projeto Pedagógico de Curso técnico antes da submissão à PROENS. Elas ficam aqui junto com os arquivos que as organizam. É uma revisão prévia: não substitui a análise oficial da PROENS nem emite parecer.

O kb compila as fichas, os tópicos e os marcos no `kb.sqlite` (`pnpm kb:compilar`), nas tabelas `revisao_ppc_*`, que só a revisão lê: são os critérios da tarefa, não base, e ficam fora das consultas gerais, do Explorar e do `impacto_da_norma`. O app (o módulo `revisao-ppc`, com a ficha do critério no painel) e o `simplifica-mcp` (ferramentas `criterios_revisao_ppc` e `pacote_revisao_ppc`, ou `kb criterios-revisao-ppc` e `kb pacote-revisao-ppc` no checkout) leem o banco, não estes arquivos.

## Estrutura

- `fichas/`: um JSON por ficha (`<id>.json`, em kebab-case; cruzamentos transversais usam o prefixo `cruzamento-`), com pergunta, rubrica, critérios de resultado (`atende`, `a_conferir`, `nao_atende`), referências normativas, criticidade (`bloqueante`, `obrigatorio`, `recomendado`), estados permitidos (`atende`, `nao_atende`, `a_conferir`, `nao_se_aplica`), `execucao` (`hibrido` ou `ia`) e `escopo` (`local` ou `transversal`).
- `topicos.json`: a taxonomia dos 12 temas da revisão (os 11 temas locais de `TEMAS_UI_LOCAIS` e `cruzamentos`), com `secoes`, `aliases_titulo` e `termos_busca`. A ligação tópico ↔ ficha no `kb.sqlite` é derivada de `escopo` (`escopo.tema_ui` nas locais e `cruzamentos` nas transversais).
- `marcos-normativos.json`: os temas normativos (DCN da EPT, DCNEM, EJA, assistência estudantil). Cada um traz a identificação (`id`, `tema`, `linha` com os atos do tema por ID canônico, `aplica_a`, fichas), a regra de transição e a orientação de análise. A norma vigente, as substituídas, as antecessoras e os dispositivos revogados são derivados de `base-conhecimento/relacoes.yaml` na leitura. Se um tema rege o curso em revisão, e qual norma dele está em vigor na data, os verificadores tiram da regência (`base-conhecimento/regencia.yaml`, só as regras com `confirmado_em`): cobram a citação dos temas cuja ficha responsável é `referencias-vigencia-atualizada` (hoje a DCN da EPT e a DCNEM) quando a norma vigente rege o curso sem condição. A `linha` continua aqui porque traz atos que a regência não tem (a Res. CNE/CEB nº 2/2012 na DCNEM, as normas da EJA) e vai para o pacote da IA.

Os contratos da ficha, dos tópicos e dos marcos vivem em Effect Schema em `scripts/base/revisao-ppc/esquemas.ts` (usando o vocabulário único de `packages/kb/src/revisao-ppc/constantes.ts`) e são conferidos por `validar_base.ts`.

## Escopo e execução no app

Cada ficha declara dois eixos ortogonais, com vocabulário único em `packages/kb/src/revisao-ppc/constantes.ts`:

- **`escopo`** (o que a IA lê, o contrato de evidências e a posição na interface):
  - **`local`**: `{ tipo: "local", secoes, estruturas?, tema_ui }` — confere um conjunto estreito de tipos finos de seção do `kb` (`packages/kb/src/ppcs/secoes.ts`), com eventuais `estruturas` extraídas pelo código (`quadro_identificacao`, `matriz_tsv`, `indice_ementario`), agrupada na UI sob um dos 11 temas locais (`TEMAS_UI_LOCAIS`). Quando o PPC não tiver nenhuma seção dos tipos pedidos, o `kb` aciona fallback controlado pelas `consultas` da ficha. Títulos mistos de concepção + metodologia (como *"Pressupostos pedagógicos e orientações metodológicas"*) são classificados como `concepcao_pedagogica` e também entregues a fichas cujo escopo pede `metodologias`.
  - **`transversal`**: `{ tipo: "transversal", subtipo, pontas, estruturas? }` — cruza duas ou mais seções distintas (`pontas`, ao menos 2) e aparece em `cruzamentos` ("Cruzamentos entre seções"). O `subtipo` separa `consistencia` (contradições objetivas: carga horária × horário, estágio, vagas × infraestrutura) de `coerencia` (alinhamento pedagógico e institucional exigindo conflito ou lacuna concreta e nomeada).
- **`execucao`** (`{ modo, justificativa }`):
  - **`hibrido`**: o app confere primeiro em código na pré-conferência; se não conseguir concluir (extração ou ambiguidade), a ficha é escalada para a IA analisar o trecho. Cada ficha `hibrido` tem um verificador registrado em `packages/ppc/src/verificadores/registro.ts` (e vice-versa).
  - **`ia`**: a IA analisa as seções do escopo do critério e o app confere os trechos e as normas citadas.

Os verificadores, o estado `a_conferir` de tudo o que depende de extração e a precisão medida nos PPCs técnicos da base estão no [README do `packages/ppc`](../../packages/ppc/README.md#pré-conferência-sem-ia-fichas-d). Passar uma ficha para `hibrido` é uma mudança versionada: o verificador, o registro e os casos de teste entram no mesmo commit.

O contrato de resposta da IA é conferido em código (`packages/ppc/src/revisao-ia/`): `ficha_id`, `estado` entre os `estados_permitidos` da ficha, `confianca`, `justificativa`, `evidencias[].trecho`, `lacunas`, `o_que_fazer`, `fontes` com os IDs canônicos e `nao_recebido` (o que a decisão exigiria e não veio no conteúdo entregue: vai à tela como "A revisão não viu"). Por isso, editar `pergunta`, `rubrica`, `atende`, `a_conferir`, `nao_atende`, `consultas`, `ancoras_semanticas` ou `escopo` de uma ficha muda o que a IA recebe no app.

### Coerência entre seções

As fichas transversais (`cruzamento-*`) conferem a coerência entre seções. Até 21/11/2026, as antigas validações cruzadas da skill `revisar-ppc` (29 arquivos `VC-*`) faziam esse papel. Elas viraram fichas ou passaram para verificadores:

- **Normas citadas no texto e ausentes das referências** (as de identificação, organização curricular e atendimento, inclusive AEE e inclusão): verificador da referencias-vigencia-observavel, em código.
- **Fichas novas** (as antigas cruzadas de cada uma entre parênteses):
  - cruzamento-inclusao-aee-curriculo-avaliacao: inclusão e AEE coerentes entre atendimento, currículo e avaliação (05×07, 07×05, 07×06);
  - cruzamento-aee-docente-infraestrutura: profissional de educação especial e acessibilidade da infraestrutura (05×08 do AEE, 07×09);
  - cruzamento-estagio: estágio consistente em todo o PPC (05-14);
  - cruzamento-carga-horaria: fechamento aritmético entre horário, dias letivos e carga horária (05-16).
- **Rubricas que absorveram as antigas cruzadas:**
  - cruzamento-objetivos-perfil-matriz: objetivos, competências e componentes, nos dois sentidos;
  - cruzamento-concepcao-metodologias-avaliacao: metodologias, avaliação e instrumentos coerentes com a concepção;
  - cruzamento-curriculo-docentes-infraestrutura: docentes e laboratórios para as competências e os componentes;
  - cruzamento-concepcao-perfil-matriz: a matriz pedagogicamente explicitada.
- **Já cobertas por outras fichas:**
  - denominação × CNCT: denominacao-cnct;
  - carga horária da apresentação × matriz: cruzamento-carga-horaria;
  - base legal entre seções: base-legal-identidade, referencias-vigencia-observavel e referencias-vigencia-atualizada;
  - bibliografias do ementário: bibliografia-ementario;
  - AEE fora da matriz: aee-fora-da-matriz;
  - estágio × perfil: estagio-campos-perfil;
  - egressos: acompanhamento-egressos;
  - habilitação docente por componente: habilitacao-docente.

### Um fato, uma ficha

Cada problema do PPC tem uma ficha responsável. Quando duas fichas olham para o mesmo dado, a rubrica de uma diz o que não avaliar e qual ficha o avalia ("não avaliar aqui… (<id>)"), para a pessoa não receber o mesmo ponto duas vezes. A revisão de 26/11/2026 achou estas sobreposições depois de uma leitura completa com IA:

- **Carga horária total:** a divergência entre os totais declarados nas seções é da cruzamento-carga-horaria; a carga-horaria-minima confere só o total contra o mínimo (o verificador deixou de apontar outro total no texto), e a apresentacao-curso, só a presença do total.
- **Estágio:** a cruzamento-estagio não avalia a carga horária total do curso.
- **Registro profissional:** a registro-profissional avalia a seção; a legislação profissional entre as citações é da legislacao-profissional-cnct, em código.
- **Infraestrutura:** a comparação item a item com o mínimo do CNCT é da infraestrutura-minima-cnct; a infraestrutura-componentes fica com os componentes práticos e o ambiente virtual.
- **Inclusão e AEE:** o AEE em si (público, procedimentos, distinção entre AEE, adaptação e flexibilização) é da aee-procedimentos, e o AEE na matriz, da aee-fora-da-matriz; a flexibilizacao-curricular fica com a adaptação e a flexibilização no currículo, e a inclusao-atendimento, com a inclusão e a acessibilidade na política de atendimento.
- **Concepção × matriz:** a cruzamento-concepcao-perfil-matriz avalia a mediação da concepção e dos princípios; a cobertura entre objetivos, perfil e componentes é da cruzamento-objetivos-perfil-matriz, e a integração entre formação geral e técnica, da praticas-profissionais.
- **Governança:** a coordenação é da coordenacao-curso; a governanca-curso fica com o colegiado e as demais instâncias.
- **Ementário e bibliografias:** a ementas-completas avalia as ementas; a bibliografia-ementario, a quantidade e a forma (ABNT) das referências de cada componente e a referência claramente alheia a ele; a referencias-abnt confere a forma da seção final de referências do PPC.

Saíram as fichas repetidas e as de síntese, que viravam pendências que a pessoa não tinha como corrigir: CT-CURR-04 (coberta pela cruzamento-objetivos-perfil-matriz), CT-CURR-07 (pela progressao-formativa), CT-IDENT-07 (pelas competencias-egresso, campos-atuacao-egresso e perfil-egresso-clareza), CT-SUP-05 (pela habilitacao-docente), CT-TRANS-05 e CT-TRANS-06 (cartões de síntese, não critérios) e CT-TRANS-03 (ementas × bibliografias: a afinidade entre cada título e a ementa é mérito que quase sempre ficava a conferir; os casos claros, componente sem bibliografia ou referência alheia a ele, são da bibliografia-ementario). Um ID que saiu não volta a ser usado.

## Tópicos e escopos das fichas

As fichas apontam diretamente para tipos finos de seção do `kb` em `escopo.secoes` (local) ou `escopo.pontas` (transversal), sem depender da numeração de capítulos do PPC. Os 12 temas de `topicos.json` espelham `TEMAS_UI` (`packages/kb/src/revisao-ppc/constantes.ts`) e mantêm os termos de busca usados por `criterios_revisao_ppc --topico`, `pacote_revisao_ppc <topico>` e `criteriosAtingidosEm` (`packages/kb/src/normas/impacto.ts`).

Ao criar ou editar uma ficha:

1. Use apenas tipos de seção válidos de `TAXONOMIAS.tecnico` (ou `contexto_institucional`) em `escopo.secoes` / `escopo.pontas`.
2. Nas locais, escolha um `escopo.tema_ui` de `TEMAS_UI_LOCAIS` e declare `escopo.estruturas` apenas quando a ficha precisar de `quadro_identificacao`, `matriz_tsv` ou `indice_ementario`.
3. Nas transversais, use `dominio: "transversal"`, `escopo.subtipo` (`consistencia` ou `coerencia`) e ao menos 2 `pontas`.

As `consultas` da ficha atuam como fallback controlado quando o PPC não tem seção classificada com o tipo pedido pelo `escopo`. Prefira termos que apareçam no texto dos PPCs.

## Como citar normas nas fichas

`referencias_normativas` é uma lista de objetos, um por dispositivo citado:

```json
"referencias_normativas": [
  { "ref": "br/cne-cp/res/2026/2", "dispositivo": "#art29", "papel": "fundamento" },
  { "ref": "br/cne-cp/res/2026/2", "dispositivo": "#art37-par3", "papel": "fundamento" },
  { "ref": "ifpr/proens/nt/2025/1", "papel": "fundamento", "nota": "SEI nº 3881287" },
  { "ref": "externo:abnt/nbr/6023", "papel": "complementar" },
  { "ref": "cnct:catalogo", "papel": "fundamento" }
]
```

- `ref`: o ID canônico do ato, nunca texto livre. Use o `id` do front matter da norma em `base-conhecimento/normas/` (norma com texto na base) ou de `base-conhecimento/normas/stubs.yaml` (norma sem texto, `externo:`). Para o CNCT, use `cnct:catalogo` ou `cnct:<id do curso>`. Para achar o ID de uma citação, use `pnpm kb resolver-citacoes "Resolução CNE/CP nº 2/2026, art. 28, VII"`. Norma que ainda não existe na base entra antes em `stubs.yaml`.
- `dispositivo` (opcional): um único dispositivo, no formato `#art28-vii`, `#art28-par1-iv`, `#art24-parunico`, `#art36A` ou `#art5-ii-al-a`. Para citar vários dispositivos da mesma norma, repita a entrada em sequência. Sem `dispositivo`, a referência é ao ato inteiro.
- `papel`: `fundamento` quando a ficha aplica a regra da referência para decidir o estado; `complementar` quando só remete a ela (contexto, fonte local a que o PPC deve remeter, parâmetro técnico ou norma referida por outra).
- `nota` (opcional): o que não cabe nos campos anteriores, como o número SEI ou o recorte do catálogo.

O texto legível sai da estrutura (`@simplifica-if/kb/normas/referencia-estruturada`). Entradas consecutivas da mesma norma e do mesmo papel viram uma citação, com o título canônico, os dispositivos por extenso e a nota depois de " — ". O exemplo acima vira:

- "Resolução CNE/CP nº 2/2026, arts. 29 e 37, § 3º";
- "Nota Técnica PROENS/IFPR nº 1/2025 — SEI nº 3881287";
- "ABNT NBR 6023";
- "Catálogo Nacional de Cursos Técnicos (CNCT)".

## Vigência das normas

A vigência de cada norma vem do front matter dela em `base-conhecimento/normas/` (`status_vigencia`, calculado na `data_referencia` de `config/vigencia.yaml` a partir de `relacoes.yaml`) ou, para stubs, de `normas/stubs.yaml`. `marcos-normativos.json` guarda só a `linha` de cada tema, a `transicao` e a `orientacao_analise`; o resto do marco é derivado das relações na leitura (`derivarLinha`, em `packages/kb/src/normas/vigencia.ts`). Assim, uma norma nova que revogue a vigente passa a ser a vigente do marco sem editar o arquivo. `node scripts/validar_base.ts` confere tudo por ID:

- `ref` e `dispositivo` fora do formato canônico são erro de schema;
- uma ficha não pode citar:
  - ID inexistente na base;
  - norma `revogada` (no manifesto ou no stub);
  - norma listada em `substitui` ou `antecessoras_historicas` de um marco;
  - dispositivo listado em `dispositivos_revogados` ou contido nele;
  - a mesma referência duas vezes;
- a `linha` de cada marco precisa citar IDs registrados e derivar um ato vigente com texto na base;
- as normas derivadas do marco precisam existir, e nenhuma de `substitui` pode continuar `vigente`;
- os IDs em `fichas_responsaveis` e `fichas_base_legal` precisam existir;
- toda ficha `hibrido` tem verificador registrado, e todo verificador é de uma ficha `hibrido`;
- toda ficha declara `escopo` válido (`local` ou `transversal`) com tipos de seção existentes na taxonomia, e toda transversal tem `dominio: "transversal"` e ao menos 2 `pontas`.

Quando uma norma da base for revogada, rode o validador: ele lista as fichas a revisar. Escreva a regra de transição e a orientação de análise no marco, em vez de repeti-las em cada ficha.

## Manutenção

A partir da raiz do repositório, depois de alterar fichas, tópicos, marcos ou o contrato da ficha:

```bash
node scripts/validar_base.ts
pnpm exec vp test run scripts/base/revisao-ppc
pnpm kb:compilar
```

Mudança no modo de uma ficha ou num verificador pode ser medida na base com `node packages/ppc/scripts/pre-conferencia.ts --base`.
