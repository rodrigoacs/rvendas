# Roadmap de Produto e Plano de Expansão — RVendas

- **Data:** 16/12/2026 (atualizado em 17/12/2026 após validação do Rodrigo no Miro)
- **Base:** [SPEC.md](./SPEC.md) + [mapeamento-oportunidades.md](./mapeamento-oportunidades.md) + [matriz-csd.md](./matriz-csd.md)
- **Status:** Direcionamento validado com Rodrigo (restam validações pontuais com Jean e vendedores)

---

## 1. Visão de Evolução

O RVendas já conta com o núcleo interno v1 (produtos, estoque transacional em base única, inventário físico, clientes com LGPD, vendas no balcão e estrutura multi-loja via `branches`).

Com a validação do Rodrigo, o caminho ficou bem mais enxuto e objetivo:
- **Fechamento de caixa** (alívio imediato para os **funcionários**): basta o **somatório diário por meio de pagamento, por loja** — sem abertura/sangria/suprimento nesta etapa.
- **Estoque confiável** (alívio imediato para a **gestão**): **estoque único** na base, permitindo **venda com estoque negativo** para nunca travar o balcão, acelerando a contagem inicial com **leitor de código de barras pela câmera do celular** e evoluindo para **permissões mais granulares**.
- **Expansão das 3 lojas**: catálogo e base únicos, com rollout faseado acompanhando a disponibilidade de equipamentos (**L1** pronta; **L2** tem PC e aguarda impressora; **L3** aguarda PC + impressora).

---

## 2. Fases Atualizadas

### Fase 0 — Alinhamentos Pontuais (Em andamento)
**Objetivo:** Fechar os últimos detalhes de uso antes de finalizar escopo técnico da Fase 1.
- Validar com **Jean** os filtros e indicadores desejados na visão gerencial de estoque.
- Testar com os **vendedores** o fluxo de entrada/reposição (já validado pelo Rodrigo em 15s).
- Definir a lista inicial de **permissões granulares** (ex.: ajustar estoque, cancelar venda, desconto acima do limite, ver custo/margem, gerenciar usuários).
- Confirmar regra de **venda com estoque negativo** (alerta visual livre vs. permissão granular).

---

### Fase 1 — Alívio Duplo na Loja 1 (Caixa para Equipe + Estoque para Gestão)
**Objetivo:** Entregar ganho imediato tanto para as funcionárias quanto para a gestão na Loja 1 (única com PC + impressora hoje), consolidando a confiança no estoque único.

| Iniciativa | Para quem gera alívio | Escopo validado |
|---|---|---|
| **Fechamento de caixa diário por loja** *(Quick Win)* | Funcionários + Gestão | Tela/relatório com o **somatório do dia por meio de pagamento** (Dinheiro, Pix, Débito, Crédito, Nota Assinada/Crediário) filtrado por loja + cancelamentos do dia. Sem abertura/troco/sangria nesta fase. |
| **Leitor de código de barras no celular (Inventário)** | Gestão + Operação | Leitura pela câmera do celular (EAN/SKU) integrada ao módulo de inventário físico por setor para acelerar a contagem inicial. |
| **Venda com estoque negativo + saldo em destaque** | Funcionários (Balcão) | Exibir saldo disponível em destaque na busca/venda (reduzindo ligações ao galpão) e permitir finalizar venda mesmo com saldo negativo (com aviso visual não bloqueante), ajustando a regra atual de `409`. |
| **Permissões pulverizadas (granulares)** | Gestão | Substituir ou estender os 2 papéis fixos (`admin`/`operator`) por permissões específicas por ação/módulo. |
| **Visão gerencial de estoque (filtros do Jean)** | Gestão (Jean) | Filtros de saldo negativo/zerado/baixo e acesso rápido ao extrato de movimentações conforme validação com Jean. |

**Critério de saída da Fase 1:**
- Loja 1 fechando o caixa diariamente pelo RVendas sem conferência manual em papel.
- Inventário inicial dos itens críticos/galpão concluído com leitor no celular e queda clara nas ligações ao galpão.

---

### Fase 2 — Expansão Multi-loja (Lojas 2 e 3 na Base e Catálogo Únicos)
**Objetivo:** Tirar as Lojas 2 e 3 do papel mantendo a simplicidade já aprovada pelas funcionárias.

| Iniciativa | Pré-requisito externo | Escopo |
|---|---|---|
| **Ativação da Loja 2** | Compra/instalação da **impressora** (L2 já tem PC) | Cadastro da filial em `branches`, usuários com permissões granulares, treinamento rápido no balcão e acompanhamento dos primeiros fechamentos por loja. |
| **Ativação da Loja 3** | Compra/instalação de **PC + impressora** (L3 hoje não tem equipamento) | Replicar o playbook da Loja 2 no mesmo catálogo e estoque único. |
| **Visão consolidada da rede** | L2/L3 ativas | Filtro por loja e consolidado geral (vendas, meios de pagamento, margem e movimentações) para a gestão. |

**Critério de saída da Fase 2:**
- 3 lojas operando na base única, zero venda em papel, fechamento diário por loja e estoque único alimentado por 100% das vendas.

---

### Fase 3 — Canais Online e Evoluções Financeiras
**Objetivo:** Escalar vendas online sobre o estoque confiável das 3 lojas.
- Integração com marketplaces (Mercado Livre, Shopee, TikTok Shop) usando `sell_online` e `counter_reserve`.
- Evoluções financeiras sob demanda (contas a receber para nota assinada/crediário, conciliação de taxas de maquininha, eventual abertura/sangria de caixa se passar a ser necessário).

---

## 3. Princípios de Produto

1. **Simplicidade acima de burocracia:** manter o fluxo rápido e direto (ex.: reposição em ~15s, venda sem trava de estoque negativo, fechamento sem etapas desnecessárias).
2. **Base única, expansão no ritmo da infraestrutura:** não travar a Loja 1 esperando hardware das Lojas 2 e 3.
3. **Alívio equilibrado:** entregar vitórias rápidas tanto para quem opera no balcão (fechamento) quanto para quem gere (estoque confiável).
