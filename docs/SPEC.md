# RVendas — Especificação do núcleo interno (v1)

## 1. Contexto

O RVendas é um sistema de vendas e estoque **whitelabel** para lojas de material de construção. A
marca do produto é RVendas; o nome, os dados e o rodapé de cada loja ficam na tabela `loja` e
aparecem só onde são da loja (notinha). Nenhuma loja cliente é citada no código nem na interface.

A primeira loja vai começar a vender no Mercado Livre, na Shopee e no TikTok Shop. Hoje usa um ERP
antigo feito em Delphi, rodando num PC com Windows. Nesta v1 o RVendas cobre o **núcleo interno**:

1. Login e usuários
2. Produtos e categorias, com os dados que os marketplaces exigem
3. Estoque por movimentações, com reserva para o balcão
4. Inventário (contagem física pelo celular)
5. Importação de CSV, usada para a contagem e para os dados do ERP antigo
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
| `admin`    | Tudo: usuários, produtos, custos, ajustes de estoque, fechar inventário, aplicar importação, cancelar venda, ver margem, exportar e anonimizar cliente |
| `operador` | Consultar produtos e saldos, lançar contagem, lançar entradas e saídas, cadastrar e editar clientes, vender no balcão (com desconto até o limite) |

O primeiro admin é criado pelo `scripts/criar-admin.js`, que é interativo e pede nome, login e senha.

**O operador nunca vê custo nem margem.** A API omite esses campos nas respostas para quem não é admin.

## 3. Modelo de dados

O schema completo está em `api/migrations/001_init.sql`. Pontos principais:

- **`movimentacoes_estoque` é a fonte única da verdade.** O saldo é a soma das quantidades
  (positivo entra, negativo sai). O banco bloqueia UPDATE e DELETE nessa tabela com uma trigger.
  Para corrigir, lance um `ajuste`.
- Tipos de movimentação: `entrada`, `saida`, `ajuste`, `inventario`, `importacao`, `venda` e
  `cancelamento_venda`. As duas últimas têm `pedido_id` preenchido.
- **`estoque_saldos` (view)** expõe `saldo`, `reserva_balcao` e `disponivel_online`, que é
  `saldo − reserva`, com piso em 0.
- **`estoque_reserva_balcao`** fica no produto: é a quantidade que nunca vai para o online, porque
  o balcão vende o mesmo estoque.
- Quantidades são `numeric(12,3)`, porque a loja vende por metro e por quilo. Valores em dinheiro
  são `numeric(12,2)`.
- O produto tem `preco` (venda) e `custo` (último custo de compra), usado para a margem.
- Peso e medidas são sempre **com a embalagem final**, já que os marketplaces cobram frete e
  penalizam por esses dados.
- `legado_codigo` guarda o código do produto no ERP antigo, para reimportar sem duplicar.
- Só pode existir **um inventário aberto** por vez (índice único parcial).

**Clientes**
- `clientes`: `tipo` (`PF`/`PJ`), `documento` (CPF ou CNPJ, só dígitos, único quando informado),
  `nome` (nome ou razão social), `nome_fantasia`, `inscricao_estadual` (ou `ISENTO`), `email`,
  `telefone`, `celular`, `observacoes`, `aceita_marketing` (padrão `false`) com
  `aceita_marketing_em`, `ativo`, `anonimizado_em`, `legado_codigo`.
- `clientes_enderecos`: vários por cliente, um marcado como `principal`. Campos: `cep`,
  `logradouro`, `numero`, `complemento`, `bairro`, `cidade`, `uf`, `codigo_ibge` (já pensando na
  NF-e), `referencia` (ex.: "portão azul", útil para entrega de material).

**Venda no balcão**
- `pedidos`: `numero` sequencial, `canal` (`balcao` na v1; o campo existe para os marketplaces
  depois), `status` (`aberto`, `finalizado`, `cancelado`), `cliente_id` (opcional: venda para
  consumidor final), `usuario_id`, `subtotal`, `desconto`, `total`, `observacoes`,
  `finalizado_em`, `cancelado_em`, `cancelado_por`, `motivo_cancelamento`.
- `pedido_itens`: `produto_id`, `quantidade`, `preco_unitario`, `desconto`, `total`, e
  `custo_unitario`. Preço e custo são **cópias** do produto no momento da venda: mudar o produto
  depois não altera vendas passadas.
- `pedido_pagamentos`: `forma`, `valor`, `taxa_percentual` (cópia da taxa da forma no momento da
  venda), `valor_recebido` e `troco` (só para dinheiro).
- `loja`: tabela de uma linha só, com os dados que saem na notinha: `nome_fantasia`,
  `razao_social`, `cnpj`, `endereco`, `telefone`, `whatsapp`, `rodape_notinha` (ex.: política de
  troca) e `formato_notinha` padrão (`80mm` ou `a4`).
- `formas_pagamento`: `codigo` (`dinheiro`, `pix`, `debito`, `credito`), `nome`,
  `taxa_percentual` e `ativo`. O admin configura as taxas da maquininha.

## 4. Regras de negócio

**Produtos**
- `sku` é obrigatório e único. Se vier vazio na importação, gere um a partir do `legado_codigo`.
- `ean`, quando informado, é único e tem de 8 a 14 dígitos. Valide também o dígito verificador
  GTIN em `src/lib/validacao.js`.
- `ncm` tem 8 dígitos.
- Para marcar `vender_online = true`, o produto precisa ter preço, peso, altura, largura e
  comprimento. Sem isso a API retorna 422, listando os campos que faltam.
- Excluir produto é sempre lógico (`ativo = false`). Produto com movimentação nunca é apagado.

**Estoque**
- Saída que deixaria o saldo negativo é recusada (409), a não ser que o admin envie `forcar: true`.
  Nesse caso a movimentação grava o motivo obrigatório.
- Toda movimentação registra `usuario_id`. Ela roda numa transação que trava a linha do produto com
  `SELECT ... FOR UPDATE`, para evitar corrida entre duas vendas.

**Inventário**
- Abrir: cria o inventário `aberto`.
- Contar: upsert em `inventario_itens`, porque uma recontagem sobrescreve a anterior.
- Prévia: para cada item contado, mostra `saldo_atual`, `contado` e `diferenca`.
- Fechar (só admin): numa transação, gera uma movimentação `inventario` com a diferença de cada
  item cuja diferença seja diferente de 0. Depois marca o inventário como `fechado`.
- Produto não contado **não** é zerado, porque a contagem pode ser feita por setores.

**Importação** (sempre em 2 passos)
1. **Upload e validação:** lê o CSV, normaliza cada linha, valida e grava em `importacao_linhas`
   com status `ok`, `erro` ou `ignorada`. Nada toca em `produtos`, `clientes` nem no estoque. A
   importação fica `validada`.
2. **Aplicar (só admin):** numa transação, aplica só as linhas `ok`. Faz upsert de produtos por
   `legado_codigo` ou `sku`. Quando a linha traz quantidade, lança uma movimentação `importacao`
   com a diferença para o saldo atual. A importação fica `aplicada`.
- CSV de contagem: as colunas mínimas são `sku` ou `ean`, e `quantidade`. Lançar como itens do
  inventário aberto.
- CSV de produtos: os cabeçalhos são mapeados por um dicionário de sinônimos (ex.: `codigo`,
  `cod`, `código` → `legado_codigo`; `descricao`, `produto` → `nome`; `custo`, `preco_custo`,
  `preço de custo` → `custo`).
- CSV de clientes: upsert por `legado_codigo` ou `documento`, com as mesmas validações do cadastro.
  Só pode ser usado com a autorização do dono da loja (ver seção 10).
- Aceitar `;` ou `,` como separador, e decimal com vírgula. Detectar UTF-8 ou Latin-1, porque ERP
  antigo costuma exportar em Latin-1.

**Clientes**
- CPF tem 11 dígitos. CNPJ tem 14 caracteres: os 12 primeiros podem ser letras ou números (CNPJ
  alfanumérico, emitido desde julho de 2026) e os 2 últimos são os dígitos verificadores. Valide os
  dígitos verificadores em `src/lib/validacao.js`. Aceite a entrada com ou sem máscara e grave sem
  a pontuação, com letras em maiúsculas.
- O documento é opcional (cliente de balcão que só deixa nome e telefone), mas é único quando
  informado. Cadastro duplicado retorna 409 dizendo qual cliente já tem o documento.
- PJ exige `documento`. `inscricao_estadual` aceita dígitos ou `ISENTO`.
- CEP com 8 dígitos e UF entre as 27 siglas válidas. Ao marcar um endereço como `principal`, os
  outros do mesmo cliente deixam de ser.
- Busca por nome (trigram), documento, telefone e e-mail.
- Excluir é sempre lógico (`ativo = false`). Cliente com pedido nunca é apagado.
- **LGPD:**
  - A base legal do cadastro é a execução da venda. `aceita_marketing` é um consentimento
    separado, desmarcado por padrão, com a data em que foi dado.
  - **Exportar (só admin):** devolve em JSON todos os dados do cliente, endereços e pedidos
    (direito de acesso e portabilidade).
  - **Anonimizar (só admin):** a pedido do titular. Apaga nome, documento, contatos e endereços,
    troca o nome por `Cliente anonimizado #<id>` e grava `anonimizado_em`. Os pedidos continuam,
    porque a loja precisa guardar o histórico das vendas. Não pode ser desfeito.
  - Listagens mostram o documento mascarado (`***.456.789-**`). O documento completo só aparece no
    detalhe do cliente.

**Venda no balcão**
- **Abrir:** cria o pedido `aberto`, com ou sem cliente. Um pedido aberto não mexe no estoque,
  então serve também de orçamento.
- **Itens:** adicionar, alterar quantidade e remover enquanto o pedido estiver `aberto`. O
  `preco_unitario` e o `custo_unitario` são copiados do produto ao adicionar. Só produto `ativo`
  com `preco` pode ser vendido. O mesmo produto adicionado de novo soma na linha que já existe.
- **Desconto:** por item ou no total do pedido. O desconto do pedido é rateado entre os itens na
  proporção do valor de cada um, para a margem por item sair certa. O operador pode dar até
  `DESCONTO_MAX_OPERADOR` % sobre o subtotal. Acima disso, só o admin (403).
- **Totais:** `item.total = quantidade × preco_unitario − desconto`; `pedido.total = subtotal −
  desconto`. A API recalcula tudo no servidor e ignora totais enviados pelo cliente.
- **Finalizar:** numa transação:
  1. Trava as linhas dos produtos com `SELECT ... FOR UPDATE`, **em ordem de `produto_id`**, para
     duas vendas com os mesmos itens não travarem uma à outra.
  2. Confere o saldo de cada item. O balcão pode usar a reserva, então vale o `saldo` inteiro. Se
     algum item ficaria negativo, recusa com 409 listando os itens, a não ser que o admin envie
     `forcar: true` com motivo.
  3. Confere os pagamentos: a soma tem de ser igual ao total. Em dinheiro, `valor_recebido` pode
     ser maior e a API calcula o `troco`. Diferença em qualquer outra forma é 422.
  4. Lança uma movimentação `venda` (quantidade negativa) por item, com `pedido_id`.
  5. Marca o pedido como `finalizado` com `finalizado_em`.
- **Cancelar aberto:** qualquer um que possa vender. Só muda o status, porque não houve baixa.
- **Cancelar finalizado (só admin):** exige motivo. Numa transação, lança uma movimentação
  `cancelamento_venda` (quantidade positiva) por item e marca o pedido como `cancelado`. Pedido
  finalizado nunca é editado: para corrigir, cancela e faz outro.
- **Notinha de balcão:** comprovante **não fiscal** do pedido, impresso pelo navegador
  (`window.print()`), sem driver nem comando ESC/POS. Dois formatos, escolhidos na hora de imprimir
  (o padrão vem de `loja.formato_notinha`):
  - `80mm`: bobina térmica, uma coluna, fonte monoespaçada, nome do produto quebrando
    linha
  - `a4`: folha inteira, com tabela de itens e espaço para assinatura do cliente
  - Conteúdo: dados da loja, número e data do pedido, vendedor, cliente (nome, documento e
    endereço principal, se houver), itens (código, nome, quantidade com unidade, preço unitário,
    desconto, total), subtotal, desconto, total, pagamentos com troco, observações e rodapé.
  - O texto **"NÃO É DOCUMENTO FISCAL"** aparece sempre, no topo e no fim.
  - Pedido `aberto` sai com o título **ORÇAMENTO** e a data de emissão; pedido `finalizado` sai
    como **COMPROVANTE DE VENDA**; pedido `cancelado` sai com **CANCELADO** em destaque.
  - Custo e margem nunca aparecem na notinha, mesmo para o admin.
  - Pode ser reimpressa a qualquer momento pela tela de vendas.
- **Margem por venda** (só admin), calculada sobre as cópias gravadas no pedido:
  - por item: `receita = total do item (já com o rateio do desconto do pedido)`,
    `custo = quantidade × custo_unitario`, `taxa = receita × taxa média ponderada dos pagamentos`,
    `margem = receita − custo − taxa` e `margem_percentual = margem ÷ receita`
  - por pedido: a soma dos itens
  - item sem custo cadastrado entra com custo 0 e sai marcado como `sem_custo`, para não esconder
    margem falsa
  - relatório por período: os pedidos finalizados com a margem de cada um e o total do período

## 5. Autenticação

- `POST /api/auth/login`: verifica a senha com `crypto.scrypt` e `timingSafeEqual`. Gera um token
  com `randomBytes(32)` em base64url e grava o **sha256** do token em `sessoes`. Devolve o cookie
  `rv_sessao` com `HttpOnly`, `SameSite=Lax`, `Secure` em produção, `Path=/` e validade de
  `SESSAO_HORAS`.
- O middleware `autenticar` lê o cookie, busca a sessão válida e põe `req.usuario`.
- O middleware `exigirPapel('admin')` protege as rotas de admin.
- `POST /api/auth/logout` apaga a sessão.
- Limitar o login a 5 tentativas a cada 15 minutos por IP e login, em memória.
- Uma limpeza de sessões expiradas roda na subida da app e a cada hora.

## 6. API

Respostas em JSON. Erros no formato `{ "erro": { "codigo": "...", "mensagem": "...", "campos": {...} } }`.
Listagens paginadas com `?pagina=1&por_pagina=50`, que retornam `{ itens, total, pagina, por_pagina }`.

| Método | Rota | Papel | Descrição |
|---|---|---|---|
| POST | /api/auth/login | — | Login |
| POST | /api/auth/logout | logado | Logout |
| GET | /api/auth/eu | logado | Usuário atual |
| GET/POST | /api/usuarios | admin | Listar / criar |
| PATCH | /api/usuarios/:id | admin | Editar, ativar/desativar, trocar senha |
| GET/POST | /api/categorias | logado / admin | Listar / criar |
| PATCH/DELETE | /api/categorias/:id | admin | Editar / remover (se vazia) |
| GET | /api/produtos | logado | Busca `?q=` (nome trigram, sku, ean), filtros `categoria_id`, `vender_online`, `sem_dados_envio=true`, `abaixo_de=` (saldo menor que). Cada item traz `saldo` e `disponivel_online` |
| GET | /api/produtos/:id | logado | Detalhe com saldo |
| GET | /api/produtos/codigo/:codigo | logado | Busca exata por EAN ou SKU (para a contagem e a venda) |
| POST | /api/produtos | admin | Criar |
| PATCH | /api/produtos/:id | admin | Editar |
| GET | /api/estoque/movimentacoes | logado | Histórico, `?produto_id=`, `?pedido_id=` |
| POST | /api/estoque/movimentacoes | operador+ | Lançar entrada ou saída; `ajuste` só admin |
| GET/POST | /api/inventarios | logado / admin | Listar / abrir |
| GET | /api/inventarios/:id | logado | Detalhe com prévia de diferenças |
| PUT | /api/inventarios/:id/itens/:produto_id | operador+ | Lançar ou recontar `{ quantidade, setor }` |
| POST | /api/inventarios/:id/fechar | admin | Fechar e gerar ajustes |
| POST | /api/inventarios/:id/cancelar | admin | Cancelar sem gerar ajustes |
| POST | /api/importacoes | admin | Upload com o arquivo no corpo (`text/csv`) e `?origem=` (`contagem`, `produtos`, `clientes`) |
| GET | /api/importacoes/:id | admin | Resumo + linhas com erro |
| POST | /api/importacoes/:id/aplicar | admin | Aplicar |
| GET | /api/clientes | logado | Busca `?q=` (nome trigram, documento, telefone, e-mail), filtro `ativo` |
| GET | /api/clientes/:id | logado | Detalhe com endereços e últimos pedidos |
| POST | /api/clientes | operador+ | Criar (com endereços) |
| PATCH | /api/clientes/:id | operador+ | Editar, ativar/desativar |
| POST/PATCH/DELETE | /api/clientes/:id/enderecos[/:endereco_id] | operador+ | Gerenciar endereços |
| GET | /api/clientes/:id/exportar | admin | Exportação LGPD (JSON) |
| POST | /api/clientes/:id/anonimizar | admin | Anonimização LGPD |
| GET | /api/loja | logado | Dados da loja para a notinha |
| PATCH | /api/loja | admin | Editar dados da loja e formato padrão da notinha |
| GET | /api/formas-pagamento | logado | Listar |
| PATCH | /api/formas-pagamento/:codigo | admin | Editar taxa, ativar/desativar |
| GET | /api/pedidos | logado | Listar, filtros `status`, `cliente_id`, `usuario_id`, `de`, `ate` |
| POST | /api/pedidos | operador+ | Abrir `{ cliente_id?, observacoes? }` |
| GET | /api/pedidos/:id | logado | Detalhe com itens e pagamentos (margem só para admin) |
| PATCH | /api/pedidos/:id | operador+ | Cliente, desconto do pedido, observações (só `aberto`) |
| POST | /api/pedidos/:id/itens | operador+ | Adicionar `{ produto_id, quantidade, desconto? }` |
| PATCH/DELETE | /api/pedidos/:id/itens/:item_id | operador+ | Alterar quantidade ou desconto / remover |
| POST | /api/pedidos/:id/finalizar | operador+ | `{ pagamentos: [...], forcar?, motivo? }`; `forcar` só admin |
| POST | /api/pedidos/:id/cancelar | operador+ / admin | `{ motivo }`; pedido finalizado só admin |
| GET | /api/relatorios/margem | admin | `?de=&ate=`: pedidos do período com margem, e o total |
| GET | /api/saude | — | Health check (consulta o banco) |

## 7. Web (Vue 3)

Mobile-first, porque a contagem é feita no celular, andando pela loja.

- **Login**
- **Produtos:** busca, filtros, edição. Um selo "falta dado de envio" aparece quando falta peso ou
  medida. O campo de custo só aparece para o admin.
- **Produto:** dados, saldo, reserva e histórico de movimentações
- **Estoque:** lançar entrada ou saída
- **Contagem:** tela única para o celular. Tem um campo grande de código (EAN ou SKU) com foco
  automático, mostra o produto encontrado e um campo de quantidade. Enter confirma e volta para o
  campo de código. Mostra a lista dos últimos itens contados e o setor atual fixado no topo.
- **Inventários:** abrir, ver a prévia de diferenças e fechar (admin)
- **Importações:** upload, resumo, linhas com erro e aplicar (admin)
- **Clientes:** busca, cadastro PF/PJ com máscara de CPF/CNPJ, CEP e telefone, endereços,
  histórico de compras. Botões de exportar e anonimizar só para o admin, e anonimizar pede
  confirmação digitando o nome do cliente.
- **Venda (balcão):** pensada para o computador do caixa, mas usável no celular. Campo de código
  com foco automático, como na contagem (Enter adiciona o item), busca por nome como alternativa,
  lista de itens com quantidade e desconto editáveis, cliente opcional (busca ou cadastro rápido
  sem sair da tela), totais sempre visíveis e, ao finalizar, os pagamentos com cálculo de troco.
  Depois de finalizar, mostra o resumo e o botão de imprimir a notinha, já no formato padrão.
- **Notinha:** um componente de impressão único, com CSS `@media print` e `@page` para cada
  formato (`size: 80mm auto` e `A4`), margens zeradas na térmica e só a notinha
  visível na impressão. Rota própria (`/pedidos/:id/notinha?formato=`) para abrir e imprimir.
- **Vendas:** lista de pedidos com filtros, detalhe, reimpressão da notinha e cancelamento (admin
  para finalizados)
- **Loja** (admin): dados da loja, rodapé e formato padrão da notinha
- **Margem** (admin): relatório por período, com a margem de cada pedido e o total, e destaque para itens
  `sem_custo` e margem negativa
- **Formas de pagamento** (admin): taxas
- **Usuários** (admin)

Use um cliente `fetch` único em `web/src/api/` com `credentials: 'include'`, que trata 401
redirecionando para o login.

## 8. Infra

- `docker-compose.yml` com `postgres:16`, `api` e `web`, este como build estático servido pelo nginx.
- Os serviços expostos ficam na rede externa `proxy`, a mesma do nginx de proxy reverso da VPS.
  O Postgres fica só na rede interna.
- Volume nomeado para os dados do Postgres e `pg_dump` diário por cron no host.

## 9. Fases (um prompt por fase no Claude Code)

Cada fase termina com os testes passando, a lista de arquivos alterados e uma sugestão de commit.
**Sem commit nem push.**

1. **Base:** monorepo `api/` + `web/`, `package.json` com ESM, `src/app.js` / `server.js`,
   `db/pool.js` com helper `emTransacao(fn)`, runner de migrations (`scripts/migrate.js` com tabela
   `schema_migrations`, cada arquivo numa transação), `/api/saude`, tratador de erros padrão,
   `.env.example` e `docker-compose.yml`. Adicione a migration `001_init.sql` com o schema de
   todas as fases.
2. **Auth e usuários:** `lib/senha.js`, `lib/cookies.js`, middlewares, rotas de auth e usuários,
   `scripts/criar-admin.js` e testes de login, sessão expirada e papel.
3. **Catálogo:** categorias e produtos com todas as regras da seção 4 (incluindo `custo` oculto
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
8. **Importação:** parser CSV próprio (separador `;`/`,`, aspas, decimal com vírgula, Latin-1),
   staging, validação, aplicação para contagem, produtos e clientes, e testes com CSVs de exemplo
   em `api/test/fixtures/`.
9. **Web:** telas da seção 7, começando por Login, Contagem e Venda (com a notinha, testada numa
   térmica de 80mm de verdade e em A4).
10. **ERP antigo:** depois do relatório do `scripts/inspecionar-erp.ps1`, escrever o extrator que
    transforma os dados do ERP nos CSVs da fase 8. ERP em Delphi costuma usar Firebird/Interbase
    (`.fdb`/`.gdb`), Paradox via BDE (`.db`/`.px`), Access, SQL Server ou MySQL. Exemplos: Firebird →
    ler uma **cópia** do `.fdb` com um Firebird local (ou `isql`) e exportar as tabelas de produto,
    estoque e clientes; Paradox/DBF → ler com uma lib do formato; SQL Server/MySQL → consulta e
    exportação para CSV.

## 10. Dados do ERP antigo e privacidade

- Rode o `inspecionar-erp.ps1` só com autorização do dono da loja. O script é somente leitura.
- **Antes de mexer em qualquer coisa, faça uma cópia** dos arquivos de dados e trabalhe na cópia,
  nunca no ERP em uso. Com Firebird, copie o `.fdb` com o ERP fechado (fora do expediente) ou use
  `gbak` para gerar um backup consistente.
- Traga do ERP **produtos, preços, custos e estoque**. **Clientes** só com autorização expressa do
  dono da loja e apenas os campos do cadastro da seção 3: nada de histórico financeiro, limite de
  crédito ou débitos em aberto.
- O CSV de clientes extraído contém dados pessoais: gere-o fora do repositório, não o versione, não
  o envie para serviços externos e apague-o depois da importação aplicada.
- Os CSVs de exemplo em `api/test/fixtures/` usam só dados fictícios, com CPFs e CNPJs gerados
  válidos.
