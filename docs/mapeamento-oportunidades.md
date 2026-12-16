# Mapeamento de Oportunidades — RVendas

- **Data:** 16/12/2026
- **Fonte:** Entrevista / conversa de alinhamento com Rodrigo (16/12/2026) + contexto atual em [SPEC.md](./SPEC.md)
- **Status:** Rascunho inicial — pronto para validação com Rodrigo
- **Objetivo do documento:** Estruturar o espaço de oportunidades do produto (no formato *Opportunity Solution Tree*) antes de priorizar soluções e refletir no board do Miro.

---

## 1. Contexto e Cenário Atual

A partir da conversa com Rodrigo, o cenário operacional e de adoção hoje é:

- **Operação atual das 3 lojas:**
  - Apenas **1 loja** roda sistema hoje.
  - As **outras 2 lojas não possuem sistema** — operam **100% no papel**.
  - A arquitetura desejada é de **base única** (não haverá extração/migração de 3 bases legadas diferentes; a expansão será levar as 2 lojas do papel para a mesma base).
- **Percepção das usuárias (balcão):**
  - As funcionárias já tiveram uma recepção positiva do RVendas por ser **mais simples, direto e menos burocrático**.
  - **Restrição crítica de produto:** qualquer evolução (estoque, galpão, fechamento de caixa, multi-loja) precisa preservar essa simplicidade no atendimento.
- **Expectativa do dono:**
  - Ter **controle de estoque claro e confiável**.
  - **Integrar as 3 lojas** em uma visão unificada.
- **Top 3 prioridades de produto no momento (segundo Rodrigo):**
  1. Controle de estoque claro.
  2. Eliminar o gargalo de precisar ligar para o galpão para confirmar se há produto.
  3. Facilitar o fechamento de caixa, discernindo as vendas entre os meios de pagamento.

---

## 2. Resultado Desejado (Desired Outcome)

> **Dar ao dono e às equipes das 3 lojas visibilidade confiável do estoque e do fechamento de caixa em tempo real, eliminando gargalos manuais (ligações para o galpão e operação no papel) sem perder a simplicidade no balcão.**

### Sinais de sucesso (a calibrar na validação)
- Redução a quase zero das ligações do balcão para o galpão para confirmar disponibilidade de produto.
- Fechamento de caixa diário concluído em poucos minutos, com totais separados por meio de pagamento e sem conferência manual em papel.
- As 3 lojas operando na mesma base com estoque confiável (baixa divergência entre físico e sistema).
- Manutenção da alta aceitação das operadoras (fluxo de venda rápido e sem burocracia extra).

---

## 3. Árvore de Oportunidades (Opportunity Solution Tree)

```mermaid
flowchart TD
    OUT["Resultado Desejado:<br/>Estoque confiável, zero gargalo com galpão,<br/>fechamento de caixa claro e 3 lojas integradas<br/>mantendo simplicidade no balcão"]

    OP1["P1 · Controle de estoque claro<br/>e confiável"]
    OP2["P1 · Eliminar o gargalo de ligar<br/>para o galpão para confirmar produto"]
    OP3["P2 · Facilitar fechamento de caixa<br/>por meio de pagamento"]
    OP4["P2 · Integrar as 3 lojas<br/>em uma base única"]

    OUT --> OP1
    OUT --> OP2
    OUT --> OP3
    OUT --> OP4

    OP1 --> OP1A["Dono não confia no saldo atual<br/>para tomar decisão de compra/venda"]
    OP1 --> OP1B["Entradas, saídas e ajustes precisam<br/>ser simples para não gerar furos"]
    OP1 --> OP1C["Transição de estoque inicial confiável<br/>(sem herdar saldo furado do legado)"]

    OP2 --> OP2A["Atendente perde tempo e trava o cliente<br/>ligando para o galpão"]
    OP2 --> OP2B["Falta visibilidade imediata da<br/>disponibilidade real no momento da venda"]
    OP2 --> OP2C["Risco de prometer ou vender item<br/>que já saiu em outra frente"]

    OP3 --> OP3A["Conferência manual demorada no fim do dia<br/>para separar meios de pagamento"]
    OP3 --> OP3B["Dificuldade para distinguir quanto entrou em<br/>dinheiro, Pix, débito, crédito e a prazo"]
    OP3 --> OP3C["Visibilidade consolidada por loja e<br/>geral para o dono"]

    OP4 --> OP4A["Duas lojas ainda operam no papel,<br/>fora da visão de estoque e vendas"]
    OP4 --> OP4B["Expansão precisa ocorrer sem travar<br/>a rotina ou burocratizar o balcão"]
    OP4 --> OP4C["Definir se o rollout será faseado<br/>loja a loja"]
```

---

## 4. Detalhamento das Oportunidades e Soluções Candidatas

> **Nota:** As soluções abaixo são **hipóteses candidatas** para discussão após validar as oportunidades com Rodrigo.

### Oportunidade 1 (Prioridade 1): Controle de estoque claro e confiável
- **Dor / Necessidade:** O dono tem forte expectativa de enxergar o estoque com clareza. Hoje o sistema legado tem saldo não confiável e 2 lojas nem registram vendas no sistema.
- **Sub-oportunidades:**
  1. Garantir um ponto de partida confiável de estoque (contagem física) em vez de depender de dados legados furados.
  2. Tornar o registro de entradas, saídas e ajustes rápido o suficiente para ser usado no dia a dia sem burocracia.
  3. Dar visão clara do saldo atual e do histórico de movimentações para o dono auditar divergências.
- **Soluções candidatas:**
  - Processo guiado de inventário inicial por setor (já há base no módulo de inventário da v1).
  - Tela resumida de posição de estoque com alertas de saldo baixo / zerado e acesso rápido ao extrato de movimentações.
  - Fluxo enxuto de entrada de mercadoria (reposição) e saída manual com motivo.

### Oportunidade 2 (Prioridade 1): Eliminar o gargalo de ligar para o galpão para confirmar produto
- **Dor / Necessidade:** Hoje o balcão precisa ligar para o galpão para confirmar se o produto existe em estoque, gerando espera para o cliente, interrupção no galpão e perda de produtividade.
- **Sub-oportunidades:**
  1. Consultar disponibilidade de produto em segundos diretamente na tela de venda/busca.
  2. Ter confiança de que o saldo exibido reflete baixas recentes (inclusive de outras lojas / vendas simultâneas).
  3. Entender rapidamente *onde* está o produto (se existe distinção prática entre estoque na loja vs. galpão).
- **Soluções candidatas:**
  - Exibir saldo disponível em destaque na busca de produtos e durante a montagem do pedido no balcão.
  - Baixa automática e imediata no estoque ao finalizar a venda (já previsto no núcleo transacional da v1).
  - *(A validar com Rodrigo)* Se loja e galpão tiverem estoques físicos separados que precisem ser distinguidos, evoluir de saldo único para saldo por local (Loja 1 / Loja 2 / Loja 3 / Galpão) com transferência simples.

### Oportunidade 3 (Prioridade 2): Facilitar o fechamento de caixa discriminando meios de pagamento
- **Dor / Necessidade:** No fim do expediente, fechar o caixa e separar quanto vendeu em cada forma de pagamento (dinheiro, Pix, débito, crédito, crediário/nota assinada) é trabalhoso e sujeito a erro.
- **Sub-oportunidades:**
  1. Resumo automático do dia por meio de pagamento (valor total, quantidade de vendas e troco/dinheiro esperado em gaveta).
  2. Separação clara por loja (e, se necessário, por operador/turno) para conferência rápida.
  3. Registro simples do fechamento para o dono acompanhar e evitar retrabalho em planilhas/papel.
- **Soluções candidatas:**
  - Relatório/tela de **Fechamento de Caixa do Dia** por loja, agrupando `order_payments` por `payment_method` (Dinheiro, Pix, Débito, Crédito, Nota Assinada/Crediário) + vendas canceladas do período.
  - Conferência rápida de caixa (valor esperado vs. valor conferido em dinheiro + observação de diferença) e impressão/exportação do resumo de fechamento.

### Oportunidade 4 (Prioridade 2 / Expansão): Integrar as 3 lojas em uma base única
- **Dor / Necessidade:** O dono espera integrar as 3 lojas, mas hoje 2 delas operam totalmente no papel, impedindo que o estoque e o faturamento sejam realmente confiáveis.
- **Sub-oportunidades:**
  1. Tirar as 2 lojas do papel sem gerar resistência das equipes (aproveitando a simplicidade elogiada do RVendas).
  2. Evitar big-bang arriscado: estruturar uma entrada gradual (faseada) das lojas.
  3. Garantir que o dono veja o consolidado da rede e também consiga filtrar por loja.
- **Soluções candidatas:**
  - Aproveitar o modelo multi-loja (`branches`) já existente no banco de dados com base única.
  - Plano de implantação faseada: estabilizar Loja 1 (estoque + fechamento de caixa) -> onboarding rápido Loja 2 -> onboarding rápido Loja 3.
  - Filtros consistentes por loja nas telas de vendas, fechamento de caixa e visão gerencial.

---

## 5. Cruzamento com o Estado Atual do RVendas (`SPEC.md`)

| Oportunidade | O que o RVendas já tem na v1 | Principal lacuna identificada |
|---|---|---|
| **Controle de estoque claro** | `stock_movements` (imutável), `stock_levels`, inventário por contagem, baixa na venda | Garantir rotina operacional de inventário inicial + visão gerencial clara de estoque/divergências |
| **Zero ligação para o galpão** | Saldo atualizado em transação na venda; estoque único compartilhado | Validar se estoque único basta ou se precisa separar saldo por local (lojas vs. galpão); visibilidade instantânea na venda |
| **Fechamento de caixa por meio de pagamento** | `order_payments` e `payment_methods` já gravam forma, valor, taxa e troco | **Não existe fluxo/tela de fechamento de caixa** (estava fora da v1 no `SPEC.md`) |
| **Integração das 3 lojas** | Tabela `branches`, `users.branch_id`, `orders.branch_id` e filtro por loja para admin | Rollout operacional nas 2 lojas que estão no papel + confirmação do modelo de estoque entre lojas/galpão |

---

## 6. Pontos para Validar com o Rodrigo

Antes de fechar prioridades de solução e levar a versão final para o Miro, vale confirmar com o Rodrigo:

1. **Modelo físico do estoque (Galpão x Lojas):**
   - Todo o estoque fica concentrado no galpão e as 3 lojas puxam dele, ou cada loja tem seu próprio estoque de balcão além do galpão?
   - Quando alguém liga para o galpão hoje, a dúvida é só *"tem ou não tem?"* ou também *"está no galpão ou na loja X?"*?
2. **Fechamento de caixa:**
   - Para o fechamento de caixa inicial, basta o **resumo automático das vendas do dia por meio de pagamento** (por loja), ou eles também precisam registrar **abertura de caixa (troco inicial), sangria e suprimento**?
   - Quem fecha o caixa: cada operadora no seu turno ou 1 fechamento por loja no fim do dia?
3. **Expansão para as 3 lojas:**
   - Faz sentido implantar em fases (1º validar estoque + fechamento na Loja 1 -> depois ativar Loja 2 -> depois Loja 3)?
   - As outras 2 lojas vendem exatamente o mesmo catálogo de produtos da Loja 1?
   - Existe infraestrutura mínima nas outras 2 lojas (computador/tablet, internet e impressora térmica/A4)?
4. **Prioridade de curto prazo:**
   - Se pudéssemos entregar uma primeira vitória rápida ainda nesta fase, qual gera mais alívio imediato no dia a dia: **fechamento de caixa por meio de pagamento** ou **confiabilidade do estoque / fim das ligações para o galpão**?
