# @simplifica-if/ppc

Conversão de um PPC em Word (`.docx`) em Markdown e nos artefatos da revisão (`PPC.md` normalizado, Markdown bruto, `_dados.json`, matriz curricular, ementário e a figura da representação gráfica), o normalizador de Markdown de PPCs e a revisão prévia do app (pré-conferência, revisão com IA e cópia comentada). O servidor do app e a importação de PPC (`scripts/base/importar-ppc.ts`) importam o mesmo código.

```ts
import { artefatosDaConversao, conferirArquivoDocx, converterPpc } from "@simplifica-if/ppc/conversao-docx/conversao";

conferirArquivoDocx(caminho, tamanho); // extensão e tamanho, antes de quem chama ler os bytes
const conversao = converterPpc(bytes, "PPC.docx", { agora: new Date() }); // em memória; lança ErroDocx
const { arquivos, nomes } = artefatosDaConversao(conversao, "PPC.docx"); // { caminho, conteudo }[]: quem chama grava
```

O pacote não lê nem grava arquivo: o servidor e `scripts/base/importar-ppc.ts` leem o DOCX e gravam o que precisam.

A leitura do DOCX e a camada genérica de texto (elementos, tabelas em grade, o `Escritor` de Markdown e o orçamento de texto) são do pacote [`@simplifica-if/docx`](../docx/README.md); aqui ficam as seções (`secoes.ts`), a matriz, o ementário, a identificação, a figura da representação gráfica, a escrita por seções (`markdown.ts`) e o normalizador. As regras da conversão estão em [Conversão do DOCX](#conversão-do-docx).

```bash
pnpm --filter @simplifica-if/ppc test
```

Os testes da pré-conferência e da revisão prévia leem a base do `tmp/kb.sqlite` do checkout, como o app lê a dele: o banco é recompilado quando falta ou está velho (`KB_RECOMPILAR=nunca|sempre` muda isso, como na CLI `kb`), uma vez só, no `globalSetup` do `vite.config.ts` do pacote (`test/banco-fresco.ts`), antes dos arquivos de teste, que rodam em paralelo; no CI ele vem antes dos testes, do cache ou compilado (`.github/actions/kb-sqlite`).

## Conversão do DOCX

A conversão (`src/conversao-docx/`) fica sobre a camada genérica do `docx` (`elementos.ts`: título, parágrafo, item de lista, grade de tabela, figura; `tabelas.ts`; `orcamento.ts`; a escrita em `markdown.ts`): `secoes.ts`, `matriz.ts`, `ementario.ts` e `similaridade.ts` (o `partial_ratio` do `rapidfuzz`), `identificacao-tabelas.ts`, `figura.ts`, `markdown.ts` (as seções) e `conversao.ts`; e o `normalizador-markdown.ts`, usado também na entrada `.md`. Ela lê o texto que o Word mostra (inclusive as alterações controladas ainda não aceitas) e aplica as regras abaixo.

### Arquivo hostil ou quebrado

O app abre arquivos do usuário. O leitor e a conversão recusam, com `ErroDocx` e mensagem em português:

- o que não é ZIP, o `.doc` renomeado e o DOCX protegido por senha (contêiner OLE: "arquivo do Word 97-2003 (.doc) ou um DOCX protegido por senha");
- ZIP truncado ou com entrada cifrada;
- XML malformado ou truncado (antes virava um `PPC.md` pela metade, sem aviso);
- documento sem texto nenhum (vazio, ou PPC digitalizado como imagem);
- o que passa dos limites abaixo.

Os limites ficam em dois lugares, um por pacote, e quem chama pode trocar qualquer um (`limites` e `limitesDeTexto` nas opções de `converterPpc`). Os padrões vêm dos 12 PPCs reais conferidos em 16/11/2026.

| Limite (`packages/docx/src/limites.ts`) | Padrão | Maior valor nos PPCs reais |
|---|---:|---:|
| Arquivo `.docx` (`bytesDoArquivo`), conferido antes da leitura | 20 MB | 7,3 MB |
| Parte descompactada (`bytesPorParte`) | 25 MB | 4,5 MB (`document.xml`) |
| Total das partes lidas (`bytesNoTotal`) | 60 MB | cerca de 6 MB |
| Razão de compressão, nas partes de mais de 10 MB (`razaoDeCompressao`) | 200:1 | cerca de 15:1 |
| Entradas no ZIP (`entradas`) | 10 mil | dezenas |
| Elementos por parte XML (`elementosPorParte`) | 500 mil | 104 mil |
| Níveis de aninhamento do XML (`profundidadeDoXml`) | 256 | dezenas |
| Células por linha de tabela (`celulasPorLinha`) | 1.024 | 63 (o máximo do Word) |
| Posições da grade de uma tabela (`posicoesPorTabela`) | 2 milhões | milhares |

| Orçamento de texto do documento (`packages/docx/src/orcamento.ts`) | Padrão | Maior valor nos PPCs reais |
|---|---:|---:|
| Caracteres no documento: texto das tabelas expandidas e Markdown gerado (`caracteresNoDocumento`) | 8 milhões | 398 mil |
| Caracteres num parágrafo, título ou célula (`caracteresPorBloco`) | 50 mil | 3,3 mil |
| Caracteres seguidos sem letra nem dígito: espaços, tabulações, pontuação (`sequenciaSemTexto`) | 1.000 | 27 |

O arquivo acima de 20 MB sai com a orientação de compactar as imagens no Word (Arquivo › Compactar imagens). As partes do ZIP são descompactadas sob demanda, em pedaços, e os limites de tamanho e de razão valem para o que de fato saiu, não para o tamanho declarado; o que a conversão não lê (fontes, imagens, `customXml`) não é descompactado. `gridSpan` e `gridBefore` ficam presos à faixa do Word (até 63 colunas).

O orçamento de texto é por documento porque os limites por item não fecham a conta: sessenta tabelas logo abaixo do teto por tabela (num ZIP de 18 KB) custavam dois minutos. Ele é conferido logo depois da leitura, antes de qualquer trabalho proporcional ao texto. O teto de sequência sem letra nem dígito existe por causa das expressões regulares terminadas em `\s*$` ou em pontuação, que custam o quadrado de uma sequência dessas (80 mil tabulações num parágrafo, num ZIP de 3 KB, levavam 89 s); o aparo de espaços do `kb` deixou de usar expressão regular pelo mesmo motivo.

Entidades declaradas no XML não são expandidas nem buscadas, e uma relação que aponta para fora do pacote resolve dentro dele. No `PPC.md`, só endereços `http`, `https` e `mailto` viram link, com parênteses e espaços escapados no endereço e `]` e `\` no texto. A consolidação de parágrafos do normalizador é linear no tamanho do texto.

Pior caso honesto dentro dos limites (um `document.xml` de 14 a 25 MB com 486 mil elementos e texto variado): 1,5 s e cerca de 690 MB de memória residente no pico; converte com o heap limitado a 512 MB. Um PPC típico leva 0,1 a 0,3 s e cerca de 150 MB. A conversão é síncrona e a árvore do XML fica inteira na memória: quem a chama a partir de um servidor deve isolá-la num `Worker` com limite de memória e de tempo (veja o M1.11 em `docs/plans/app-simplifica-if.md`). Os tetos barram os casos conhecidos, não toda entrada patológica; o limite de tempo do `Worker` é a defesa final.

### Regras da conversão

- **Leitura.** Entram os runs de `w:ins`, `w:moveTo`, `w:smartTag`, `w:sdt` em linha, `w:fldSimple` e `w:customXml`, de modo que o texto inserido com o controle de alterações ligado aparece no `PPC.md`; o removido (`w:del`, `w:moveFrom`) fica de fora, inclusive a figura apagada e a linha de tabela removida na revisão. Entram também as linhas, as células e os parágrafos de tabela embrulhados em `w:sdt` (numa matriz, são componentes). Nas tabelas em `w:sdt` do Google Docs, a célula é lida como os parágrafos do corpo: com tabulações e quebras, sem o texto movido e sem a versão de compatibilidade das caixas de texto.
- **Títulos de corpo.** Texto de corpo digitado num parágrafo com estilo de título sai como parágrafo: frase de 200 caracteres ou mais, item com marcador ou, sem numeração de seção, texto terminado em ponto e vírgula ou frase de oito palavras ou mais terminada em ponto ou dois-pontos. Sem isso, cada frase abriria uma seção e a seção de verdade ficaria vazia (`## 5.9 ESTÁGIO CURRICULAR` seguido de cinco `## O curso não prevê estágio…`).
- **Listas.** A numeração automática do Word (`w:numPr`) faz itens de lista, com o nível. O número digitado fica (`2. texto`, não `1. texto`), e a alínea sai como `- a) texto`, não `1. a) texto`.
- **Negrito unido.** Runs seguidos de mesma formatação saem num marcador só, com os espaços das pontas fora dele: `**Pró-Reitoria de Ensino**`, não `**Pró-Reitoria** de Ensino**`.
- **Totais da matriz.** Na matriz dividida em várias tabelas, o total que nenhuma delas declara é recalculado sobre todas as partes (e não fica a soma da última: 160 h-a de um 2º ano no lugar das 400 do curso), e `resumo_matriz_curricular.total_ha` e `total_hr` são a soma dos componentes.
- **Seções no nível 2.** As seções começam em `##` (a seção "1" é `##`, a "1.1" é `###`), e `#` fica para o título do documento, como nos PPCs convertidos da base (`##` em todas as seções) e na segmentação de seções do `kb`, que só toma `##` em diante; com a seção de primeiro nível em `#`, a pré-conferência veria todas as seções do modelo "ausentes". O normalizador (`normalizarMarkdown`, também usado na entrada `.md`) segue a mesma convenção pela numeração; sem número, o título mantém o nível que tinha.
- **Representação gráfica.** A figura desenhada com formas do Word não é renderizada. O `_dados.json` traz `metodo: "vetorial_nao_renderizada"` (ou `"figura_nao_localizada"`, quando a seção não tem figura reconhecida) e o `PPC.md` recebe, depois do título da seção, um parágrafo `**Aviso da conversão:** …`. Um EMF ou WMF embutido é copiado como está (`metodo: "vetorial_arquivo_cru"`, com `arquivo_vetorial`), sem contar como imagem extraída. A imagem sai com a extensão dela.
- **Propriedades do documento.** Sem `docProps/core.xml` (exportação do Google Docs), `metadata_documento` fica vazio.
- **Robustez.** Mescla vertical malformada e imagem com relação externa não abortam. O prefixo de namespace do XML é livre, e o DOCX salvo como "Strict Open XML" é lido.
- **Referências do ementário.** A busca aproximada de locais usa a medida `partial_ratio` do `rapidfuzz`, reproduzida em `similaridade.ts`.
- O texto de uma tabela aninhada não entra na célula que a contém; o que vem antes do primeiro título (capa) fica fora do Markdown.

Limitações das listas automáticas:

- o número não é calculado: todo item numerado sai como `1.` (o Markdown numera na exibição), e a lista que no Word começa em 5 (`w:start`) ou usa letras ou romanos perde o rótulo;
- o nível (`w:ilvl`) vai para o Markdown bruto como recuo, mas o normalizador tira o recuo de toda linha: no `PPC.md`, o subitem fica no nível do item. Preservar o recuo muda a normalização também da entrada `.md`.

Um PPC típico leva de 0,1 a 0,3 s para converter (12 PPCs técnicos reais, medidos em 16/11/2026 num Mac com Apple Silicon).

Os documentos sintéticos (`packages/ppc/src/testes/documentos.ts`, sobre o construtor de `packages/docx/src/testes/sintetico.ts`) são OOXML mínimo escrito à mão: mesclas horizontal, vertical, em bloco e em L, linhas, células e tabelas em `w:sdt`, alterações controladas, tabulações e quebras, hyperlinks, figura PNG, JPEG, EMF, vetorial e apagada, listas automáticas e digitadas, texto de corpo com estilo de título e dois PPCs fictícios completos. Os gabaritos de `packages/ppc/test/fixtures/conversao-docx/` são os artefatos de cada um, que a conversão tem de reproduzir byte a byte (uma mudança deliberada na saída regrava o gabarito do documento afetado), e `partial-ratio-rapidfuzz.json` traz 992 escores do `rapidfuzz`; os testes dos dois pacotes conferem tudo, e `packages/docx/test/leitor.test.ts` cobre os arquivos hostis.

## Pré-conferência sem IA (fichas D)

A revisão de PPC no app (M1.11) começa por uma pré-conferência em código: as 12 fichas da revisão de PPC com `execucao.modo: "D"` são decididas por verificadores em `src/verificadores/`, com a base (CNCT, registro de normas e relações de revogação, fatos e seções do `kb`), sem IA e sem rede, em cerca de 30 ms por PPC.

```ts
import { preConferir, achadosParaComentarios } from "@simplifica-if/ppc/pre-conferencia";
import { VERIFICADOR_POR_FICHA } from "@simplifica-if/ppc/verificadores/registro";

const { fichas, triagem } = preConferir(markdown, { cnct, forma: "integrado", ...verificacaoDaBase(base) });
// registro, relações e vigência (obrigatórios) saem da base da revisão (`verificacaoDaBase` de revisao-previa.ts),
// que é uma só: `montarBaseRevisao` (src/base-revisao.ts), pelos serviços do kb sobre o kb.sqlite. O servidor a monta
// do banco que serve; os testes e scripts, do tmp/kb.sqlite do checkout (`carregarBaseRevisao` de scripts/base-tecnica.ts)
// fichas: um ResultadoFicha por ficha D (estado atende | nao_atende | a_conferir | nao_se_aplica,
// apontamentos com trechos literais, linha e seção, fontes ifpr://); triagem: texto dirigido à IA e seções ausentes
const itens = achadosParaComentarios({ fichas, triagem }); // um item por trecho, com `fichas`; trechos como no DOCX
```

| Ficha | Verificador | O que confere |
|---|---|---|
| denominacao-cnct | `d-denominacao-cnct` | denominação "Técnico em …" do início do PPC contra a do CNCT |
| base-legal-identidade | `d-base-legal-identidade` | normas revogadas nas seções de identidade; as diretrizes que regem o curso pela regência (DCN da EPT vigente; DCNEM no integrado) citadas (ficha de base legal: só registra) |
| eixo-tecnologico-cnct | `d-eixo-cnct` | eixo tecnológico declarado contra o do CNCT (divergência a conferir) |
| carga-horaria-minima | `d-carga-horaria-total` | CH total extraída contra o mínimo do CNCT e as 3.000 h do integrado (a conferir) |
| requisitos-ingresso-cnct | `d-requisito-ingresso` | escolaridade de ingresso contra a do CNCT para a forma (a conferir) |
| componentes-obrigatorios-fgb | `d-componentes-fgb` | os 12 componentes da Formação Geral Básica na matriz e no ementário, no integrado (a conferir) |
| aee-fora-da-matriz | `d-aee-componente` | AEE como componente nas tabelas da matriz ou do ementário |
| referencias-vigencia-observavel | `d-marcos-nas-referencias` | as diretrizes que regem o curso e, no integrado, a LDB e a Lei nº 14.945/2024 na seção de referências (as DCN só registra) |
| referencias-vigencia-atualizada | `d-normas-revogadas` | normas revogadas citadas (vigência, transição e cadeia de sucessoras), e a norma vigente dos marcos não citada; é a responsável pelos marcos da DCN da EPT e da DCNEM |
| referencias-institucionais | `d-cnct-e-marcos-institucionais` | CNCT e PDI, PPI, Regimento ou Estatuto mencionados |
| legislacao-profissional-cnct | `d-legislacao-profissional` | legislação profissional do CNCT citada (com o conselho só mencionado, a conferir) |
| assistencia-estudantil-res-239 | `d-politica-assistencia-estudantil` | Res. CONSUP/IFPR nº 239/2025 citada, e as nº 11/2009 e 53/2011, revogadas por ela |

**Prudência:** tudo o que depende de extração incerta (fatos `extraido`, classificação de títulos, citação de confiança menor) ou de vigência a confirmar (a Res. CNE/CP nº 2/2026, sem a publicação no DOU) sai `a_conferir`, nunca `nao_atende`; norma revogada com transição em curso também. Só a ficha responsável pelo marco normativo (`base-conhecimento/revisao-ppc/marcos-normativos.json`, carregado do `kb.sqlite` e conferido em teste) eleva um fato do marco a `nao_atende`; as fichas de base legal registram. Uma regra só dá `nao_atende` com a precisão medida na base: a tabela, as regras de vigência e a amostra conferida à mão estão em [`PRECISAO.md`](PRECISAO.md); os números exatos são conferidos por `pre-conferencia.ts --base --check` (fora do `pnpm test`, porque dependem da base), e `test/precisao-base.test.ts` confere os invariantes.

**Regência:** quais diretrizes o PPC precisa citar sai da regência (`base-conhecimento/regencia.yaml`, só as regras com `confirmado_em`, tabela `regencia` do `kb.sqlite`), não de condição no código. O curso em revisão é montado com o que o documento dá (`cursoDaRevisao`, em `verificadores/vigencia.ts`): técnico de nível médio, na forma declarada (`proeja` é integrado com EJA), sem modalidade. São cobrados os marcos da ficha referencias-vigencia-atualizada cuja norma vigente na data rege esse curso sem condição; a que aguarda publicação vale citada no lugar da vigente. Forma vazia deixa a DCNEM indeterminada, e ela não é cobrada. A DCNEM rege também o Proeja, mas não é cobrada nos cursos de EJA (`MARCOS_NAO_COBRADOS_NA_EJA`, em `verificadores/normas.ts`): o art. 28, § 5º da Res. CNE/CEB nº 2/2024 remete a EJA a diretrizes nacionais específicas (decisão de 15/12/2026). Reger não é exigir citação: as outras normas que regem o curso (a Res. CONSUP/IFPR nº 190/2024, a 50/2017…) não são cobradas. A LDB e a Lei nº 14.945/2024, leis gerais fora da regência, continuam fixas no integrado.

**Registro:** `src/verificadores/registro.ts` é o mapa ficha → verificador que a etapa com IA consulta para saber o que o código já resolveu. O `node scripts/validar_base.ts` recusa ficha D sem verificador e verificador de ficha que não é D, e `test/verificadores.test.ts` exige, para cada verificador, um caso que atende e um com problema. Para criar um verificador: escreva-o em `src/verificadores/`, registre-o, mude a ficha para `D` (com a justificativa), acrescente os casos, meça na base, confira uma amostra e atualize `PRECISAO.md` e `scripts/precisao-base.json` (`--gravar`).

```bash
node packages/ppc/scripts/pre-conferencia.ts --base                                    # contagem por ficha nos 110 PPCs técnicos
node packages/ppc/scripts/pre-conferencia.ts --base --check                            # os números de PRECISAO.md
node packages/ppc/scripts/pre-conferencia.ts --base --amostra legislacao-profissional-cnct --estado nao_atende
node packages/ppc/scripts/pre-conferencia.ts --docx <PPC.docx> --cnct <slug> --forma integrado --saida <comentado.docx>
```

## Revisão prévia em DOCX (M1.11, etapa 3)

`revisarDocx` (`src/revisao-previa.ts`) junta a conversão, a pré-conferência e os comentários do Word numa função pura sobre bytes e dados planos (o servidor do app a roda num `Worker`):

```ts
import { revisarDocx } from "@simplifica-if/ppc/revisao-previa";

const revisao = revisarDocx(bytes, "PPC.docx", base); // base: BaseRevisaoPrevia (do kb.sqlite no app)
// revisao.markdown: o PPC convertido; revisao.pendencias: locais e transversais com evidencias[], fontes legíveis e secaoAlvo; revisao.curso: CNCT e forma identificados
```

A parte sem o `.docx` é `revisarMarkdown(markdown, base, { ia, cnct, forma })`: o curso, a pré-conferência, as pendências do código e da IA, a régua e as contagens, sobre o texto já convertido. `revisarDocx` apenas converte o `.docx` em Markdown e chama `revisarMarkdown` (sem gerar cópia comentada no Word). O servidor do app usa `revisarMarkdown` a cada bloco pronto da leitura com IA, sobre o texto em Markdown que a lista viva guarda.

- **Curso:** `identificacao.ts` lê no Markdown a denominação e a forma de oferta, por rótulo (em linha, em título numerado seguido do valor, em tabela, em grade de opções marcada com X) e, sem rótulo, pela capa; casa a denominação com o CNCT pelo núcleo do nome (sem "técnico em" e os qualificadores de oferta), por igualdade ou, se não houver, pelo único curso muito parecido (`SequenceMatcher` ≥ 0,9 e folga de 0,05 sobre o segundo). Sem confiança, o curso fica sem CNCT. A forma é `integrado`, `subsequente`, `concomitante` ou `proeja` (o integrado da EJA, só quando um rótulo ou o nome do curso diz PROEJA: "cursos PROEJA" na apresentação do campus não conta). A pessoa pode escolher os dois (`cnct`, `forma`). Sem curso identificado, os critérios que dependem dele saem "a conferir". Nos 109 PPCs técnicos da base (`test/identificacao-medicao.test.ts`, que trava os números), o CNCT sai certo em 108 e sem curso em 1 (PDF escaneado), nenhum errado; a forma, certa nos 109.
- **Temas:** 11 temas locais (`TEMAS_UI_LOCAIS`) mais `"Antes de começar"` (ordem 0) e `"Cruzamentos entre seções"` (ordem 12), derivados de `ficha.escopo`.
- **Base:** `BaseRevisaoPrevia` traz as datas dos atos, transições e escopos das fichas (`escopos`), e `revisarMarkdown` monta a `vigencia` dos verificadores (`vigenciaDeDados`, na `dataBase`). A vigência é obrigatória em `BaseVerificacao`: `src/` não lê o checkout, que o app empacotado não tem.
- **Itens e evidências:** cada pendência carrega `escopo` (`local` ou `transversal`), `evidencias` (`{ secao, trecho, papel? }[]`, preservando todas as pontas localizadas no Markdown) e `secaoAlvo` (quando julga uma seção inteira sem trecho, como o ementário). Os dispositivos citados como ID nas mensagens (`art70`) saem por extenso, e a transição fica em linha própria (`legivel`).

## Revisão com IA (M1.11, etapa 4)

As partes puras da revisão pela IA, que o servidor do app conduz (`apps/server/src/modulos/revisao-ppc/RevisaoIa.ts`), em `src/revisao-ia/`:

- **`plano.ts`:** `fichaIa` lê a ficha canônica (`escopo` + `execucao.modo: "hibrido" | "ia"`); `planejarBlocos` e `particionarBlocosLocais` montam lotes locais por `tema_ui` (até 6 fichas ou 32 mil chars de recortes) e até 2 blocos transversais (`transversal-consistencia` e `transversal-coerencia`, ordem 12). O modo `rapido` leva as fichas `bloqueante` e as de `TEMAS_RAPIDO`; o `completo`, todas. `recorteDaFicha` escolhe as seções do escopo da ficha (até `LIMITE_RECORTE_LOCAL` / `LIMITE_RECORTE_TRANSVERSAL`).
- **`pedido.ts`:** `instrucoesJulgador`, `pedidoLocal` (com fronteira explícita por ficha), `pedidoTransversal` (diferenciado por `consistencia` vs. `coerencia`, pedindo evidências de cada ponta) e `alvosPorFicha`, que isola deterministicamente o alvo de cada ficha às seções do seu próprio `escopo` e às `estruturas` declaradas nela.
- **`conferencia.ts`:** o contrato da resposta em Effect Schema (`EvidenciaIaSchema` com `trecho` e `papel` opcional; `nao_recebido` que vira `naoVisto`) e `conferirResposta`, que recusa qualquer trecho fora de `alvos[fichaId]`.
- **`estrutura.ts`:** extrai pela estrutura `quadroDeIdentificacao`, `matrizEmTsv`, `indiceDoEmentario`, `ementarioInteiro` e `bibliografiaAgrupada`; `estruturasDaFicha` e `comumDoBloco` leem diretamente `ficha.escopo.estruturas`.
- **`gabarito.ts`:** a evidência esperada de cada ficha do modo rápido e `avaliarRecorte`, para medição sem IA.
- **`revisarMarkdown` com `ia`:** `OpcoesRevisaoPrevia.ia` junta as pendências da IA às das fichas híbridas decididas em código, preservando todas as evidências e `escopo`.

Testes em `test/revisao-ia.test.ts`.

## Conversa por pendência e lista viva (M1.11, etapa 5b)

- **`revisao-ia/conversa.ts`:** `instrucoesConversa`, `prefixoConversa`, `pedidoContestacao` e `pedidoSugestao` (recebendo `evidencias[]` completas). `conferirContestacao` recebe `trechosApontados: readonly string[]` e bloqueia retirada que repita qualquer evidência já apontada. `conferirSugestao` confere normas, siglas, nomes, datas e números contra o recorte e o contexto.
- **`revisao-previa.ts`:** `chavePendencia` (a ficha e um FNV-1a da origem, de `evidencias[0]?.trecho ?? ""` e do texto da pendência).

Testes em `test/revisao-ia-conversa.test.ts`.

