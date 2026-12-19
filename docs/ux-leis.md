# RVendas — Leis de UX nas telas (diretriz para o Claude Code)

Esta diretriz aplica as dez leis do livro *Leis da Psicologia Aplicadas a UX* (Jon Yablonski) às
telas do RVendas. A referência visual é o canvas "rvendas: leis de UX, antes e depois", página
**Todas as leis por tela** (https://claude.ai/artifact/PbjipaWQf71MjRV4xipkTW). O canvas mostra a
intenção. Quando ele e esta diretriz divergirem, vale esta diretriz, junto com `docs/SPEC.md` e o
cabeçalho de `web/src/style.css`. As capturas das 19 pranchas estão em
`docs/rvendas leis de UX, antes e depois - Todas as leis por tela-png.zip` (a versão `.html` só abre
com JavaScript).

**Onde o canvas não vale.** O mockup é anterior às decisões abaixo. Não copiar dele:
- o verde nos botões: a ação principal é azul royal (D1), e "Cadastrar produto" e "Nova venda" nas
  listas continuam em chumbo, porque não concluem nada;
- o nome "Real Material" e o "logo" de exemplo: nome, logo e cores vêm da loja (D7) e nunca ficam
  escritos no código;
- a barra de abas e o "Online" na tela de Entrar: sem sessão não há menu;
- o "funciona sem internet" da Contagem e a rolagem contínua da lista de Vendas (valem a Fase 11 e o
  "Carregar mais" da Fase 7);
- os atalhos `Enter` e `N` do Fim da venda (valem os da Fase 6);
- o selo de venda finalizada em Vendas: a prancha deixa sem selo (von Restorff), mas o dono quer ver "Finalizada" em verde em toda linha (19/12/2026).

**Revisão de 19/12/2026.** As telas foram refeitas conferindo uma a uma com as pranchas "depois"
(`docs/* · depois.png`). Onde esta revisão e as notas "Feito em 18/12/2026" das fases divergirem,
vale esta. Mudou:
- Venda: cliente e "Imprimir orçamento" na linha do número, e o cliente abre num diálogo (F4).
  O campo fica sem rótulo à vista e com o F2 dentro. "3 itens · 6 unidades" aparece no topo da lista.
  As formas grandes vêm no tom claro da cor principal, os pagamentos numa linha por forma e
  "Cancelar venda" como link no pé do painel. A barra de atalhos saiu desta tela.
  No celular, o campo vem primeiro e cada item é um cartão.
- Nova venda: faixa da última venda (com troco e "notinha impressa"), "Fazer orçamento", três
  cartões do dia e a barra com F2, F4, F8, F10 e Esc (as que não valem ali ficam desligadas).
- Fim da venda: cartão centrado com os dois botões lado a lado e a linha do estado da impressora.
  O campo da próxima venda continua, discreto, dentro do cartão, porque o leitor manda Enter.
- Vendas: busca, períodos e "Mais filtros" numa linha. A coluna Situação tem selos preenchidos e
  o rodapé com o total fica dentro do cartão.
- Produtos: cartões "N produtos" na cor do que pede ação, e Repor, Sem custo, Inativos e Falta
  dado de envio na linha da busca. Os selos ficam na coluna Estoque.
- Desempenho: um seletor de período e "Filtros (n)". A placa tem só o faturamento e os três
  números. "O que fazer agora" vira cartões e o gráfico de barras fica num grupo branco.
- Contagem: título com o inventário, progresso "N de M produtos" (M são os produtos ativos) e
  "Últimas contagens" num grupo. A ficha de contar fica presa no pé, com a câmera ao lado.
- Entrar: "Quem vai vender?" fora do grupo, "Entrar e vender" e a nota sobre a Nova venda.
- Comum: títulos de tela em 27px, filtros sobre o fundo (fora do grupo branco da tabela), selos
  preenchidos e o Sair do celular dentro do "Mais".
Continua fora: o selo de "diferença grande" na Contagem (a contagem é cega), a comparação "a mais
que ontem neste horário" na Nova venda, os esqueletos e a rolagem contínua.

Como usar: um prompt por fase, por exemplo "Leia `docs/ux-leis.md` e faça a Fase 3". Antes de cada
fase, leia `docs/SPEC.md` (seções 4 e 7) e os arquivos citados na fase.

## 0. Regras de trabalho

- **Sem commit e sem push.** Cada fase termina com os testes passando, a lista de arquivos alterados
  e uma sugestão de mensagem de commit.
- Node com ES Modules, `--env-file` e `--watch` nativos. Não adicionar `dotenv`, `nodemon` nem outra
  dependência que repita um recurso nativo do Node ou do navegador. Biblioteca nova só com
  justificativa na resposta, e de preferência nenhuma.
- **Clean code.** Um padrão que aparece em mais de uma tela vira componente, composable ou classe em
  `style.css` (seção 2). Não copiar marcação nem CSS entre páginas.
- **Visual da HIG.** Seguir os tokens e as regras do cabeçalho de `style.css`: fonte do sistema,
  alvos de 44px, cantos de 12px e 10px, vermelho só para erro e ação destrutiva, contraste AA
  conferido. Cor nova entra como token, com o contraste anotado no cabeçalho. **Não usar a Inter.**
  O canvas usa a Inter só porque é um mockup.
- **Permissões.** Respeitar `can()` no web e `requirePermission`/`requireRole` na API. O operador
  continua sem ver custo e margem, e nenhuma fase muda quem pode fazer o quê.
- **API autoritativa.** A tela não calcula total por conta própria (D3): o que se grava e o que se
  mostra é sempre o que a API responde.
- **Acessibilidade.** `<button>` e `<a>` de verdade, `aria-label` em botão só com ícone, foco
  visível e `role="status"`/`role="alert"` como já se faz em `Sale.vue`. Toda cor de estado vem com
  texto ou ícone junto.
- **Duas larguras.** Conferir cada tela em 390px (celular) e 1366px (computador do caixa).
- Quando uma fase mudar o comportamento descrito em `docs/SPEC.md` seção 7, atualizar o texto da
  SPEC na mesma fase.
- Textos curtos, sem exclamação, com a primeira palavra em maiúscula e o resto em minúscula
  ("Nova venda", "Mais filtros").

## 1. Decisões do dono (já com o padrão)

O Rodrigo pode mudar qualquer item antes da primeira fase. Sem mudança, vale o padrão.

- **D1 — Cor da ação principal.** O chumbo (`--button-bg`) foi escolhido em 16/12/2026 e continua
  como cor dos botões comuns. O problema (lei de von Restorff) é que o botão principal e o item atual
  do menu têm o mesmo chumbo. Decidido pelo dono em 18/12/2026:
  - Item atual do menu: fundo `--plate` (#1d1d1f) com texto `--on-plate`.
  - Novo token `--primary` em **azul royal `#4169e1`** (4,85:1 com branco; hover `#3759bf`, 6,3:1).
    Ele vale só para a ação que conclui algo: Entrar, Receber, Finalizar e Imprimir notinha. Os
    demais botões continuam em chumbo. O verde `--ok` volta a ser só de sucesso (faixa de venda
    finalizada, "Pagamento completo").
  - Azul e chumbo se separam também para quem não distingue vermelho de verde (o verde tinha o
    mesmo brilho do chumbo, 1,07:1). Mesmo assim o botão principal leva peso semibold e é o maior
    botão do bloco, para não depender só da cor.
  - O azul não serve para texto sobre o fundo agrupado (4,3:1 em `#f2f2f7`): só como fundo de
    botão com texto branco. Links e foco continuam em chumbo.
  - Uma única ação `--primary` por tela. Ela fica onde a tarefa termina (painel de pagamento, centro
    do recibo, fim do formulário de entrar), não obrigatoriamente no topo.
  - A loja pode trocar o azul pela cor do próprio logo (D7).
- **D2 — Produto lido entra direto.** Um código exato (EAN ou SKU) lido ou digitado com Enter
  adiciona 1 unidade na Condição atual, sem segundo Enter. Busca por nome continua mostrando o
  produto para conferir (Marca e Condição) antes de adicionar.
- **D3 — Linha "salvando", sem conta no navegador.** Decidido pelo dono em 18/12/2026: a regra de
  totais fica só na API, para não haver duas contas de dinheiro que possam divergir. A linha nova
  aparece na hora com "● salvando" discreto, e o total troca quando a API responde. Nada trava
  enquanto isso: dá para ler o próximo produto, e o Finalizar espera as gravações pendentes antes de
  enviar. O comentário de `Sale.vue` ("a tela nunca calcula total por conta própria") continua
  valendo.
- **D4 — Impressão automática.** Nova opção por loja, "Imprimir a notinha ao finalizar", desligada
  por padrão. Quando ligada e o programa de impressão responde, a notinha no formato padrão da loja
  sai sozinha.
- **D5 — Usuários lembrados no login.** O aparelho guarda só o login e o nome dos últimos usuários
  que entraram nele (no máximo 6), em `localStorage`, nunca senha nem token de sessão. Há um
  "Esquecer este aparelho" e um "Esquecer" em cada nome.
  - O aparelho não fica sabendo sozinho de uma troca de senha feita em outro lugar. Por isso cada
    nome guarda também uma **chave de lembrança** que a API entrega ao entrar:
    SHA-256 de `user.id + ":" + password_hash`, com `crypto` do Node. Como o hash da senha já leva
    sal aleatório, ninguém de fora consegue montar a chave. Ela não revela a senha e muda sozinha
    quando a senha muda, sem coluna nova nem variável de ambiente.
  - Ao abrir a tela de Entrar, o web manda as chaves guardadas para `POST /auth/remembered`, que
    devolve só quais continuam valendo (usuário ativo e senha igual). As outras saem da lista.
    Quem não tem uma chave válida não descobre nada com essa rota: ela não aceita login solto.
  - Se a API não responder, a lista aparece como está (a senha ainda é pedida, então não há risco).
  - Teste da API: a chave deixa de valer depois de trocar a senha e depois de desativar o usuário.
- **D6 — Funcionar sem internet.** Fica para a Fase 11, separada e por último, e só começa depois de
  um plano aprovado pelo Rodrigo. As fases anteriores só mostram o estado da conexão.
- **D7 — Marca da loja configurável.** Em Empresa e lojas, ao lado do logo (migration 022), a loja
  define duas cores tiradas do próprio logo:
  - **Cor principal** (substitui `--primary`). Precisa dar 4,5:1 com texto branco. A API recusa a
    cor que não passa e a mensagem sugere o tom mais próximo que passa.
  - **Cor de destaque** (opcional, `--brand-accent`). Usada só nas teclas da `ShortcutBar`, sobre o
    painel escuro, onde precisa dar 4,5:1 com `--plate`. Nunca em selo, fundo de aviso ou texto
    sobre branco: amarelo ali seria lido como alerta.
  - Sem cor salva, valem os padrões do RVendas (azul royal, sem destaque).
  - O web aplica as cores como variáveis CSS na raiz ao carregar a sessão. O hover sai de
    `color-mix(in srgb, var(--primary) 85%, black)`, sem campo a mais.
  - Exemplo conferido com um logo azul e amarelo: azul `#174398` dá 9,2:1 com branco, amarelo
    `#f7ce23` dá 11,1:1 com `--plate`. Os valores ficam no banco, nunca no código.
  - Barra do topo: logo e nome fantasia da loja, seguidos de "RVendas" menor em cinza ("{loja} ·
    RVendas"), para a loja se ver e o sistema continuar identificado.
- **D8 — Ordem das formas de pagamento.** Fixa e configurável, decidida pelo dono em 18/12/2026.
  Coluna `position` em `payment_methods`, editada em Empresa e lojas (subir e descer). As duas
  primeiras ativas na loja aparecem grandes; as outras numa linha menor. Padrão: Pix, Dinheiro,
  Débito, Crédito, Nota assinada. Nada de ordem calculada pelo histórico: a posição dos botões não
  muda sem alguém mandar.
- **D9 — Teclas que o navegador pode tomar.** Todo atalho mora numa tabela só em
  `useShortcuts.js`, para trocar uma tecla em uma linha. Na Fase 1, conferir no Chrome e no Edge do
  computador do caixa (Windows) se `preventDefault` segura cada tecla. As que costumam escapar:
  `F6` (vai para a barra de endereço), `F10` (menu do navegador), `F7` (navegação por cursor), `F1`,
  `F3`, `F5`, `F11`, `F12`. Se escapar, trocar pela alternativa (conferida no mesmo teste) e
  registrar na resposta. `Alt+D`, `Alt+E` e `Alt+F` não servem: abrem a barra de endereço ou o menu.

  | Ação | Tecla | Alternativa |
  |---|---|---|
  | Produto | `F2` | `/` fora de campo |
  | Cliente | `F4` | `Alt+C` |
  | Desconto | `F6` | `Alt+X` |
  | Receber | `F8` | `Alt+R` |
  | Finalizar | `F10` | `Ctrl+Enter` |
  | Imprimir notinha | `Ctrl+P` | `F9` (no Edge, conferir o leitor imersivo) |
  | Limpar | `Esc` | sem alternativa |

## 2. Peças compartilhadas (Fase 1)

| Peça | Onde | O que faz |
|---|---|---|
| `Kbd.vue` | `components/` | Mostra uma tecla (`F2`, `Enter`) dentro de botões e dicas. Some no celular (sem teclado físico). |
| `useShortcuts.js` | `composables/` | Uma tabela só com todas as teclas (D9). Registra atalhos da página ao montar e remove ao desmontar. Teclas de função funcionam mesmo com foco num campo. Nenhum atalho usa letra solta: o leitor de código digita letras e Enter. Ignora quando há `AppDialog` aberto, a não ser que o atalho seja do próprio diálogo. Chama `preventDefault` só nas teclas que usa. |
| `ShortcutBar.vue` | `components/` | Barra escura fixa no rodapé do conteúdo com os atalhos da tela. Só no computador. A tecla aparece em `--brand-accent` quando a loja definiu uma (D7); sem ela, em `--on-plate`. |
| `QuantityStepper.vue` | `components/` | − número + com alvos de 44px (40px no computador). Digitar continua possível: toque no número abre o campo. Chegar a 0 não remove: o − fica desabilitado em 1, e remover é pela lixeira. |
| `IconButton.vue` | `components/` | Botão só com ícone (lixeira, câmera), 44px, `aria-label` obrigatório, cor neutra. A lixeira não é vermelha: o vermelho fica para a confirmação. |
| `StatusTag.vue` | `components/` | Selo para exceções: `warn` (amarelo, como `--yellow-light`), `error` (`--error-bg`), `info`. Nunca usar para o estado normal. |
| `ConnectionStatus.vue` | `components/` | Ponto e texto "Online", "Sem conexão" ou "Lento". Usa `navigator.onLine`, os eventos `online`/`offline` e o tempo das chamadas do cliente `fetch` em `web/src/api/`: lento a partir de 1 s na média das últimas 5. Fica na barra do topo de `AppLayout.vue`. |
| `SkeletonRows.vue` | `components/` | Linhas e cartões cinza no lugar de "Carregando...", usado por `LoadState.vue`. |
| `PeriodChips.vue` | `components/` | Atalhos de período (Hoje, Ontem, 7 dias, Mês) que preenchem `from`/`to`. Substitui os botões Hoje e Ontem de `Orders.vue`. |
| `parseMoneyInput()` | `composables/format.js` | Aceita `5`, `5,5`, `5,50`, `5.50`, `R$ 5`, `R$5,50`, `1.250,00`, `1,250.00` e espaços. Com `{ percentOf }` aceita `5%` e devolve o valor em reais arredondado a centavos. Devolve `{ value, label }` (`label` é "R$ 3,34 (5% do subtotal)") ou `{ error }`. Recusa negativo e texto. |
| `parseQuantityInput()` | `composables/format.js` | Aceita `1,5`, `1.5` e multiplicação simples (`2*12`, `2x12`). Respeita as casas decimais da unidade do produto. |

**Testes do web.** O web não tem testes hoje. Criar `web/test/*.test.js` rodando com `node --test`
(sem Vitest nem outra dependência) para as funções puras: `parseMoneyInput` e `parseQuantityInput`.
Adicionar `"test": "node --test"` em `web/package.json` e chamar os dois testes no `package.json`
da raiz.

**Tokens.** Adicionar em `style.css`: `--primary` (`#4169e1`), `--primary-hover` (`#3759bf`),
`--on-primary` (branco), `--brand-accent` (padrão `--on-plate`), `--menu-current-bg` e
`--menu-current-text`, com os contrastes anotados no cabeçalho. Trocar a linha "Destaque em
chumbo... botão principal" do cabeçalho: o chumbo segue nos botões comuns, links e foco, e o azul
fica só na ação que conclui.

## 3. Fases

Cada fase lista as leis atendidas com os números do canvas: 1 Jakob, 2 Fitts, 3 Hick, 4 Miller,
5 Postel, 6 pico-final, 7 estética-usabilidade, 8 von Restorff, 9 Tesler, 10 Doherty. "Mantém"
quer dizer que a tela já atende e não deve mudar nesse ponto.

### Fase 1 — Peças compartilhadas e menu

- Da seção 2, só o que a Fase 1 usa: tokens e `ConnectionStatus`. As outras peças nascem na fase
  que as usa primeiro (`Kbd`, `useShortcuts`, `ShortcutBar` e o campo de produto na 3;
  `QuantityStepper`, `IconButton` e `parseQuantityInput` na 4; `parseMoneyInput` na 5;
  `PeriodChips`, `StatusTag` e `SkeletonRows` na 7), junto com o teste do web quando houver função pura.
- Feito em 18/12/2026: tokens, `.primary.finish`, item atual do menu em preto, marca da loja no topo,
  `ConnectionStatus`, cores da marca e ordem das formas de pagamento em Empresa e lojas, e a página
  `docs/teste-teclas.html` para o teste da D9 (falta rodar no computador do caixa).
- `AppLayout.vue`: item atual do menu com `--menu-current-*` (8), logo da loja (já salvo em Empresa
  e lojas, migration 022) e nome da loja na barra do topo, ao lado de "RVendas" (7, D7), e
  `ConnectionStatus` no topo (10).
- Empresa e lojas: cor principal e cor de destaque (D7), com a recusa por contraste na API e teste.
  Ordem das formas de pagamento (D8), migration com `position` e teste.
- Teste das teclas no navegador do caixa (D9), com o resultado na resposta.
- Aceite: testes do web e da API passando, nenhuma tela com aparência quebrada em 390px e 1366px.

### Fase 2 — Entrar (`Login.vue`)

- 6: depois de entrar, abrir na Nova venda se o usuário pode vender, com uma linha "Bom dia,
  {nome} · {loja}" no topo por alguns segundos.
- 7: logo e nome da loja no lugar do título "RVendas", com "RVendas" menor abaixo. Sem logo, só o
  nome. Sem menu nem barra de abas (o canvas mostra, mas não há sessão).
- 8: botão "Entrar" em `--primary`.
- 9: usuários lembrados (D5) como botões grandes. Tocar num nome preenche o login e põe o foco na
  senha. Há sempre a opção "Outro usuário".
- Mantém 1, 2, 3, 4, 5 e 10 (minúsculas no login e "Entrando..." já existem).
- Aceite: login, troca de usuário, "Esquecer este aparelho" e a saída do nome depois de trocar a
  senha (D5) funcionando. Nada de senha em
  `localStorage`, conferido por teste ou inspeção do código.

- Feito em 18/12/2026: Fase 2 completa (marca, quem vai vender, D5, saudação que some em 6 s).

### Fase 3 — Nova venda (`SaleStart.vue`)

- 9: campo de produto direto na tela, com foco automático. O primeiro código válido cria a venda
  (`POST /orders`), adiciona o item (D2) e abre `sale-order`. Busca por nome cria a venda ao escolher
  o produto. O botão "Começar venda" sai.
- 1: `F2` foca o campo. `ShortcutBar` com F2, F4, F8, F10 e Esc (os que não se aplicam aqui
  aparecem desabilitados ou ficam fora).
- 2: campo grande no topo do conteúdo.
- 3: uma ação principal. "Fazer orçamento" fica como link, se existir esse caminho hoje.
- 4: os três números do dia continuam, com "a mais/a menos que ontem neste horário" se a API já
  permitir sem consulta pesada. Se não permitir, deixar sem e registrar na resposta.
- 5: o campo aceita EAN, SKU, nome e `quantidade*código` (`3*CIM-50` lança 3).
- 6: ao voltar de uma venda finalizada (Fase 6), faixa "Venda nº X finalizada. Troco R$ Y." com
  link para a venda.
- 10: código não encontrado responde na hora, com a mensagem atual de `findByCode`.
- Aceite: ler um código na tela inicial resulta numa venda com o item, sem clique extra. Uma venda
  vazia não fica criada se o código não existir.

- Feito em 18/12/2026: campo de produto que começa a venda (`StartSaleField.vue` e
  `useStartSale.js`, usados também no fim da venda), `3*CIM-50`, resumo do dia e vendas em aberto.

### Fase 4 — Venda: produto e itens (`Sale.vue`, computador e celular)

- 9: D2 em `onConfirm`. Busca por nome mantém a conferência com Marca e Condição.
- 5: `quantidade*código` no mesmo campo.
- 2 e 4: cada item vira uma linha com nome (uma linha, com reticências), "código · preço / unidade"
  logo abaixo, `QuantityStepper`, total da linha e `IconButton` de lixeira no fim. Preço e desconto
  por item saem da linha e abrem num painel ao clicar ou tocar na linha, só para quem pode
  alterá-los. O "Desfazer" atual continua.
- 8: a palavra "Remover" em vermelho sai da lista.
- 10: D3. A linha nova aparece na hora com "● salvando" discreto até a resposta, e o total troca
  quando a API responde, sem "atualizando..." travando a tela. O Finalizar não trava enquanto há gravação pendente, mas a finalização espera as
  gravações terminarem.
- Celular: botão de câmera (`BarcodeScanner.vue`) de 52px ao lado do campo. Depois de ler, a
  câmera fica pronta para o próximo código até o usuário fechar.
- Aceite: adicionar, mudar quantidade, desfazer e remover funcionando em 390px e 1366px. Sem
  "atualizando..." travando a tela em rede lenta (testar com throttling).

- Feito em 18/12/2026: fila única de gravações (resposta velha não desfaz a nova), código exato
  entra direto (D2), linha "● salvando" (D3), `QuantityStepper`, lixeira com Desfazer, preço e
  desconto num painel que abre ao tocar no item, câmera contínua ao lado do campo no celular.

### Fase 5 — Venda: totais e pagamento (`Sale.vue`)

- 3: "Receber em" na ordem fixa da loja (D8): as duas primeiras grandes, as outras numa linha
  menor.
- 5: desconto e taxa de entrega com `parseMoneyInput`. Desconto aceita `%` sobre o subtotal e mostra
  o valor entendido abaixo do campo. O limite de desconto do operador continua valendo.
- 1: `F4` cliente, `F6` desconto, `F8` receber (foca a primeira forma), `F10` finalizar, ou as
  alternativas da D9 se o navegador tomar alguma. A tecla aparece nos botões (`Kbd`).
- 8: "Pagamento completo" com ícone de concluído, e Finalizar em `--primary` só quando o pagamento
  fecha. Antes disso, desabilitado e com o texto do quanto falta.
- 7: mais espaço entre blocos, um título por bloco.
- Aceite: venda com Pix, venda com dinheiro e troco, e venda com duas formas, tudo pelo teclado do
  produto até o Finalizar.

- Feito em 18/12/2026: desconto aceita `R$ 5`, `5,50` e `5%` (mostra o valor entendido), formas na
  ordem da loja com as duas primeiras grandes, "Pagamento completo" com marca, `Kbd` e barra de
  atalhos (F2, F4, F6, F8, F10, Esc). Finalizar não trava enquanto salva: entra na mesma fila.

### Fase 6 — Fim da venda

Hoje o fim da venda abre `OrderDetail.vue` com `?completed=1`. Criar uma tela própria de venda
finalizada (rota ou estado de `OrderDetail` só para `completed=1`), mantendo o detalhe atual para
quem abre a venda pela lista.

- 6 e 8: troco em destaque (o maior texto da tela). Abaixo, o total, o recebido e a forma.
- 2 e 3: duas ações grandes no centro: "Imprimir notinha {formato padrão}" (`--primary`, `Ctrl+P`)
  e "Nova venda" (`Esc`). "Notinha {outro formato}" e "Ver detalhes" ficam como links.
- 9: **o leitor de código continua valendo aqui.** O canvas usava `Enter` para imprimir e `N` para
  nova venda, mas o leitor manda o código e um Enter: ler o próximo produto reimprimiria a notinha, e
  um SKU com "N" abriria uma venda. Por isso esta tela tem o campo de produto da Nova venda, com foco
  automático e menor que no início:
  - código lido (ou digitado e Enter) abre a próxima venda já com o item, como na Fase 3;
  - Enter com o campo vazio ou `Esc` vai para a Nova venda;
  - imprimir é só `Ctrl+P` (o atalho de imprimir que todo mundo conhece) ou o clique, nunca Enter;
  - com a D4 ligada, a notinha já saiu: a linha diz "Notinha impressa", o botão vira "Imprimir de
    novo" em chumbo, e a tela fica sem ação `--primary`.
- 4: custo, margem e taxas só em "Ver detalhes" e só para quem já pode vê-los. Cancelar e Excluir
  saem desta tela e ficam no detalhe.
- 9 e 10: D4. Mostrar se o programa de impressão respondeu (`printAgent.js`).
- 7: marca de concluído e espaço para respirar.
- Aceite: do Finalizar à próxima venda imprimindo com `Ctrl+P` e lendo o próximo código. Ler um
  código nesta tela nunca imprime. Com a D4 ligada, nenhuma tecla reimprime sem querer.

- Feito em 18/12/2026: rota própria `sale/:id/done` (`SaleDone.vue`); o detalhe da lista continua
  em `OrderDetail`. D4 é `store.auto_print`, ligado em Empresa e lojas; a notinha sai uma vez por
  venda (recarregar a tela não reimprime). Sem o programa de impressão, ou em A4, imprimir abre a
  notinha numa aba.

### Fase 7 — Vendas (`Orders.vue`)

- 3 e 5: uma busca só ("Nº, cliente, CPF/CNPJ ou valor") no lugar de "Nº da venda". A API ganha o
  filtro `q`: número exato, nome do cliente (mesma busca normalizada dos produtos), documento só com
  dígitos e valor (`parseMoneyInput` no web, comparação exata do total na API). Situação, Pagamento,
  Loja e as datas vão para "Mais filtros", que mostra quantos estão ativos.
- 9: `PeriodChips` (Hoje, Ontem, 7 dias, Mês) como atalho de período, com Hoje como padrão.
- 4: data em uma linha ("Hoje 12:25", "Ontem 10:58", "16/12 13:27"). Colunas Vendedor e Loja só
  quando o período tem mais de um.
- 8: venda finalizada sem selo. `StatusTag` só para "Em aberto" e "Cancelada", e linha cancelada
  riscada e esmaecida.
- 2: linha inteira clicável (abre o detalhe no modal como hoje).
- 6: rodapé com "{período} · N vendas · R$ total", somando só as finalizadas.
- 10: `SkeletonRows` enquanto carrega e "Carregar mais" ao fim da lista no lugar de `Pagination`,
  mantendo a página na URL.
- Mantém 1 e 7. A aba "Sistema antigo" continua como está.
- Aceite: achar uma venda pelo nome do cliente, pelo valor e pelo número. Testes da API para o
  filtro `q`.

- Feito em 18/12/2026, com três cortes: o valor é interpretado na API (a busca é um campo só, e o
  web não sabe se o texto é nome ou valor); `StatusTag` é o `.badge` que já existia, só em "Em
  aberto" e "Cancelada"; `SkeletonRows` não foi feito, porque o `LoadState` já mostra o carregando e
  "Carregar mais" mantém a lista na tela. A página não vai para a URL: "Carregar mais" recomeça do
  início ao recarregar.

### Fase 8 — Produtos (`Products.vue`)

- 6 e 9: três cartões no topo: "Abaixo do mínimo" (estoque menor que `min_stock`), "Sem custo"
  (admin) e "Ativos". Clicar filtra a lista. A API devolve essas contagens junto com a lista (ou num
  endpoint de resumo) e ganha os filtros `below_min=true` e `missing_cost=true` (este só para admin).
- 3: busca e Categoria ficam. "Estoque abaixo de", "Falta dado de envio" e "Só inativos" viram
  atalhos (Repor, Sem custo, Falta dado de envio, Inativos) e o campo numérico sai.
- 8: `StatusTag` "abaixo do mínimo" e "sem custo" nas linhas. O selo de dado de envio continua.
- 4: para o admin, coluna Margem (%) no lugar de Custo. O custo fica na ficha do produto. Para o
  operador, nada muda.
- 10: busca e filtros sem recarregar, com `SkeletonRows`.
- Mantém 1, 2, 5 e 7.
- Aceite: operador continua sem custo e margem (teste da API). Os filtros novos com teste.

- Feito em 18/12/2026: os três cartões são os atalhos (Abaixo do mínimo, Sem custo, Ativos);
  "Falta dado de envio" e "Só inativos" continuam em Mais filtros. `?shortcut=` na URL abre a lista
  já filtrada.

### Fase 9 — Desempenho (`Performance.vue`, admin)

- 3: um seletor de período ("Últimos 12 meses" e os atalhos atuais dentro dele) e um botão
  "Filtros (n)" que abre Loja, Origem e as datas. As oito abas viram cinco (Visão geral, Vendas,
  Produtos, Clientes, Estoque e compras) e "Mais" (Vendedores, Formas de pagamento). Os filtros
  continuam na URL.
- 4: no painel escuro, faturamento e três números (Vendas, Ticket médio, Margem bruta). Itens
  vendidos, clientes identificados e clientes novos vão para as abas de cada assunto.
- 6: "O que fazer agora", logo abaixo do painel, com até três ações vindas de dados que já
  existem: produtos abaixo do mínimo, produtos sem custo com venda no período e clientes para
  reativar. Cada ação leva à tela filtrada. O "Plano de ação" atual alimenta esse bloco ou continua
  como aba, o que der menos código.
- 5: o seletor de datas aceita digitar "dez/2026", "2026" e "últimos 90 dias".
- 10: cartões e gráficos com esqueleto, cada um aparecendo quando seu dado chega.
- 9: conferir com dados reais se "Sem vendas no período anterior para comparar" aparece quando há
  histórico do SIC. Como `sales_facts` já junta o SIC, deve funcionar. No canvas o aviso apareceu
  porque o seed não tem histórico. Só mudar algo se houver problema de verdade.
- Mantém 1, 2, 7 e 8.

- Feito em 18/12/2026, em parte: cinco abas e "Mais" (Vendedores, Formas de pagamento, Plano de
  ação), placa com faturamento e três números (os outros foram para Vendas e Clientes) e "O que
  fazer agora" com até três ações. Ficaram de fora: o botão "Filtros (n)" (os filtros já cabem
  numa linha no computador), digitar "dez/2026" no período (os atalhos cobrem) e o esqueleto por
  cartão.

### Fase 10 — Contagem (`Count.vue`, celular)

- 2: campo de quantidade, botão de câmera e "Contar e ler o próximo" na metade de baixo da tela,
  perto do polegar. O campo de código continua com foco automático, como na SPEC.
- 4 e 6: progresso do inventário ("34 de 120 produtos", barra) e progresso do setor atual. Ao
  terminar um setor, resumo com as diferenças (`CountDivergence.vue`).
- 5: quantidade com `parseQuantityInput` (`2*12` mostra "= 24 UN").
- 8: diferença grande em relação ao sistema com `StatusTag`. O limite começa em 10% ou 5
  unidades, o que for maior.
- 9: sem inventário aberto, quem tem permissão de abrir vê o campo de código direto, e a primeira
  leitura abre o inventário (mesma regra e mesma permissão do botão atual). Quem não tem permissão
  vê a mensagem atual, encurtada.
- 7: o parágrafo sobre "as diferenças só mexem no estoque quando o admin fechar" vira uma linha
  discreta no rodapé do bloco.
- Mantém 1 e 3.

- Feito em 18/12/2026, em parte: `2*12` mostra "= 24 UN", ações presas perto do polegar com
  "Contar e ler o próximo", câmera ao lado do campo, contagem do setor, rodapé discreto e a
  primeira leitura abre o inventário. Ficaram de fora: a barra "34 de 120" (não há total de
  produtos por setor para dividir) e o selo de diferença grande, porque a contagem é cega: mostrar
  a diferença revelaria o estoque do sistema a quem conta. As diferenças continuam na tela do
  inventário, para o admin.

### Fase 11 — Sem internet (só com plano aprovado)

Objetivo: a venda e a contagem continuarem quando a internet da loja cair, e subirem sozinhas quando
ela voltar. Esta fase começa em modo de plano (sem escrever código) e só segue depois que o Rodrigo
aprovar. O plano precisa responder:

- O que fica disponível sem conexão: catálogo e preços em cache (IndexedDB), atualizados quando há
  conexão, e o que acontece com produto alterado no meio do caminho.
- Numeração: a venda feita sem conexão recebe número provisório, e o número definitivo vem da API.
- Estoque: a baixa acontece na API ao sincronizar. Definir o que fazer se o saldo não fechar
  (a venda entra e o saldo fica negativo para conferência, ou outra regra que respeite a seção 4 da
  SPEC).
- Idempotência: cada operação feita sem conexão leva uma chave própria para não duplicar no
  reenvio.
- Notinha: impressão local pelo programa de impressão, que já roda no computador do caixa.
- Service worker para o app abrir sem internet, e a mensagem que `ConnectionStatus` mostra
  ("Sem conexão. As vendas ficam guardadas neste computador e sobem quando voltar.").
- Testes, incluindo duas vendas do último item, uma delas feita sem conexão.

## 4. Fora do escopo

- Trocar a fonte, o fundo agrupado ou a escala de texto da HIG.
- Mudar regras de negócio da SPEC (descontos, permissões, baixa de estoque, cancelamento), exceto
  o que a Fase 11 propuser e for aprovado.
- Telas não citadas (Clientes, Notas assinadas, Estoque, Inventários, Margem, Empresa e lojas,
  Usuários). Elas recebem só o que vem da Fase 1 (menu, topo, peças compartilhadas).