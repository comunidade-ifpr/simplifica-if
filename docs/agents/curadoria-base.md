# Curadoria da base de conhecimento

Guia operacional para alterar `base-conhecimento/` e seus arquivos derivados.

## Por tipo de conteúdo

- **Metadados institucionais** (campi, cursos, SUAP, horários, processos seletivos, editais, ofertas, PPC novo, dado coletado fora do repositório): leia antes [Curadoria de metadados institucionais](../../base-conhecimento/docs/curadoria-metadados-institucionais.md).
  - PPC novo entra pelo DOCX (`node scripts/importar_ppc_docx.ts --ano <AAAA>`) ou, sem DOCX, pelo PDF (`node scripts/importar_ppc_pdf.ts`, seguido da revisão com a skill `revisar-conversao-ppc`), como versão nova com ID permanente (`ppc:<campus>/<curso>/<versao>`); o PPC anterior do curso não sai, fica substituído.
  - O ano do documento é obrigatório, com o trecho literal que o traz (`--evidencia`); sem ele, o PPC fica fora da base, em `curadoria/pendencias/` (`pnpm pendencias` lista o que falta completar; `node scripts/promover_ppc.ts` leva para a base). Não preencha dado obrigatório por dedução: o que falta vira pendência.
  - Ao mexer no texto de um PPC, só a forma muda: confira com `node scripts/conversao_ppc.ts conferir <ppc>`.
- **Normas:** siga o [Padrão de front matter para legislação](../../base-conhecimento/docs/padrao-front-matter-legislacao.md).
  - A base guarda todo ato que entrou nela: norma revogada ou substituída não sai, porque PPCs e documentos a citam; a revogação entra em `relacoes.yaml` e o status é calculado.
  - O corpo do arquivo é só o texto integral do ato, na redação consolidada, um arquivo por ato; resumo e nota sobre a fonte são campos do front matter (`pontos_chave`, `notas_da_fonte`), e nenhum é fundamento. Orientação para PPC fica nas fichas da revisão de PPC, não na norma.
  - Para norma nova, siga o roteiro "Inclusão de norma nova" (stubs e relações) no padrão de front matter.
  - Não edite à mão os campos gerados (`status_vigencia`, `revoga`, `revogada_por`, `altera`, `alterada_por`, `regulamenta`, `regulamentada_por`, `fundamenta_se_em`, `fundamenta`, `vigencia_*`): relação nova entra em `relacoes.yaml`, com a evidência literal.
  - Ao mudar a marcação de uma norma, preserve as palavras do texto oficial.
- **Normas que regem cada curso** (`base-conhecimento/regencia.yaml`): acrescente uma regra quando a norma trouxer, no próprio texto, a classe de curso que ela rege (nível, tipo, modalidade), com o trecho literal em `evidencia`; a regra só entra no banco e na ficha do curso com `confirmado_em` (conferência humana). Confira com `pnpm kb regencia <campus/curso>`.
- **Dados pessoais:** a base é pública. `validar_base.ts` recusa CPF, RG, celular, matrícula, SIAPE, URL pré-assinada, planilha do Google e sessão do SEI (regra em `packages/kb/src/ppcs/dados-pessoais.ts`; política em [Dados pessoais e URLs internas](../../base-conhecimento/docs/curadoria-metadados-institucionais.md#dados-pessoais-e-urls-internas)). E-mail particular não tem regra automática: retire à mão.
- **Fichas da revisão de PPC** (`base-conhecimento/revisao-ppc/`): leia antes o [README da pasta](../../base-conhecimento/revisao-ppc/README.md); depois rode `node scripts/validar_base.ts` e `pnpm exec vp test run scripts/base/revisao-ppc`. Mudar um verificador (`packages/ppc/src/verificadores/`) pode ser medido na base com `node packages/ppc/scripts/pre-conferencia.ts --base`.

## Pipeline após qualquer edição em `base-conhecimento/`

Depois de alterar normas, `relacoes.yaml`, `transicoes.yaml`, `correspondencias/`, `config/vigencia.yaml`, stubs, catálogos, PPCs ou registros institucionais:

```bash
node scripts/gerar_base.ts
node scripts/validar_base.ts
```

Se mexeu em normas, stubs ou relações, rode também `pnpm exec vp test run --project pacotes packages/kb`. Esses testes acusam o que o `validar_base.ts` não confere: a revogação ou alteração operada pelo texto de uma norma da base ("Ficam revogados", "passa a vigorar") que ainda não está em `relacoes.yaml`, nem em `relacoes`, nem em `descartadas` (`pnpm kb propor-relacoes` lista as pendentes). O ato que só aparece em nota de redação ("Redação dada pela Lei nº...") não precisa de relação ([padrão](../../base-conhecimento/docs/padrao-front-matter-legislacao.md#corpo-da-norma-estrutura-para-o-parser-de-dispositivos)).

Se a mudança afeta o banco (normas, relações, PPCs), compile (`pnpm kb:compilar`) e confira a resposta pelo `pnpm kb` (por exemplo, `pnpm kb ficha-norma <id>` da norma nova).

O formato dos manifestos e índices (CNCT e PPCs) é o Effect Schema de `scripts/base/esquemas.ts`, fonte também dos tipos; depois de alterá-lo, rode `node scripts/validar_base.ts` e `pnpm typecheck`.
