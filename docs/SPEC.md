# RVendas — Especificação do núcleo interno (v1)

## 1. Contexto

O RVendas é um sistema de vendas e estoque **whitelabel** para lojas de material de construção. A
marca do produto é RVendas; o nome, os dados e o rodapé de cada loja ficam na tabela `store` e
aparecem só onde são da loja (notinha). Nenhuma loja cliente é citada no código nem na interface.

A primeira loja vai começar a vender no Mercado Livre, na Shopee e no TikTok Shop. Hoje usa um ERP
antigo feito em Delphi, rodando num PC com Windows. Nesta v1 o RVendas cobre o **núcleo interno**:

1. Login e usuários
2. Produtos e categorias, com os dados que os marketplaces exigem
3. Estoque por movimentações, com reserva para o balcão
4. Inventário (contagem física pelo celular)
5. Importação dos dados do ERP antigo, por script
6. Clientes, com cadastro completo e cuidados da LGPD
7. Venda no balcão: pedido com itens e pagamentos, baixa no estoque e margem por venda

No balcão a loja entrega só a **notinha de balcão**: um comprovante **não fiscal**, impresso em
impressora térmica ou em A4.

**Fora da v1:** integração com marketplaces, pedidos online, envio, devoluções parciais, emissão de
NF-e/NFC-e (inclusive no balcão), financeiro (contas a pagar e a receber, conciliação, fluxo de caixa, fiado/crediário) e
leitor de código de barras pela câmera. A loja vende nos marketplaces com um integrador pronto
enquanto o rvendas é construído.

## 2. Usuários e papéis

| Papel      | Pode                                                                  |
|------------|-----------------------------------------------------------------------|
| `admin`    | Tudo: usuários, produtos, custos, ajustes de estoque, fechar inventário, cancelar venda, ver margem, exportar e anonimizar cliente |
| `operator` | Consultar produtos e estoque, lançar contagem, lançar entradas e saídas, cadastrar e editar clientes, vender no balcão (com desconto até o limite) |

O primeiro admin é criado pelo `scripts/create-admin.js`, que é interativo e pede nome, login e senha.

**O operador nunca vê custo nem margem.** A API omite esses campos nas respostas para quem não é admin.

**Lojas (frentes de venda).** A empresa pode atender em várias lojas com um estoque só. Todo usuário
tem uma loja (`users.branch_id`); a venda fica na loja de quem a abriu. O operador só vê e mexe nas
vendas da loja dele (venda de outra loja responde 404, inclusive no histórico do cliente); o admin vê
todas e filtra por loja em Vendas e em Margem. Produtos, estoque, clientes e inventário são da
empresa toda.

## 3. Modelo de dados

O schema completo está em `api/migrations/001_init.sql`. Pontos principais:

- **`stock_movements` é a fonte única da verdade.** O estoque é a soma das quantidades
  (positivo entra, negativo sai). O banco bloqueia UPDATE e DELETE nessa tabela com uma trigger.
  Para corrigir, lance um `adjustment`.
- Tipos de movimentação: `in`, `out`, `adjustment`, `inventory`, `import`, `sale` e
  `sale_cancel`. As duas últimas têm `order_id` preenchido.
- **`stock_levels` (view)** expõe `stock`, `counter_reserve` e `available_online`, que é
  `stock − counter_reserve`, com piso em 0.
- **`counter_reserve`** fica no produto: é a quantidade que nunca vai para o online, porque
  o balcão vende o mesmo estoque.
- Quantidades são `numeric(12,3)`, porque a loja vende por metro e por quilo. Valores em dinheiro
  são `numeric(12,2)`.
- O produto tem `price` (venda à vista) e `cost` (último custo de compra), usado para a margem.
- **Condições de preço** (`price_terms`): `cash` (à vista), `debit`, `credit` (crédito à vista,
  cartão em 1x), `installments_3`, `installments_6`, `installments_12`, `pickup` (retirar na loja) e
  `authorized` (valor autorizado, `admin_only`). O preço à vista é `products.price`; o das outras
  condições fica em `product_prices` (`product_id`, `price_term`, `price`, `legacy_code`).
- Peso e medidas são sempre **com a embalagem final**, já que os marketplaces cobram frete e
  penalizam por esses dados.
- `legacy_code` guarda o código do produto no ERP antigo, para reimportar sem duplicar.
- Só pode existir **um inventário aberto** por vez (índice único parcial).

**Clientes**
- `customers`: `type` (`PF`/`PJ`), `document` (CPF ou CNPJ, só dígitos, único quando informado),
  `name` (nome ou razão social), `trade_name`, `state_registration` (ou `ISENTO`), `email`,
  `phone`, `mobile`, `notes`, `marketing_opt_in` (padrão `false`) com
  `marketing_opt_in_at`, `active`, `anonymized_at`, `legacy_code`.
- `customer_addresses`: vários por cliente, um marcado como `is_primary`. Campos: `postal_code`,
  `street`, `number`, `complement`, `district`, `city`, `state`, `ibge_code` (já pensando na
  NF-e), `reference` (ex.: "portão azul", útil para entrega de material).

**Venda no balcão**
- `orders`: `number` sequencial, `channel` (`counter` na v1; o campo existe para os marketplaces
  depois), `status` (`open`, `completed`, `canceled`), `customer_id` (opcional: venda para
  consumidor final), `user_id`, `subtotal`, `discount`, `total`, `notes`,
  `completed_at`, `canceled_at`, `canceled_by`, `cancel_reason`.
- `order_items`: `product_id`, `price_term`, `quantity`, `unit_price`, `discount`, `total`, e
  `unit_cost`. Preço e custo são **cópias** do produto no momento da venda: mudar o produto
  depois não altera vendas passadas.
- `order_payments`: `method`, `amount`, `fee_percent` (cópia da taxa da forma no momento da
  venda), `amount_received` e `change` (só para dinheiro).
- `store`: tabela de uma linha só, com os dados da empresa que saem na notinha: `trade_name`,
  `legal_name`, `cnpj`, `receipt_footer` (ex.: política de troca), `receipt_format` padrão
  (`80mm` ou `a4`) e `auto_print` (imprimir a notinha sozinha ao finalizar, só na térmica 80mm com
  o programa de impressão respondendo; desligado por padrão).
- `branches`: as lojas da empresa, com `name` (único), `address`, `phone` e `whatsapp`, que saem na
  notinha das vendas daquela loja. `users.branch_id` e `orders.branch_id` apontam para ela; sem loja
  informada, o usuário fica na primeira e a venda herda a loja do vendedor (gatilho no banco).
- `payment_methods`: `code` (`cash`, `pix`, `debit`, `credit`, `store_credit`, `signed_note`), `name`,
  `fee_percent` e `active`. O admin configura as taxas da maquininha.

## 4. Regras de negócio

**Produtos**
- `sku` é obrigatório e único. Se vier vazio na importação, gere um a partir do `legacy_code`.
- `ean`, quando informado, é único e tem de 8 a 14 dígitos. Valide também o dígito verificador
  GTIN em `src/lib/validation.js`.
- `ncm` tem 8 dígitos.
- Para marcar `sell_online = true`, o produto precisa ter preço, peso, altura, largura e
  comprimento. Sem isso a API retorna 422, listando os campos que faltam.
- Excluir produto é sempre lógico (`active = false`). Produto com movimentação nunca é apagado.
- **Fotos** (`product_images`): quantas quiser, a primeira é a capa. JPG, PNG ou WebP até 20 MB; a API
  guarda em JPG com até 1600 px no lado maior, mais uma miniatura de 320 px. O arquivo fica no disco
  (`IMAGES_DIR`, um volume do Docker), fora do banco e do backup dele. O endereço é público e sorteado,
  para os marketplaces buscarem a foto. A mesma foto não entra duas vezes no mesmo produto.

**Estoque**
- Saída que deixaria o saldo negativo é recusada (409), a não ser que o admin envie `force: true`.
  Nesse caso a movimentação grava o motivo obrigatório.
- Toda movimentação registra `user_id`. Ela roda numa transação que trava a linha do produto com
  `SELECT ... FOR UPDATE`, para evitar corrida entre duas vendas.

**Inventário**
- Abrir: cria o inventário `open`.
- Contar: upsert em `inventory_items`, porque uma recontagem sobrescreve a anterior.
- Prévia: para cada item contado, mostra `current_stock`, `counted` e `difference`.
- Fechar (só admin): numa transação, gera uma movimentação `inventory` com a diferença de cada
  item cuja diferença seja diferente de 0. Depois marca o inventário como `closed`.
- Produto não contado **não** é zerado, porque a contagem pode ser feita por setores.

**Importação** (por script, sem tela)
- O ERP antigo é o SIC (Delphi, tabelas Paradox em Windows-1252). O `api/scripts/import-legacy.js`
  lê uma **cópia** da pasta do SIC (`TabEst1.db` e `TabCli.db`) com o leitor de
  `api/scripts/lib/paradox.js` e grava direto no banco, numa transação. Não há CSV no meio, nem
  tela ou rota de importação.
- Produtos: o código do SIC vira `legacy_code` e `sku`; EAN só com GTIN válido de 12 a 14 dígitos;
  unidade vazia ou inválida vira `UN`; preço zerado vira null; o custo vem do preço de custo ou do
  custo médio.
- No SIC cada condição de pagamento era um produto, com a condição no nome ("CIMENTO CSN 12X",
  "... AV", "... 30 DIAS"). O importador junta as variações de mesmo nome num produto só: a
  variação à vista dá o `price`, `sku` e `legacy_code`; as outras viram `product_prices`, cada uma
  com o seu código do SIC. Grupo com a mesma condição repetida é ambíguo e não é agrupado.
- A marca sai do nome e vai para `brand`: valem as partes do campo Fabricante do SIC usadas em 3
  produtos ou mais e as marcas extras de `--brands`. Se o nome ficar sem palavra, a marca continua
  nele.
- `--review arquivo.csv` grava, para conferência na loja, as linhas agrupadas, renomeadas, sem
  preço à vista ou com condição repetida. Gere o arquivo fora do repositório.
- O **estoque não é importado**: o do SIC não é confiável (mais da metade dos produtos está
  negativa). O estoque inicial entra pela contagem do inventário.
- Histórico de vendas (`--sales`, autorizado pelo dono da loja, ver seção 10): `TabEst3A` e
  `TabEst3B` viram `legacy_sales` e `legacy_sale_items`, com vendedor, cliente e o produto do
  RVendas (a variação por condição cai no produto agrupado). Entram só vendas à vista, a prazo e
  com cartão; quantidade de 100 mil ou mais é código de barras lido no lugar errado e fica de fora.
  Serve só para o painel de desempenho: não vira pedido nem mexe no estoque.
- Clientes (autorizados pelo dono da loja, ver seção 10): CPF/CNPJ, telefone, inscrição estadual
  e endereço que não passam na validação vão para `notes`. `--uf` e `--ddd` completam a UF e o
  DDD que faltam no cadastro do SIC.
- Pode rodar de novo com uma cópia mais nova: atualiza pelos códigos do SIC, sem duplicar. O
  endereço só entra na primeira rodada. Cada rodada gera uma linha em `imports` por tabela, e as
  linhas rejeitadas ficam em `import_rows`.

**Clientes**
- CPF tem 11 dígitos. CNPJ tem 14 caracteres: os 12 primeiros podem ser letras ou números (CNPJ
  alfanumérico, emitido desde julho de 2026) e os 2 últimos são os dígitos verificadores. Valide os
  dígitos verificadores em `src/lib/validation.js`. Aceite a entrada com ou sem máscara e grave sem
  a pontuação, com letras em maiúsculas.
- O documento é opcional (cliente de balcão que só deixa nome e telefone), mas é único quando
  informado. Cadastro duplicado retorna 409 dizendo qual cliente já tem o documento.
- PJ exige `document`. `state_registration` aceita dígitos ou `ISENTO`.
- CEP com 8 dígitos e UF entre as 27 siglas válidas. Ao marcar um endereço como `is_primary`, os
  outros do mesmo cliente deixam de ser.
- Busca por nome (trigram), documento, telefone e e-mail.
- Excluir é sempre lógico (`active = false`). Cliente com pedido nunca é apagado.
- **LGPD:**
  - A base legal do cadastro é a execução da venda. `marketing_opt_in` é um consentimento
    separado, desmarcado por padrão, com a data em que foi dado.
  - **Exportar (só admin):** devolve em JSON todos os dados do cliente, endereços e pedidos
    (direito de acesso e portabilidade).
  - **Anonimizar (só admin):** a pedido do titular. Apaga nome, documento, contatos e endereços,
    troca o nome por `Cliente anonimizado #<id>` e grava `anonymized_at`. Os pedidos continuam,
    porque a loja precisa guardar o histórico das vendas. Não pode ser desfeito.
  - Listagens mostram o documento mascarado (`***.456.789-**`). O documento completo só aparece no
    detalhe do cliente.

**Venda no balcão**
- **Abrir:** cria o pedido `open`, com ou sem cliente. Um pedido aberto não mexe no estoque,
  então serve também de orçamento.
- **Itens:** adicionar, alterar quantidade e remover enquanto o pedido estiver `open`. O
  `unit_price` e o `unit_cost` são copiados do produto ao adicionar. Só produto `active`
  com preço pode ser vendido. O mesmo produto adicionado de novo na mesma condição soma na linha
  que já existe.
- **Condição do item:** cada item tem a sua `price_term` (padrão `cash`), então uma venda mistura
  condições (o cimento em 12x, a areia à vista). O preço sai de `product_prices` daquela condição;
  sem preço próprio, vale o à vista. `authorized` só o admin usa, porque é preço abaixo do à vista.
  Trocar a condição ou a marca (outro produto de mesmo nome) de um item repreça a linha pela tabela,
  com a mesma quantidade e desconto; se já houver linha igual, soma nela.
  As formas de pagamento não dependem da condição; só a soma precisa fechar o total.
- **Crediário e nota assinada:** pagamento `store_credit` ou `signed_note` (o cliente assina a nota e
  paga depois) exige cliente na venda. Controle de contas a receber fica para outra fase.
- **Desconto:** por item ou no total do pedido. O desconto do pedido é rateado entre os itens na
  proporção do valor de cada um, para a margem por item sair certa. O operador pode dar até
  `OPERATOR_MAX_DISCOUNT` % sobre o subtotal. Acima disso, só o admin (403).
- **Totais:** `item.total = quantity × unit_price − discount`; `order.total = subtotal −
  discount`. A API recalcula tudo no servidor e ignora totais enviados pelo cliente.
- **Finalizar:** numa transação:
  1. Trava as linhas dos produtos com `SELECT ... FOR UPDATE`, **em ordem de `product_id`**, para
     duas vendas com os mesmos itens não travarem uma à outra.
  2. Confere o saldo de cada item. O balcão pode usar a reserva, então vale o `stock` inteiro. Se
     algum item ficaria negativo, recusa com 409 listando os itens, a não ser que o admin envie
     `force: true` com motivo.
  3. Confere os pagamentos: a soma tem de ser igual ao total. Em dinheiro, `amount_received` pode
     ser maior e a API calcula o `change`. Diferença em qualquer outra forma é 422.
  4. Lança uma movimentação `sale` (quantidade negativa) por item, com `order_id`.
  5. Marca o pedido como `completed` com `completed_at`.
- **Cancelar aberto:** qualquer um que possa vender. Só muda o status, porque não houve baixa.
- **Cancelar finalizado (só admin):** exige motivo. Numa transação, lança uma movimentação
  `sale_cancel` (quantidade positiva) por item e marca o pedido como `canceled`. Pedido
  finalizado nunca é editado: para corrigir, cancela e faz outro.
- **Notinha de balcão:** comprovante **não fiscal** do pedido, impresso pelo navegador
  (`window.print()`), sem driver nem comando ESC/POS. Dois formatos, escolhidos na hora de imprimir
  (o padrão vem de `store.receipt_format`):
  - `80mm`: bobina térmica, uma coluna, fonte monoespaçada, nome do produto quebrando
    linha
  - `a4`: folha inteira, com tabela de itens e espaço para assinatura do cliente
  - Conteúdo: dados da loja, número e data do pedido, vendedor, cliente (nome, documento e
    endereço principal, se houver), itens (código, nome, quantidade com unidade, preço unitário,
    desconto, total), subtotal, desconto, total, pagamentos com troco, observações e rodapé.
  - O texto **"NÃO É DOCUMENTO FISCAL"** aparece sempre, no topo e no fim.
  - Pedido `open` sai com o título **ORÇAMENTO** e a data de emissão; pedido `completed` sai
    como **COMPROVANTE DE VENDA**; pedido `canceled` sai com **CANCELADO** em destaque.
  - Custo e margem nunca aparecem na notinha, mesmo para o admin.
  - Pode ser reimpressa a qualquer momento pela tela de vendas.
- **Margem por venda** (só admin), calculada sobre as cópias gravadas no pedido:
  - por item: `revenue = total do item (já com o rateio do desconto do pedido)`,
    `cost = quantity × unit_cost`, `fee = revenue × taxa média ponderada dos pagamentos`,
    `margin = revenue − cost − fee` e `margin_percent = margin ÷ revenue`
  - por pedido: a soma dos itens
  - item sem custo cadastrado entra com custo 0 e sai marcado como `missing_cost`, para não esconder
    margem falsa
  - relatório por período: os pedidos finalizados com a margem de cada um e o total do período

## 5. Autenticação

- `POST /api/auth/login`: verifica a senha com `crypto.scrypt` e `timingSafeEqual`. Gera um token
  com `randomBytes(32)` em base64url e grava o **sha256** do token em `sessions`. Devolve o cookie
  `rv_session` com `HttpOnly`, `SameSite=Lax`, `Secure` em produção, `Path=/` e validade de
  `SESSION_HOURS`.
- O middleware `authenticate` lê o cookie, busca a sessão válida e põe `req.user`.
- O middleware `requireRole('admin')` protege as rotas de admin.
- `POST /api/auth/logout` apaga a sessão.
- Limitar o login a 5 tentativas a cada 15 minutos por IP e login, em memória.
- Uma limpeza de sessões expiradas roda na subida da app e a cada hora.

## 6. API

Respostas em JSON. Erros no formato `{ "error": { "code": "...", "message": "...", "fields": {...} } }`.
Listagens paginadas com `?page=1&per_page=50`, que retornam `{ items, total, page, per_page }`.

| Método | Rota | Papel | Descrição |
|---|---|---|---|
| POST | /api/auth/login | — | Login |
| POST | /api/auth/logout | logado | Logout |
| GET | /api/auth/me | logado | Usuário atual |
| GET/POST | /api/users | admin | Listar / criar |
| PATCH | /api/users/:id | admin | Editar, ativar/desativar, trocar senha |
| GET/POST | /api/categories | logado / admin | Listar / criar |
| PATCH/DELETE | /api/categories/:id | admin | Editar / remover (se vazia) |
| GET | /api/products | logado | Busca `?q=` (nome trigram, sku, ean), filtros `category_id`, `sell_online`, `missing_shipping_data=true`, `below=` (saldo menor que), `below_min=true` (saldo menor que `min_stock`), `missing_cost=true` (sem custo; 403 sem a permissão de ver custo), `name=` (nome exato: as marcas do mesmo produto), `brand=` (marca exata), `missing_brand=true`, `missing_category=true`. Cada item traz `stock` e `available_online`; a resposta traz `counts` dos ativos (`below_min`, `missing_brand`, `missing_category`, `active` e, para quem vê custo, `missing_cost`) |
| GET | /api/products/brands | logado | Marcas dos produtos ativos, com a contagem |
| POST | /api/products/brands/merge | admin | Unir marcas `{ brands: [...], keep }`: todos os produtos delas ficam com `keep` (uma da lista); devolve quantos mudaram |
| GET | /api/products/:id | logado | Detalhe com saldo e `prices` por condição |
| GET/POST | /api/products/:id/images | logado / admin | Listar / enviar foto (o corpo é o arquivo) |
| PUT | /api/products/:id/images/order | admin | Mudar a ordem: `{ ids: [...] }` com todas; a primeira é a capa |
| DELETE | /api/products/:id/images/:image_id | admin | Excluir foto |
| GET | /api/images/:file.jpg | público | A foto; `:file-thumb.jpg` é a miniatura |
| GET | /api/products/code/:code | logado | Busca exata por EAN ou SKU (para a contagem e a venda) |
| POST | /api/products | admin | Criar; `prices: { condição: preço }` para as condições além do à vista |
| PATCH | /api/products/:id | admin | Editar; em `prices`, valor null apaga o preço da condição |
| GET | /api/stock/movements | logado | Histórico com o saldo depois de cada linha; `?product_id=`, `?order_id=`, `?type=`, `?user_id=`, `?from=`, `?to=` (dia da loja), `?q=` (nome ou SKU) |
| POST | /api/stock/movements | operador+ | Lançar entrada ou saída; `adjustment` só admin |
| GET/POST | /api/inventories | logado / admin | Listar / abrir |
| GET | /api/inventories/:id | logado | Detalhe com prévia de diferenças |
| PUT | /api/inventories/:id/items/:product_id | operador+ | Lançar ou recontar `{ quantity, section }` |
| POST | /api/inventories/:id/close | admin | Fechar e gerar ajustes |
| POST | /api/inventories/:id/cancel | admin | Cancelar sem gerar ajustes |
| GET | /api/customers | logado | Busca `?q=` (nome trigram, documento, telefone, e-mail), filtro `active` |
| GET | /api/customers/:id | logado | Detalhe com endereços e últimos pedidos |
| POST | /api/customers | operador+ | Criar (com endereços) |
| PATCH | /api/customers/:id | operador+ | Editar, ativar/desativar |
| POST/PATCH/DELETE | /api/customers/:id/addresses[/:address_id] | operador+ | Gerenciar endereços |
| GET | /api/customers/:id/export | admin | Exportação LGPD (JSON) |
| POST | /api/customers/:id/anonymize | admin | Anonimização LGPD |
| GET | /api/store | logado | Dados da loja para a notinha e a marca no topo (nome, logo) |
| PATCH | /api/store | admin | Editar dados da loja, logo e formato padrão da notinha |
| GET | /api/branches | logado | Listar as lojas |
| POST | /api/branches | admin | Criar `{ name, address?, phone?, whatsapp? }` |
| PATCH | /api/branches/:id | admin | Editar loja |
| GET | /api/price-terms | logado | Condições de preço, na ordem de exibição |
| GET | /api/payment-methods | logado | Listar, na ordem fixa da empresa (`position`) |
| PUT | /api/payment-methods/order | admin | Nova ordem: `{ codes }` com todas as formas, cada uma uma vez |
| PATCH | /api/payment-methods/:code | admin | Editar taxa, ativar/desativar |
| GET | /api/orders | logado | Listar, filtros `status`, `customer_id`, `user_id`, `branch_id` (só admin), `from`, `to`, `payment` (código da forma) e `q` (uma busca só: número, nome do cliente sem acento e em qualquer ordem, CPF/CNPJ com ou sem pontuação, valor exato do total como `123,45` ou `R$ 1.234,50`); cada pedido traz as formas usadas; `summary` traz quantas finalizadas e quanto somam com os mesmos filtros; operador só vê a loja dele |
| GET | /api/orders/legacy | logado | Vendas do SIC, só consulta: `?number=&customer=&from=&to=`, paginadas, a mais recente primeiro |
| GET | /api/orders/cash-closing | logado | Fechamento de caixa `?date=&branch_id=` (padrão: hoje; operador fica na loja dele): totais das finalizadas no dia, por forma de pagamento (com taxa, recebido e troco), por vendedor, canceladas no dia, abertas e a lista das vendas |
| POST | /api/orders | operador+ | Abrir `{ customer_id?, notes? }` |
| GET | /api/orders/:id | logado | Detalhe com itens e pagamentos (margem só para admin) |
| PATCH | /api/orders/:id | operador+ | Cliente, desconto do pedido, observações (só `open`) |
| POST | /api/orders/:id/items | operador+ | Adicionar `{ product_id, quantity, price_term?, discount? }` |
| PATCH/DELETE | /api/orders/:id/items/:item_id | operador+ | Alterar quantidade, desconto, preço, condição (`price_term`) ou marca (`product_id`) / remover |
| POST | /api/orders/:id/complete | operador+ | `{ payments: [...], force?, reason? }`; `force` só admin |
| POST | /api/orders/:id/cancel | operador+ / admin | `{ reason }`; pedido finalizado só admin |
| GET | /api/analytics | admin | Painel de desempenho: `?from=&to=&seller=&brand=&product_id=&customer_id=`; totais e período anterior, série, rankings, dia da semana, curva ABC, clientes para reativar, clientes novos, produtos em alta e em queda, formas de pagamento (só vendas do RVendas) e `stock_entries` (entradas de estoque lançadas por pessoa: `entries` e `products`); `from=all` começa na primeira venda |
| GET | /api/analytics/sales | admin | Vendas (do SIC e do RVendas) com os mesmos filtros, paginadas, a mais recente primeiro |
| GET | /api/reports/margin | admin | `?from=&to=&branch_id=`: pedidos do período com margem, e o total |
| GET | /api/health | — | Health check (consulta o banco) |

## 7. Web (Vue 3)

Mobile-first, porque a contagem é feita no celular, andando pela loja.

- **Login**
- **Produtos:** busca, filtros, edição (com um campo de preço por condição). Um selo "falta dado de envio" aparece quando falta peso ou
  medida. O campo de custo só aparece para o admin.
- **Produto:** fotos, dados em três grupos (preço e estoque, identificação, venda online, com o nome do
  dado de envio que falta) e histórico de movimentações. Editar e lançar estoque ficam no topo; unir e
  excluir, que são raros, no pé
- **Fichas e formulários em modal:** produto, cliente e venda abrem num modal por cima da lista, não
  numa tela nova; cadastrar e editar produto e cliente também. O endereço fica em `?open=<id>` (ficha)
  ou `?edit=<id|new>` (formulário), e o voltar do navegador fecha. Os endereços antigos
  (`/products/:id`, `/products/new`, `/customers/:id/edit`...) redirecionam para a lista com o
  modal aberto. Salvar mostra a ficha do item salvo; sair com alterações pede confirmação. No inventário, o nome do produto abre a ficha ali mesmo.
- **Estoque:** lançar entrada ou saída
- **Contagem:** tela única para o celular. Tem um campo grande de código (EAN ou SKU) com foco
  automático, mostra o produto encontrado e um campo de quantidade. Enter confirma e volta para o
  campo de código. Mostra a lista dos últimos itens contados e o setor atual fixado no topo.
- **Inventários:** abrir, ver a prévia de diferenças e fechar (admin)
- **Clientes:** busca, cadastro PF/PJ com máscara de CPF/CNPJ, CEP e telefone, endereços,
  histórico de compras. Botões de exportar e anonimizar só para o admin, e anonimizar pede
  confirmação digitando o nome do cliente.
- **Venda (balcão):** pensada para o computador do caixa, mas usável no celular. Campo de código
  com foco automático, como na contagem (Enter adiciona o item), busca por nome como alternativa,
  o produto escolhido entra direto na venda, na condição do último item (à vista na primeira). No
  item, quantidade, **Marca** (os produtos de mesmo nome), **Condição** (cada uma com o seu preço),
  preço e desconto se trocam; escolhido pelo nome, o item já abre com esses campos. Lista de itens com quantidade e desconto editáveis, cliente opcional (busca ou cadastro rápido
  sem sair da tela), totais sempre visíveis e, ao finalizar, os pagamentos com cálculo de troco.
  Depois de finalizar, mostra o resumo e o botão de imprimir a notinha, já no formato padrão.
- **Notinha:** um componente de impressão único, com CSS `@media print` e `@page` para cada
  formato (A4, e na térmica 80mm de largura com a altura medida da notinha) e só a notinha visível
  na impressão. Rota própria (`/orders/:id/receipt?format=`) para abrir e imprimir.
- **Impressão na térmica em texto:** o navegador só imprime imagem, e a térmica instalada com o
  driver "Generic / Text Only" (como o sistema antigo usa) imprime imagem em branco. O programa de
  impressão `web/public/print-agent.ps1` (PowerShell do próprio Windows, sem instalar nada) roda no
  computador do caixa em `127.0.0.1:9123`, só aceita pedidos das origens do RVendas e manda a
  notinha em texto (página de código 1252 por padrão, CR LF, avanço e corte opcional) direto para a impressora,
  como trabalho RAW. A notinha mostra "Imprimir na térmica" quando o programa responde, e as
  instruções para baixá-lo quando não. Instalação: botão direito no arquivo > "Executar com o
  PowerShell", escolher a impressora; ele abre sozinho com o Windows. Configuração em
  `%LOCALAPPDATA%\RVendas\print-agent.json` (`printer`, `columns`, `codepage`, `feed`, `cut`).
- **Vendas:** lista de pedidos com filtros (inclusive forma de pagamento e os atalhos Hoje e Ontem),
  detalhe, reimpressão da notinha e cancelamento (admin para finalizados). O histórico do SIC fica
  na aba **Sistema antigo**, só para consulta (nº, data, cliente, itens, vendedor e valor, com busca
  por nº, cliente e período): não tem pagamento nem baixa de estoque e não entra no fechamento.
- **Fechamento de caixa:** item do menu (grupo Balcão) e link em Nova venda e em Vendas, que
  abre, em outra aba, o relatório do dia filtrado (ou de hoje) para conferir a gaveta e imprimir em A4 (`/cash-closing?date=&branch_id=`).
- **Loja** (admin): dados da loja, rodapé e formato padrão da notinha
- **Desempenho** (admin): faturamento do período com a variação sobre o período anterior de mesmo
  tamanho, gráfico no tempo (com tabela), produtos, marcas, vendedores, dia da semana, clientes que
  mais compram, curva ABC e clientes para reativar (3 compras ou mais, sem comprar há mais de 3
  meses). Atalhos de período contados da última venda. Clicar num produto, marca, vendedor ou
  cliente filtra o painel inteiro; os filtros ficam na URL. Com um produto ou cliente filtrado, lista
  as vendas dele. As fichas de produto e cliente levam ao painel já filtrado, desde a primeira venda.
  Mostra também clientes novos, produtos em alta e em queda e formas de pagamento. Lê a view
  `sales_facts`, que junta o histórico do SIC e as vendas finalizadas no RVendas.
- **Margem** (admin): relatório por período, com a margem de cada pedido e o total, e destaque para itens
  `missing_cost` e margem negativa
- **Formas de pagamento** (admin): taxas
- **Auditoria** (admin): tudo que foi criado, alterado ou apagado no sistema, com quem fez, quando, IP,
  aparelho e o antes e depois de cada campo. Quem grava é um trigger `audit` em cada tabela
  (`audit_log`, migration 029), que descobre a pessoa por `app.actor`, definido em `inTransaction`.
  O registro é imutável; a exceção é anonimizar cliente (LGPD), que apaga os dados pessoais dele também
  aqui. Senha e logo entram só como "mudou". Filtros: texto ou valor, período, quem, cadastro, ação e
  campo; a ficha do produto abre a auditoria só dele. Fora: login e as tabelas da importação do SIC.
- **Auditoria de estoque** (admin): toda movimentação de estoque (venda, inventário fechado, entrada,
  saída, ajuste, importação), do mais novo para o mais antigo, com quem lançou, a origem (venda ou
  inventário, com link), o motivo e o saldo do produto logo depois. Filtros: produto, período, tipo e usuário.
- **Usuários** (admin)

Use um cliente `fetch` único em `web/src/api/` com `credentials: 'include'`, que trata 401
redirecionando para o login.

## 8. Infra

- `docker-compose.yml` com `api` e `web`, este como build estático servido pelo nginx.
- Os serviços expostos ficam na rede externa `proxy`, a mesma do nginx de proxy reverso da VPS.
  A API fica só na rede interna.
- O banco é o PostgreSQL do próprio servidor (13 ou mais novo), preparado com
  `scripts/setup-db.sh` (usuário, banco e extensões). A API o alcança por `host.docker.internal`
  e aplica as migrations ao subir. `pg_dump` diário por cron no host.

## 9. Fases (um prompt por fase no Claude Code)

Cada fase termina com os testes passando, a lista de arquivos alterados e uma sugestão de commit.
**Sem commit nem push.**

1. **Base:** monorepo `api/` + `web/`, `package.json` com ESM, `src/app.js` / `server.js`,
   `db/pool.js` com helper `inTransaction(fn)`, runner de migrations (`scripts/migrate.js` com tabela
   `schema_migrations`, cada arquivo numa transação), `/api/health`, tratador de erros padrão,
   `.env.example` e `docker-compose.yml`. Adicione a migration `001_init.sql` com o schema de
   todas as fases.
2. **Auth e usuários:** `lib/password.js`, `lib/cookies.js`, middlewares, rotas de auth e usuários,
   `scripts/create-admin.js` e testes de login, sessão expirada e papel.
3. **Catálogo:** categorias e produtos com todas as regras da seção 4 (incluindo `cost` oculto
   para o operador), busca trigram e testes.
4. **Estoque:** movimentações com trava `FOR UPDATE`, saldo, reserva, recusa de saldo negativo e
   testes, incluindo um teste de concorrência com duas saídas simultâneas.
5. **Inventário:** abrir, contar (upsert), prévia, fechar e cancelar, com testes.
6. **Clientes:** cadastro PF/PJ com validação de CPF/CNPJ, endereços, busca, exportação e
   anonimização LGPD, com testes.
7. **Venda no balcão:** dados da loja, formas de pagamento, pedidos, itens, descontos com rateio e limite do
   operador, finalizar com baixa no estoque, cancelar com estorno, margem por pedido e relatório,
   com testes, incluindo:
   - concorrência: duas vendas simultâneas do último item, só uma finaliza
   - duas vendas com os mesmos produtos em ordem inversa, sem deadlock
   - pagamento que não fecha o total
   - cancelamento que devolve o estoque
   - margem com desconto rateado e taxa de cartão
   - operador não recebe custo nem margem
8. **Importação:** `api/scripts/import-legacy.js` lê as tabelas Paradox do SIC e grava direto no
   banco (feito; ver "Importação" na seção 4).
9. **Web:** telas da seção 7, começando por Login, Contagem e Venda (com a notinha, testada numa
   térmica de 80mm de verdade e em A4).
10. **ERP antigo:** feito junto com a fase 8. O ERP é o SIC, em Paradox, e o importador lê os
    arquivos dele sem extrator separado.

## 10. Dados do ERP antigo e privacidade

- Rode o `inspect-erp.ps1` só com autorização do dono da loja. O script é somente leitura.
- **Antes de mexer em qualquer coisa, faça uma cópia** dos arquivos de dados e trabalhe na cópia,
  nunca no ERP em uso. Com Firebird, copie o `.fdb` com o ERP fechado (fora do expediente) ou use
  `gbak` para gerar um backup consistente.
- Traga do ERP **produtos, preços, custos e estoque**. **Clientes** só com autorização expressa do
  dono da loja e apenas os campos do cadastro da seção 3, mais o **histórico de compras** (o que
  cada cliente comprou, quando e de quem), que o dono autorizou em 15/12/2026 para o painel de
  desempenho. Continuam de fora limite de crédito e débitos em aberto.
- O CSV de clientes extraído contém dados pessoais: gere-o fora do repositório, não o versione, não
  o envie para serviços externos e apague-o depois de importado.
