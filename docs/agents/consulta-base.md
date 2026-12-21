# Consulta da base de conhecimento

A base é consultada pela CLI `kb`, dentro do checkout, ou pelo MCP `simplifica-mcp` ([packages/mcp/src/instrucoes.ts](../../packages/mcp/src/instrucoes.ts)): os comandos da CLI são as ferramentas do MCP, um por ferramenta, com o nome em kebab-case, a mesma entrada (argumento e flags) e a mesma resposta (o texto Markdown, ou a resposta inteira em JSON com `--json`).

Depois, abra o Markdown da norma ou do PPC que a resposta aponta. Não navegue a base por manifestos e índices, e não troque os arquivos locais por URLs públicas. A CLI lê `tmp/kb.sqlite`, que se recompila sozinho quando está mais velho que as fontes (`pnpm kb:compilar` força). O banco nunca é fonte de verdade nem lugar de edição: toda resposta traz o arquivo e a linha, e é esse arquivo que se cita.

## Comandos principais

```bash
pnpm kb buscar-norma "Resolução CNE/CP nº 2/2026, art. 28"                        # citação, ID ou termos → dispositivos
pnpm kb buscar-secoes "acompanhamento de egressos" --cnct tecnico-em-agropecuaria # seções de PPC
pnpm kb fatos-ppc --ppc curitiba/tecnico-em-enfermagem                            # fatos do PPC cruzados com o SUAP
pnpm kb ficha-norma br/cne-cp/res/2021/1 --em 2026-11-01                          # vigência numa data, relações e transições
```

Os outros comandos (`resolver-citacoes`, `ler-dispositivos`, `correspondencia`, `citacoes-da-norma`, `impacto-da-norma`, `listar-cursos`, `ficha-curso`, etc.) estão em `pnpm kb --help` e em [packages/mcp/README.md](../../packages/mcp/README.md#cli-kb).

## Protocolo de citação

1. Ache a fonte pelo comando `kb`; abra o arquivo e as linhas que a resposta aponta antes de redigir resposta substantiva.
2. Cite: norma pelo título, a fonte oficial do front matter e o dispositivo; PPC pelo arquivo e linhas; metadado institucional pelo registro JSON.
3. Fonte externa só quando o dado não está na base, a pergunta exige atualização ou é preciso confirmar em fonte oficial; deixe isso explícito.

## Armadilhas

- **Norma revogada não é inaplicável:** consulte as regras de transição (`pnpm kb ficha-norma`). Norma `aguardando publicação` (assinada e ainda não publicada, como a Res. CNE/CP nº 2/2026) não está em vigor.
- **Tabela de correspondência 1/2021 → 2/2026:** é rascunho sem revisão jurídica — serve como indicação, não como fundamento.
- **Confiança da resolução de citações:** confira `regra` e `confianca`. As regras de confiança menor (`dcnept-2021-orgao-trocado`, `orgao-ausente-registro`, `orgao-no-documento`, `assunto-homonimo`) pedem conferência no trecho.
- **Fatos de PPC:** têm status `extraido` (por regra, sem revisão humana) até alguém os revisar em `base-conhecimento/fatos-ppc.yaml` (status `revisado`, com revisor e data; a fila está em `pnpm kb fatos-a-revisar`); o ano do documento é `evidencia-conferida`, não revisado. Confira o trecho de origem antes de afirmar uma divergência; carga sem unidade conhecida sai `unidade-desconhecida` no cruzamento com o SUAP, sem divergência afirmada. Se `buscar-secoes` não achar o esperado, procure diretamente nos arquivos Markdown dos PPCs.
- **Fichas da revisão de PPC:** são os critérios da tarefa "Revisar um PPC", não base nem fonte normativa — ficam fora das consultas gerais (do `impacto-da-norma` também) e vêm de `pnpm kb criterios-revisao-ppc` (`--id`, `--topico` ou `--norma`); o contexto da revisão de um PPC vem de `pnpm kb pacote-revisao-ppc`. O fundamento é a norma que a ficha cita.
- **PPCs são exemplos institucionais, não fonte normativa.** Em elaboração ou revisão de PPC, combine PPCs similares com normas vigentes e, para cursos técnicos, com o CNCT.
