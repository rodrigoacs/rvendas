# Mapeamento de Oportunidades — RVendas

- **Data:** 16/12/2026 (atualizado em 17/12/2026 com validação do Rodrigo no Miro)
- **Fonte:** Conversa de alinhamento com Rodrigo (16/12/2026) + 15 comentários de validação no board do Miro (16–17/12/2026) + [SPEC.md](./SPEC.md)
- **Status:** Validado com Rodrigo (pendências pontuais marcadas para validação com Jean e vendedores)
- **Objetivo do documento:** Consolidar o espaço de oportunidades do produto (*Opportunity Solution Tree*) já refletindo as decisões validadas.

---

## 1. Contexto e Cenário Atual (Validado)

- **Operação atual das 3 lojas:**
  - Apenas **Loja 1** roda sistema hoje (**PC + Impressora**).
  - **Loja 2** opera no papel (possui **PC**, falta **impressora**).
  - **Loja 3** opera no papel (**ainda sem PC nem impressora**).
  - **Base e catálogo únicos** para as 3 lojas (não haverá migração de 3 bases legadas).
- **Percepção das usuárias (balcão):**
  - Recepção positiva ao RVendas por ser **mais simples, direto e menos burocrático**.
  - **Restrição crítica:** preservar a simplicidade no atendimento; inclusive **é permitido vender com estoque negativo** para não travar a venda no balcão.
- **Expectativa de impacto (alívio imediato):**
  - **Estoque confiável** = alívio imediato para a **gestão** (dono / Jean).
  - **Fechamento de caixa por meio de pagamento** = alívio imediato para os **funcionários**.
- **Top 3 prioridades de produto:**
  1. Controle de estoque claro e confiável (com inventário ágil por celular + leitor de código de barras).
  2. Eliminar o gargalo de ligar para o galpão para confirmar disponibilidade de materiais que ficam no galpão.
  3. Facilitar o fechamento de caixa diário **por loja**, exibindo o **somatório do dia por meio de pagamento**.

---

## 2. Resultado Desejado (Desired Outcome)

> **Dar à gestão (Jean) e às equipes das 3 lojas visibilidade confiável do estoque único e do fechamento de caixa diário por loja, eliminando ligações ao galpão e a operação no papel sem perder a simplicidade no balcão.**

### Sinais de sucesso
- Queda drástica nas ligações do balcão para o galpão para confirmar itens guardados no galpão.
- Fechamento de caixa diário por loja (somatório do dia por meio de pagamento) concluído sem conferência manual em papel.
- Reposição/entrada de estoque feita em segundos também pelos vendedores (Rodrigo já executou em **15 segundos**; falta testar com vendedores).
- As 3 lojas operando na mesma base e catálogo único conforme a infraestrutura (PC/impressora) ficar pronta em L2 e L3.

---

## 3. Árvore de Oportunidades (Opportunity Solution Tree)

```mermaid
flowchart TD
    OUT["Resultado Desejado:<br/>Estoque único confiável, zero ligação ao galpão,<br/>fechamento diário por loja e 3 lojas na base única"]

    OP1["P1 · Controle de estoque claro<br/>(Alívio para gestão)"]
    OP2["P1 · Eliminar ligações ao galpão<br/>(Itens específicos do galpão)"]
    OP3["P2 · Fechamento de caixa por loja<br/>(Alívio para funcionários)"]
    OP4["P2 · Expansão das 3 lojas<br/>(Base e catálogo únicos)"]

    OUT --> OP1
    OUT --> OP2
    OUT --> OP3
    OUT --> OP4

    OP1 --> OP1A["Inventário inicial por setor<br/>+ leitor de código de barras no celular"]
    OP1 --> OP1B["Entradas/ajustes rápidos (15s)<br/>+ permissões mais granulares"]
    OP1 --> OP1C["Visão gerencial de saldo e histórico<br/>(validar filtros com Jean)"]

    OP2 --> OP2A["Estoque único na base<br/>(já sincronizado entre frentes)"]
    OP2 --> OP2B["Consultar disponibilidade real<br/>de itens do galpão no balcão"]
    OP2 --> OP2C["Permitir venda com estoque negativo<br/>para nunca travar o balcão"]

    OP3 --> OP3A["Somatório diário por loja<br/>(sem sangria/troco inicial agora)"]
    OP3 --> OP3B["Discriminar Dinheiro, Pix,<br/>Débito, Crédito e A Prazo"]

    OP4 --> OP4A["Tirar L2 e L3 do papel<br/>no mesmo catálogo e base única"]
    OP4 --> OP4B["Rollout faseado condicionado<br/>à infra (L2 impressora, L3 PC+imp.)"]
```

---

## 4. Decisões Validadas pelo Rodrigo (16–17/12/2026)

| Tema | Decisão / Resposta do Rodrigo | Impacto no produto |
|---|---|---|
| **Inventário no celular** | *"adicionar sistema de leitura de código de barras direto do celular"* | Trazer leitor de código de barras via câmera do celular para a Fase 1 (estava fora da v1 no `SPEC.md`). |
| **Velocidade de reposição** | *"feito por mim em 15 segundos, testar fluxo com vendedores"* | Fluxo atual já é rápido; validar usabilidade na prática com os vendedores. |
| **Permissões** | *"pulverizar mais o sistema de permissões"* | Evoluir de apenas 2 papéis fixos (`admin`/`operator`) para permissões granulares (ex.: quem pode ajustar estoque, cancelar venda, dar desconto, ver margem). |
| **Filtros gerenciais** | *"validar com Jean"* | Agendar validação rápida com Jean sobre os filtros e visões de estoque que ele precisa no dia a dia. |
| **Sincronização entre frentes** | *"resolvido, é uma fonte de dados única"* | Requisito já atendido pela arquitetura de base única. |
| **Modelo de estoque (Galpão x Lojas)** | *"estoque unico"* + *"as lojas e o galpão tem estoque. A ligação é pra saber de materiais que ficam especificamente no galpão"* | Manter **estoque único** no sistema nesta fase (sem complexidade de transferências multi-depósito); focar em acurácia do saldo e consulta rápida no balcão. |
| **Venda com estoque negativo** | *"é possivel vender com estoque negativo"* | Revisar trava de `409` para operador no `SPEC.md` (ou controlar via permissão granular + alerta visual não bloqueante). |
| **Escopo do fechamento de caixa** | *"só total vendido"* · *"fechamento por loja"* · *"basta o somatório do dia"* | Escopo enxuto de alto valor: somatório diário por meio de pagamento agrupado por loja (sem abertura/sangria/suprimento nesta etapa). |
| **Catálogo e infra L1/L2/L3** | *"catálogo único"* · *"L1 PC e Impressora / L2 PC / L3 Nada"* | Expansão faseada natural: L1 pronta → L2 (aguarda impressora) → L3 (aguarda PC + impressora). |
| **Prioridade de impacto** | *"estoque = alivio para gestão / fechamento = alivio para os funcionários"* | Entregar o fechamento de caixa enxuto (quick win para equipe) em paralelo à estabilização do estoque/inventário (alívio para gestão). |

---

## 5. Cruzamento Atualizado com o RVendas (`SPEC.md`)

| Oportunidade / Requisito | O que o RVendas já tem na v1 | O que precisa ser construído / ajustado |
|---|---|---|
| **Fechamento de caixa diário por loja** | `order_payments` e `payment_methods` já gravam forma, valor, taxa e troco | Criar tela/endpoint de **Fechamento do Dia por Loja** (somatório por meio de pagamento + cancelamentos). |
| **Inventário com leitor no celular** | Módulo de inventário físico por contagem já existe | Adicionar **leitura de código de barras pela câmera do celular** (EAN/SKU) na tela de contagem. |
| **Permissões pulverizadas** | Apenas 2 papéis (`admin` e `operator`) | Evoluir para permissões granulares por ação/módulo. |
| **Venda com estoque negativo** | Hoje recusa com `409` (só admin com `force: true`) | Permitir venda com saldo negativo (com alerta visual discreto ou permissão configurável) para não travar o balcão. |
| **Visão gerencial de estoque** | `stock_movements` e `stock_levels` prontos | Validar filtros com **Jean** e entregar visão clara de saldo baixo/negativo e extrato. |
| **Expansão 3 lojas** | `branches`, `users.branch_id`, `orders.branch_id` e catálogo único prontos | Dependência externa de hardware: impressora na L2; PC + impressora na L3. |

---

## 6. Próximas Validações em Aberto

1. **Com o Jean (gestão):** quais filtros e alertas ele precisa no painel de estoque do dia a dia (ex.: saldo negativo, saldo zerado, abaixo de X, por categoria/marca)?
2. **Com os vendedores:** testar o fluxo de entrada/reposição de estoque (validado em 15s pelo Rodrigo) e o leitor de código de barras no celular em ambiente real de loja/galpão.
3. **Regra de estoque negativo:** confirmar se todo vendedor pode vender negativo com aviso visual ou se fica amarrado à nova permissão granular.
4. **Ordem dos setores para inventário inicial** + previsão de chegada dos equipamentos da Loja 2 (impressora) e Loja 3 (PC + impressora).
