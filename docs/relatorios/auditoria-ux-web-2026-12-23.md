# Auditoria de Usabilidade e Navegação Web — RVendas (`\web`)

- **Data:** 23/12/2026
- **Skill utilizada:** `ux-usability-audit`
- **Modo de auditoria:** Análise estática de código-fonte em `web/src`

---

## Resumo Executivo
- **Score Geral:** `83 / 100` (**Boa** — base de UX muito sólida e coerente com o uso de balcão, com fricções pontuais de prevenção de erros, consistência e responsividade)
- **Escopo avaliado:** Código-fonte de `web/src` (rotas, layout, sistema visual HIG em `style.css`, fluxos críticos de venda, contagem, estoque, fechamento de caixa, produtos, clientes, usuários e configurações). *Nenhum fluxo foi executado em navegador ao vivo nesta rodada.*
- **Top 3 prioridades imediatas:**
  1. **Travar duplo envio em `Stock.vue` e `Store.vue`** para evitar movimentações de estoque duplicadas em cliques rápidos ou rede lenta.
  2. **Destacar e padronizar o acesso ao `Fechamento de caixa`** (hoje ausente do menu principal e com rótulos diferentes entre `Nova venda` e `Vendas`).
  3. **Corrigir quebra de responsividade em `Customers.vue` e `CashClosing.vue`** no mobile (especificidade CSS sobre `v-stack` e tabela de 5 colunas sem `table-scroll`).

---

## Detalhamento por Pilar

| Pilar | Nota | Principal ponto forte | Principal gap |
|---|---|---|---|
| **Navegação e Arquitetura de Informação** | `21 / 25` | Menu agrupado em 3 blocos claros (*Balcão*, *Estoque*, *Administração*), bottom tabbar HIG no mobile e modais com deep-link (`?open=`/`?edit=`). | `Fechamento de caixa` fora do menu principal com nomes divergentes e `document.title` ausente em 12+ rotas. |
| **Feedback, Status e Clareza de Fluxo** | `17 / 20` | `ConnectionStatus` (Online/Lento/Sem conexão), desfazer imediato na remoção de item (`Sale.vue`), troco em destaque (`SaleDone.vue`) e contagem cega com cálculo inline (`Count.vue`). | Falta estado de carregamento nos botões de envio de `Stock.vue` e `Store.vue`; uso de `role="status"` para mensagens de erro em `Count.vue`. |
| **Prevenção e Recuperação de Erros** | `15 / 20` | Fila sequencial sem travar digitação em `Sale.vue`, preservação de rascunho inválido (`draft`) e `LoadState` sempre com *"Tentar de novo"*. | Risco de duplo clique/envio duplicado em `Stock.vue` e `Store.vue`; `CustomerForm.vue` não rola/foca o campo inválido; diálogos de formulário sem `:locked`. |
| **Hierarquia Visual e Consistência** | `18 / 20` | Design system HIG bem documentado (`style.css`), 1 botão `.primary.finish` por fluxo, `tabular-nums` e selos só em exceções. | Campo de busca em `Customers.vue` foge do padrão (`.search-icon` + label oculto) usado em `Orders.vue` e `Products.vue`. |
| **Responsividade e Acessibilidade Básica** | `12 / 15` | Contrastes WCAG AA verificados, alvos de 44px, skip link, `:focus-visible`, `v-stack` e bottom-sheet em `AppDialog.vue`. | CSS com escopo em `Customers.vue` sobrescreve `table[data-stack] td` no mobile; tabela `.orders` em `CashClosing.vue` sem scroll/stack; `id="more-filters"` fixo em `FilterBar.vue`. |

---

## Plano de Melhorias Priorizado

| # | Severidade | Esforço | Pilar | Problema observado | Recomendação concreta | Arquivo / Seletor |
|---|---|---|---|---|---|---|
| 1 | **Alto** | `P` | Prevenção e Recuperação de Erros | `post()` não trava reenvio durante a requisição nem mostra estado de envio no botão; dois cliques rápidos ou rede lenta lançam a mesma entrada/saída duas vezes no estoque. | Envolver `post()` com `useBusy()` (já existente no projeto), desabilitar o submit enquanto `busy` e trocar o rótulo para `"Lançando..."`. | `web/src/pages/Stock.vue` (linhas 21–33, 66–68) |
| 2 | **Alto** | `P` | Prevenção e Recuperação de Erros | `save()` (dados da empresa) e `saveRow()` (formas de pagamento e condições) não travam duplo clique nem exibem estado de salvamento no botão. | Usar `useBusy()` em `save()` e um `savingRow` por chave em `saveRow()` para desabilitar o botão e exibir `"Salvando..."`. | `web/src/pages/Store.vue` (linhas 21–30, 93–105) |
| 3 | **Alto** | `P` | Navegação e Arquitetura de Informação | O **Fechamento de caixa** (uma das 3 prioridades diárias do balcão) não aparece no menu lateral/mobile e muda de nome entre telas (*"Fechamento do dia"* vs. *"Fechamento de caixa"*), sempre abrindo nova aba com `target="_blank"`. | Padronizar o rótulo para **"Fechamento de caixa"** em todas as telas e adicionar acesso direto no grupo *Balcão* em `AppLayout.vue`. | `web/src/components/AppLayout.vue` (linhas 24–28), `web/src/pages/SaleStart.vue` (linha 63), `web/src/pages/Orders.vue` (linha 56) |
| 4 | **Alto** | `P` | Prevenção e Recuperação de Erros | Diferente de `ProductForm.vue`, o `CustomerForm.vue` (formulário longo dentro de modal rolável) não chama `showFormError()` ao falhar validação, deixando o usuário sem foco no campo inválido. O cadastro rápido em `Sale.vue` também omite `novalidate` e `showFormError()`. | Adicionar `ref="formEl"` e chamar `showFormError(formEl.value)` no `catch` de `CustomerForm.vue` e no formulário `registerCustomer` (com `novalidate`) de `Sale.vue`. | `web/src/components/CustomerForm.vue` (linhas 23–36), `web/src/pages/Sale.vue` (linha 516) |
| 5 | **Médio** | `P` | Responsividade e Acessibilidade Básica | `.customers-table td` (com `height: 3rem; white-space: nowrap; overflow: hidden;`) tem maior especificidade (scoped) que `table[data-stack] td` em `style.css`, prendendo altura e cortando textos nos cartões mobile (`<=700px`). | Envolver `.customers-table`, `table-layout: fixed` e `td { height: 3rem; white-space: nowrap; }` em `@media (min-width: 701px)` para preservar o empilhamento nativo do `v-stack` no celular. | `web/src/pages/Customers.vue` (linhas 63–79), `web/src/style.css` (linhas 828–835) |
| 6 | **Médio** | `P` | Responsividade e Acessibilidade Básica | Em `CashClosing.vue`, a tabela `Vendas do dia` (`.orders`, 5 colunas) não está envolvida em `.table-scroll` nem usa `v-stack`, podendo espremer colunas ou gerar scroll horizontal em mobile (390px). | Envolver as tabelas de `CashClosing.vue` em `.table-scroll` (ou aplicar `v-stack` com `@media screen`) mantendo a impressão A4 intacta em `@media print`. | `web/src/pages/CashClosing.vue` (linhas 115–126) |
| 7 | **Médio** | `P` | Prevenção e Recuperação de Erros | Diálogos de formulário (`Users.vue`, `Store.vue`, cadastro rápido em `Sale.vue`) não passam `:locked` para `AppDialog`, permitindo que um `Esc` acidental descarte dados digitados. | Passar `:locked="dirty"` (ou confirmar descarte quando houver campos alterados) nos `AppDialog` de edição/cadastro. | `web/src/pages/Users.vue` (linha 59), `web/src/pages/Store.vue` (linha 199), `web/src/pages/Sale.vue` (linha 515) |
| 8 | **Médio** | `P` | Navegação e Arquitetura de Informação | `titles` no roteador só nomeia 7 rotas; todas as demais (`orders`, `products`, `customers`, `stock`, `inventories`, `signed-notes`, `store`, `users`, `sale-order`, etc.) exibem apenas `"RVendas"` na aba do navegador. | Completar o mapa `titles` com todas as rotas nomeadas em `router.js`. | `web/src/router.js` (linhas 62–65) |
| 9 | **Médio** | `P` | Feedback, Status e Clareza de Fluxo | Em `Count.vue`, erros de leitura/quantidade usam `role="status" aria-live="polite"` (mesmo para `message.type === 'error'`). Em `Stock.vue`, o erro `product_id` não tem `role="alert"`. | Alternar `:role="message.type === 'error' ? 'alert' : 'status'"` em `Count.vue` e adicionar `role="alert"` no erro de `product_id` em `Stock.vue`. | `web/src/pages/Count.vue` (linha 132), `web/src/pages/Stock.vue` (linha 65) |
| 10 | **Médio** | `P` | Responsividade e Acessibilidade Básica | `FilterBar.vue` usa `id="more-filters"` fixo (hardcoded), o que gera IDs duplicados caso dois filtros existam simultaneamente na página. | Trocar por `const moreId = useId()` (como já é feito em `FormField.vue` e `Autocomplete.vue`). | `web/src/components/FilterBar.vue` (linhas 30–34) |
| 11 | **Baixo** | `P` | Hierarquia Visual e Consistência | A busca em `Customers.vue` não usa `.search-icon` e mostra `<label>Buscar</label>` visível, divergindo de `Orders.vue` e `Products.vue` (que usam `.search-icon` + label `.visually-hidden`). | Aplicar `.search-icon` e `class="visually-hidden"` no label de busca em `Customers.vue`. | `web/src/pages/Customers.vue` (linhas 28–32) |
| 12 | **Baixo** | `P` | Feedback, Status e Clareza de Fluxo | Redirecionamento por falta de permissão em `router.beforeEach` envia silenciosamente para `sale` sem informar o usuário. | Passar um aviso curto informando que a conta não tem permissão para aquela área. | `web/src/router.js` (linhas 57–58) |

---

## Vitórias Rápidas (Quick Wins)

1. **Travar duplo envio em `Stock.vue`** (`useBusy` + `"Lançando..."`) — elimina risco direto de estoque duplicado.
2. **Adicionar `showFormError` em `CustomerForm.vue` e `novalidate` no modal de cliente em `Sale.vue`** — alinha a recuperação de erro com `ProductForm.vue`.
3. **Restringir o CSS de `.customers-table td` para `@media (min-width: 701px)`** — corrige imediatamente os cartões de clientes no mobile.
4. **Completar `titles` no `router.js` e padronizar o rótulo + menu de `Fechamento de caixa`** — melhora orientação em abas e acesso à rotina diária.
5. **Trocar `id="more-filters"` por `useId()` em `FilterBar.vue` e ajustar `role="alert"` em `Count.vue`/`Stock.vue`** — fecha os principais gaps de acessibilidade.
