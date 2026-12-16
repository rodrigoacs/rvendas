# Roadmap de Produto e Plano de Expansão — RVendas

- **Data:** 16/12/2026
- **Base:** [SPEC.md](./SPEC.md) + [mapeamento-oportunidades.md](./mapeamento-oportunidades.md)
- **Status:** Rascunho inicial — sujeito à validação das premissas com Rodrigo

---

## 1. Visão de Evolução

O RVendas já conta com o núcleo interno v1 (produtos, estoque transacional por movimentações, inventário físico, clientes com LGPD, vendas no balcão com múltiplas formas de pagamento e suporte a multi-loja em base única via `branches`).

O objetivo deste roadmap é **sequenciar as entregas de maior alívio operacional** para o dono e para as equipes das 3 lojas, preservando a **simplicidade e baixa burocracia** que já geraram boa aceitação no balcão.

---

## 2. Fases Propostas

### Fase 0 — Alinhamento e Validação (Atual)
**Objetivo:** Fechar premissas operacionais com Rodrigo antes de escrever novas telas ou alterar o modelo de estoque.
- Validar o [Mapeamento de Oportunidades](./mapeamento-oportunidades.md) no Miro.
- Confirmar modelo físico de estoque (**estoque único centralizado no galpão** vs. **estoque separado por loja + galpão**).
- Confirmar escopo mínimo do **fechamento de caixa** (resumo diário por meio de pagamento vs. abertura/sangria/suprimento).
- Confirmar viabilidade de **rollout faseado** das 2 lojas que hoje operam no papel.

---

### Fase 1 — Confiabilidade de Estoque + Fechamento de Caixa (Loja 1)
**Objetivo:** Resolver as 3 prioridades imediatas na loja que já opera com sistema, gerando confiança nos números antes de expandir.

| Iniciativa | Oportunidade atendida | Escopo sugerido |
|---|---|---|
| **Inventário inicial guiado** | P1 · Controle de estoque claro | Rotina operacional de contagem por setor para substituir o saldo legado furado por estoque real. |
| **Visibilidade rápida de estoque no balcão** | P1 · Eliminar ligações para o galpão | Saldo disponível visível em destaque na busca de produtos e na montagem do pedido, com atualização imediata a cada venda. |
| **Visão gerencial de estoque** | P1 · Controle de estoque claro | Filtros rápidos de estoque baixo/zerado e acesso direto ao histórico de movimentações para o dono. |
| **Fechamento de caixa por meio de pagamento** | P2 · Facilitar fechamento de caixa | Tela/relatório de fechamento diário por loja discriminando Dinheiro, Pix, Débito, Crédito, Crediário/Nota Assinada e cancelamentos, com opção de conferência e impressão. |

**Critério de saída da Fase 1:**
- Loja 1 operando no RVendas com saldo de estoque confiável e fechamento de caixa diário sem conferência manual em papel.
- Queda drástica nas ligações da Loja 1 para o galpão.

---

### Fase 2 — Expansão Multi-loja (Base Única) + Evolução Galpão
**Objetivo:** Tirar as outras 2 lojas do papel e unificar toda a operação na mesma base de dados, sem perda de simplicidade.

| Iniciativa | Oportunidade atendida | Escopo sugerido |
|---|---|---|
| **Onboarding Loja 2 (piloto de expansão)** | P2 · Integrar as 3 lojas | Cadastro da filial em `branches`, criação das operadoras, treinamento curto no balcão e acompanhamento dos primeiros fechamentos. |
| **Onboarding Loja 3** | P2 · Integrar as 3 lojas | Replicar o playbook validado na Loja 2, consolidando 100% das vendas físicas na base única. |
| **Evolução de estoque por local *(condicional)*** | P1 · Eliminar ligações para o galpão | *Somente se validado com Rodrigo:* separar saldo por local (Loja 1 / Loja 2 / Loja 3 / Galpão) com transferência simples entre locais. |
| **Visão consolidada da rede para o dono** | P1/P2 · Estoque e Caixa nas 3 lojas | Painel consolidado (rede + filtro por loja) de vendas, meios de pagamento, margem e movimentações de estoque. |

**Critério de saída da Fase 2:**
- 3 lojas operando na mesma base, zero venda em papel e visão unificada de estoque e caixa para o dono.

---

### Fase 3 — Canais Online e Próximos Passos (Pós-estabilização física)
**Objetivo:** Retomar a frente de vendas online já preparada no modelo de dados da v1 (`sell_online`, `counter_reserve`, dimensões/peso).
- Integração com marketplaces (Mercado Livre, Shopee, TikTok Shop) usando `available_online = stock − counter_reserve`.
- Evoluções financeiras conforme demanda (ex.: controle de contas a receber para `signed_note` / `store_credit`, conciliação de taxas de maquininha).

---

## 3. Princípios de Produto para Todas as Fases

1. **Simplicidade acima de completude burocrática:** as funcionárias aprovaram o RVendas por ser direto; toda nova tela deve exigir o mínimo de cliques no balcão.
2. **Base única, implantação gradual:** evitar big-bang nas 3 lojas simultaneamente; estabilizar a Loja 1 reduz risco operacional nas 2 lojas que vêm do papel.
3. **Estoque confiável antes de escala:** não vale expandir ou conectar marketplaces sem antes garantir contagem inicial confiável e baixa consistente.
