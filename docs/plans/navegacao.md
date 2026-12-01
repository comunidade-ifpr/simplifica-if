# Plano da navegação: trilho e "Seus trabalhos"

Situação em 30/11/2026. Plano vivo: como a pessoa chega ao que está fazendo (uma revisão de PPC, as conversas dela, uma conversa livre) de qualquer tela, sem ter de lembrar em que tela cada coisa mora. Complementa o [plano da multitarefa](multitarefa.md) (o painel do app, a conversa ao lado, a bandeja, o modo compacto) e o [plano das tarefas](tarefas.md) (tarefa, skill e módulo, e a fronteira dos módulos). Os mockups estão em [navegacao-mockups.html](navegacao-mockups.html).

O desenho saiu de três opiniões feitas em separado (Opus, Fable e Gemini 4 Neon), que convergiram na lista de trabalhos com a revisão como item e as conversas dela como filhas, e da proposta do Gustavo de separar as funções do app num trilho à esquerda, como no app do ChatGPT.

## Problema

Esta seção descreve a situação antes das etapas abaixo; o que cada etapa mudou está nas notas "Feito".

A navegação está organizada pelo tipo técnico (conversa, módulo, catálogo), e a pessoa pensa em trabalhos ("a revisão do PPC de Enfermagem, com as conversas dela").

- **Não há uma lista de tudo.**
  - As conversas aparecem inteiras só dentro de `/conversa` (`BarraConversas`, `routes/conversa.tsx`), que some abaixo de `@3xl`, e as cinco mais recentes no Início.
  - As revisões aparecem em Tarefas → Revisar um PPC → "Revisões recentes" (`modulos/revisao-ppc/Entrada.tsx`) e, as três últimas, no Início (`UltimasRevisoes`).
  - O que está rodando fica na bandeja "Em andamento", que só existe enquanto algo roda.
- **"Tarefa" quer dizer duas coisas:** o modelo do catálogo (a aba Tarefas) e o trabalho em curso.
- **Não há "você está aqui":** em `/revisao-ppc` e `/conversa`, nenhuma aba do cabeçalho fica marcada.
- **Corrigido na etapa 1:** a volta de uma conversa para a revisão de onde ela nasceu (ver [Etapas](#etapas)).

## Decisões (30/11/2026)

1. **Três camadas à esquerda da tela:** o trilho (os lugares do app), a lista "Seus trabalhos" (o que a pessoa está fazendo) e a área de trabalho. O painel do app continua à direita, como está.
2. **O trilho substitui a navegação do cabeçalho.**
   - Leva Início, Tarefas e Explorar no alto, e Ajuda e Configurações embaixo. Só lugares: o botão que mostra e esconde a lista saiu dele para o cabeçalho em 01/12/2026 (etapa 7).
   - Cada ícone tem o rótulo escrito embaixo, numa coluna de uns 72 px. O público não é técnico, e o ícone sozinho, como no ChatGPT, não basta.
   - O item da tela atual fica marcado. A revisão e a conversa marcam o item delas na lista, não no trilho.
   - O cabeçalho continua com a busca na base (⌘K), a conexão e o botão do painel (◨, à direita), e tem o da lista (◧, à esquerda). No desktop, ele segue como barra de título.
3. **A lista não muda com o lugar escolhido no trilho.** É sempre "Seus trabalhos", também no Explorar e nas Configurações. Uma lista que mudasse por seção, como no VS Code, esconderia a revisão quando a pessoa fosse pesquisar uma norma, e o problema voltaria.
4. **O item da lista é o trabalho:**
   - a revisão de PPC (ícone de documento), com as conversas dela recuadas embaixo, num nível só;
   - a conversa livre ou nascida de um cartão (ícone de balão).

   A tarefa do catálogo não é item, nem agrupa as conversas que nasceram dela. Ela aparece como subtítulo da conversa ("Verificar fundamentação"). A revisão agrupa conversas sobre o mesmo documento; a tarefa é só o molde, e agrupar por ela juntaria assuntos sem relação.
   - O título da conversa de um cartão não pode sair igual para todas. Hoje ele vem da primeira mensagem, que é o pedido montado pela tarefa ("Confira a fundamentação normativa do documento…"). A lista mostra no título a entrada principal (o nome do documento, por exemplo); isso se confere na etapa 3.
5. **As conversas de uma revisão saem do primeiro nível da lista.**
   - A revisão aberta, ou a que tem uma conversa pedindo atenção, mostra as filhas.
   - As outras ficam recolhidas, com a contagem ("3 conversas").
   - Clicar numa filha abre a revisão com a conversa no painel, pelo caminho da etapa 1 (`conversa=<id>`).
   - Com a revisão apagada, as conversas dela sobem para o primeiro nível com a origem "revisão apagada".
6. **O estado aparece escrito na linha**, pelas `Atividades` que já existem: "respondendo", "IA: 7 de 12 temas", "pede permissão", "resposta pronta", "limite da assinatura".
   - Permitir e Negar continuam na conversa e na bandeja. A linha só diz o que há e leva até lá.
   - A bandeja "Em andamento" fica no cabeçalho como está, e aparece só quando algo roda. A lista não a substitui: um pedido de permissão pode estar fora da parte visível da lista, e uma bandeja que sumisse com a lista aberta piscaria no notebook a cada vez que o painel recolhe a lista.
7. **A ordem é a do último uso, com grupos por data:** Hoje, Esta semana, Antes. O último uso da revisão é o mais recente entre o dela e o das conversas dela. Não há fixar, pastas, arrastar nem renomear.
   - Hoje e Esta semana aparecem inteiros. Antes mostra 10 itens, e "Mostrar mais" acrescenta 20 de cada vez.
   - Os grupos não recolhem: a seta de um grupo competiria com a das revisões ("3 conversas ›").
8. **A largura manda na lista**, com o notebook de 1366×768 como referência (decisão 5 da multitarefa):
   - O trilho (84 px) fica sempre, salvo no modo compacto.
   - A lista (uns 256 px, ajustável como a `ColunaLateral`) fica ao lado enquanto a área de trabalho tem pelo menos 760 px (`MINIMO_TELA`, `trabalhos/largura.ts`).
   - Quando falta espaço, nesta ordem (revisão de 30/11/2026):
     1. a lista recolhe sozinha;
     2. o painel na largura padrão (não escolhida à mão) encolhe, só o necessário e até 26rem (416 px), para continuar coluna;
     3. só então o painel vem por cima, e a lista fica recolhida enquanto ele estiver aberto, para não sobrar uma faixa estreita entre os dois.
   - A largura do painel escolhida à mão não encolhe. A decisão usa as larguras guardadas, e não as medidas: o arrasto de uma alça não muda a forma da lista no meio do gesto.
   - A lista volta quando há espaço de novo (o painel fechou), se a pessoa não a recolheu à mão.
   - Recolhida, a lista abre por cima da tela pelo botão do trilho, ou por ⌘B (Ctrl+B no Windows e no Linux), e fecha ao escolher um item, com Esc ou quando o foco sai dela.
   - Em 1366 com o painel padrão (38vw, 519 px) sobram 1366 − 84 − 519 = 763 px para a tela só com o trilho, mas 507 com a lista: por isso a lista recolhe. Em 1280 (Full HD a 150% no Windows), o painel padrão (486 px) deixaria 710: ele encolhe para 436, e a tela fica com 760. Em 1920 (painel de 640 px) cabem as quatro colunas, com 940 px para a tela.
   - A janela mínima (800×560) tem a lista sempre por cima.
   - A escolha de recolher fica na continuidade, como o "Prender ao lado" do painel.
9. **O que acontece com as telas de hoje:**
   - **Início:** vira a tela de começar. Ficam a caixa de pedido, os avisos e os atalhos "Ou comece por" (Tarefas, Explorar), que passam a aparecer sempre, para que os fluxos guiados não fiquem escondidos de quem só vê a caixa. Até a etapa 5, eles só apareciam sem conversas. Saem "Continuar de onde parou" e "Conversas recentes", que a lista substitui. O "Para você" (M2.2 do [plano do app](app-simplifica-if.md)) entra aqui quando existir.
   - **"+ Novo pedido"**, no alto da lista, leva ao Início com o foco na caixa de pedido, também quando a pessoa já está nele. Não abre uma caixa na tela atual: na revisão, ela pareceria perguntar sobre o PPC, e para isso existe a conversa ao lado (⌘J). Além disso, uma caixa avulsa não comporta o formulário das tarefas de catálogo.
   - **Tarefas:** continua como o catálogo completo, e só dele se começa um trabalho novo a partir de um cartão.
   - **`/conversa`:** a `BarraConversas` sai, porque a lista está na moldura.
   - **Revisão:** "Conversas desta revisão" continua no cabeçalho do documento, que é onde se cria uma conversa nova sobre a revisão. A entrada do módulo continua com "Revisões recentes", para apagar várias de uma vez.
   - **Modo compacto:** não muda. Sem trilho e sem lista, com a bandeja.
10. **A lista se monta na interface, por composição, sem RPC novo do núcleo nem registro de módulos.**
    - O núcleo lê `conversa.listar` e as `Atividades`.
    - Cada módulo entrega os trabalhos dele por uma função passada na composição (`inicializar.ts`, como `OrigensConversa` e a conferência da continuidade): um id, o título, a rota opaca, a data do último uso e o tipo (para o ícone).
    - O núcleo põe uma conversa sob um trabalho quando `origem.rota` é igual à rota dele, por comparação de texto, sem ler a rota.
    - O módulo `revisao-ppc` ganha `revisaoPpc.resumos`, o resumo leve de cada revisão. Hoje `revisaoPpc.listas` devolve as listas inteiras, com as pendências.
11. **Os rótulos:**
    - "Seus trabalhos" para a lista, e não "Atividades" (que é o que está rodando) nem "Histórico".
    - "Novo pedido" para começar.
    - "Tarefas" no trilho, com o título da tela "Catálogo de tarefas", para não confundir com os trabalhos.
12. **Ações por item e arquivamento (sem "Selecionar" na barra lateral):**
    - O botão "Selecionar" (seleção em lote) sai de "Seus trabalhos": na lista mista com revisões e conversas ele só marcava conversas e poluía o topo.
    - Cada item (revisão de PPC ou conversa) oferece suas ações pelo **clique com o botão direito** (menu de contexto) e pelo **botão ⋯ no hover/foco** (para descoberta em trackpad e teclado): "Abrir em tela cheia" (quando a conversa tem origem), "Arquivar" / "Desarquivar" e "Apagar…".
    - **Arquivar** tira o trabalho concluído da lista principal sem apagá-lo (1 clique, reversível). Arquivar uma revisão leva as conversas filhas dela junto para "Arquivados" (sem vazar nenhuma para a lista ativa); uma conversa filha de revisão ativa também pode ser arquivada à parte. Nova mensagem ou edição na revisão desarquiva sozinha; itens em andamento não arquivam até terminar ou pausar. A expiração das revisões (`DIAS_LISTA`) continua igual.
    - Quando há itens arquivados, um rodapé fixo **"Arquivados"** (com a contagem) alterna a barra lateral para a vista de arquivados, com botão de voltar no topo — sem criar item no trilho nem grupos recolhíveis.

## Etapas

1. **Correções sem mudar o layout.** Em `main` (`a5f03bf9`):
   - a conversa com origem abre na origem, com ela no painel, e cai na tela cheia quando não dá;
   - a origem aparece no cabeçalho de `/conversa`;
   - o menu ⋯ ganhou "Abrir em tela cheia";
   - "Nova tarefa" virou "Novo pedido";
   - o Início lembra até três revisões.
2. **O trilho.** A navegação sai do `CabecalhoCompleto` (`routes/__root.tsx`) para uma coluna na moldura, com rótulos, o item atual marcado e o modo compacto sem ela. O cabeçalho fica com a busca, a conexão, a bandeja e o painel.
   - **Feito** (30/11/2026, sem commit): `trabalhos/Trilho.tsx`, com o logo no cabeçalho e a busca no meio dele. O trilho tem 84 px, e não 72: "Configurações" no menor texto do app (`text-micro`, 13 px) não cabe em 72.
3. **A lista na moldura, ainda só com conversas.**
   - A `ListaConversas` sobe para a moldura como "Seus trabalhos", com "+ Novo pedido", os grupos por data, o estado escrito na linha e a regra de largura da decisão 8, coordenada com o `PainelDoApp`.
   - A `BarraConversas` sai.
   - A escolha de recolher entra na continuidade.
   - **Feito** (30/11/2026, sem commit): `trabalhos/` (`SeusTrabalhos.tsx`, `ListaNaMoldura.tsx`, `largura.ts`, `grupos.ts`), com as conversas carregadas uma vez na moldura (`ConversasGravadas.tsx`), que também dão a origem ao cabeçalho de `/conversa`; `MINIMO_TELA` passou a `trabalhos/largura.ts`; a escolha à mão em `PainelGuardado.listaRecolhida`; ⌘B também no menu Ver. "Esta semana" são os seis dias antes de hoje. O título da conversa de um cartão é a entrada principal, tirada do título gravado pelo pedido do manifesto (`trabalhos/titulo.ts`), sem mudar o servidor; o pedido editado antes de enviar fica com o título gravado. O "Novo pedido" do cabeçalho de `/conversa` saiu, porque a lista o tem. Depois da revisão (Opus e Gemini 4 Neon): o painel padrão encolhe antes de vir por cima (decisão 8); as conversas recarregam quando um módulo pede (`RecargaConversas`: a revisão apagada ou refeita) e quando a janela volta ao foco; com um diálogo aberto, o clique fora e ⌘B não agem (`lib/camadas.ts`); "+ Novo pedido" leva um token no estado do histórico e, já no Início, troca a entrada.
4. **As revisões como trabalhos:**
   - `revisaoPpc.resumos`;
   - a composição da decisão 10;
   - as conversas filhas sob a revisão (recolhidas, com contagem);
   - o andamento da leitura com IA na linha.
   - **Feito** (30/11/2026, sem commit): `revisaoPpc.resumos` (`ConversaAoLado.resumos`, com a rota e o título da origem das conversas), `trabalhosDosModulos` no contexto, `trabalhos/itens.ts` (juntar pela rota, `rotaAberta`, `filhasAparecem`) e `trabalhos/LinhaTrabalho.tsx`. O subtítulo é o nome do arquivo quando o título é o curso: a revisão não conhece o campus, que a identificação do PPC não lê. Depois da revisão (Opus e Gemini 4 Neon): uma conversa da revisão na tela cheia ou pedindo atenção mostra as conversas sempre; a escolha à mão de abrir ou fechar só vale contra a revisão na tela e contra o padrão (o "Selecionar" da barra saiu depois, na decisão 12). A revisão expira pelo último uso dela e das conversas ao lado, e as conversas da que expira ficam com "revisão apagada" (`ConversaAoLado`, ao subir o servidor e antes de `listas` e `resumos`). A recarga vem também com a revisão nova, a versão corrigida e "Qual é o curso?", mesmo com a pessoa já fora da revisão (`ControleRevisao`, `aoMudarListas` e `aoTrocarLista`), e a recarga que falha deixa as revisões da carga anterior.
5. **Enxugar:**
   - o Início sem "Continuar de onde parou" nem "Conversas recentes", com os atalhos "Ou comece por" sempre à vista;
   - "Catálogo de tarefas" como título da tela.
   - **Feito** (30/11/2026, sem commit): o Início (`routes/index.tsx`) ficou com a linha do perfil, a data da base, a pergunta, a caixa, os avisos e os atalhos "Ou comece por", sempre à vista, e deixou de importar do módulo (saiu da lista de composição em `ferramentas/oxlint-plugin/modulos.ts`). Saíram, sem uso, `continuidade/ContinuarDeOndeParou.tsx`, `modulos/revisao-ppc/UltimasRevisoes.tsx`, a `ListaConversas` (com o `limite` e o `data-sem-conversas`) e o `data-continuar`; a linha de uma conversa e o que a lista usa dela passaram de `components/ListaConversas.tsx` para `trabalhos/LinhaConversa.tsx`. O título de `/tarefas` é "Catálogo de tarefas", e o trilho continua com "Tarefas". O "Abrir em tela cheia" do ⋯ e o clique na conversa de origem apagada ou antiga, que os testes faziam nas conversas recentes do Início, passaram à lista "Seus trabalhos" (`origem.browser.test.tsx`); o painel e a conversa ao lado que voltam ao reabrir seguem cobertos pela continuidade (`continuidade.browser.test.tsx`).
6. **Piloto:** observar se a pessoa acha o que estava fazendo sem procurar, e se a lista recolhida no notebook atrapalha.
7. **Revisão das telas** (01/12/2026, depois de percorrer todas as telas):
   - "+ Novo pedido" virou "+ Novo", e a lista perdeu o título "Seus trabalhos" à vista (fica para o leitor de tela): "pedido" lembra requerimento, e "conversa" ou "trabalho" no botão e no título disputavam nome com o que a lista mistura (conversas e revisões). Como no T3 Code, o botão e a lista, agrupada por data, se explicam; no alto, à esquerda do "+ Novo", "Buscar na lista" filtra pelo título. O destino continua o da decisão 4. "Pasta da tarefa", no cabeçalho de `/conversa`, virou "Pasta", também na conversa sem tarefa;
   - a busca na base sai das telas que já têm a do cabeçalho do app: o botão das subpáginas do Explorar e a lupa do painel (que fica só na janela compacta, sem o cabeçalho). Fica a caixa grande do índice do Explorar;
   - o botão "Trabalhos" sai do trilho, que fica só com lugares. A lista se mostra e esconde pelo botão ◧ no canto esquerdo do cabeçalho, o par do ◨ do painel no canto direito, como a barra lateral do T3 Code: fica no mesmo lugar com a lista aberta ou fechada, e sem rótulo não disputa nome com "Nova conversa". O ícone dos dois botões mostra o que o clique faz (a seta para fechar, com a coluna aberta; para abrir, com ela fechada), no lugar do grifo amarelo. Antes, a lista fechava por um lugar e reabria por outro, e "Trabalhos" no trilho parecia um lugar do app;
   - na lista, o que veio de uma tarefa segue uma regra só: o ícone de Tarefas do trilho, o objeto no título (o curso do PPC, o documento conferido) e o nome da tarefa, do catálogo, de subtítulo. Valia para a conversa aberta por um cartão e passou a valer para a revisão de PPC, que tinha o ícone de documento e o arquivo de subtítulo (o arquivo foi para a dica). A tarefa no título repetiria "Revisar um PPC" em cada linha e empurraria para baixo o que as distingue. O item da tela fica só com o fundo, sem a barra e a borda;
   - o leitor de norma: as ações embaixo do título, numa linha; na página, "Buscar no texto" e "Abrir ao lado" como ícones; as notas recolhidas numa caixa só; no espaço estreito, as relações recolhidas, com as regras de transição à vista; a sucessora já em "Revogada por" não se repete.

Cada etapa sai com testes de navegador, como as da multitarefa. As etapas 2 e 3 podem ir juntas se a moldura nova pedir.

## O que não fazer

- Não agrupar por projeto, pasta ou pela tarefa do catálogo. Não ter mais de um nível sob a revisão.
- Não pôr na linha termos de desenvolvedor (sessão, thread, modelo) nem ícones sem texto para o estado.
- Não trocar a lista conforme o lugar do trilho.
- Não abrir abas nem divisão de tela. A decisão 7 da multitarefa continua valendo para isso. A lista é o histórico dos trabalhos, não um gerenciador do que está aberto.
- Não fazer o núcleo importar o módulo nem ler a rota de um trabalho: ele só a compara e navega.

## Decisões em aberto

Nenhuma. As três que estavam abertas em 30/11/2026 (o destino de "+ Novo pedido", a conversa nascida de um cartão e quantos itens a lista mostra) foram decididas no mesmo dia, com uma segunda opinião do Gemini 4 Neon, e estão nas decisões 4, 7 e 9.
