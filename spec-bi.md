# Spec: painel de desempenho (BI) do RVendas

16/12/2026 · versão enxuta, em cima do que o RVendas já tem

## Objetivo

Mostrar numa tela só como a loja está vendendo, onde ganha dinheiro e o que fazer com o estoque,
para o dono decidir o que comprar, o que liquidar e onde focar. A tela é a **Desempenho**
(`/performance`, só admin), que já existia e foi ampliada; não há um segundo módulo de BI.

## O que foi cortado da proposta original, e por quê

| Corte | Motivo |
| --- | --- |
| Canais Mercado Livre e Shopee, taxas, frete e margem líquida por canal | Não há venda em marketplace no sistema. Volta quando a integração existir. |
| Materialized view com refresh de hora em hora | O volume (≈61 mil vendas antigas + dezenas por dia) responde em menos de 300 ms com consulta direta. |
| Foto diária do estoque e job das 23h55 | `stock_movements` é imutável: o estoque de qualquer dia é a soma das movimentações até ele. |
| Dinheiro em centavos inteiros | O banco inteiro usa `numeric(12,2)`; mudar não traz ganho. |
| Rota `/api/bi`, nomes em português, papel "gestor" | O projeto usa inglês no código, `snake_case` na API e os papéis `admin`/`operator`. |

## O que a tela mostra

1. **Como estamos (a placa marinho do topo):** faturamento do período com a variação sobre o
   período anterior de mesmo tamanho, e seis números: vendas, ticket médio, margem bruta, itens
   vendidos, clientes identificados e clientes novos. Variação com seta e sinal, nunca só cor.
   Gráfico de faturamento por dia (até 2 meses), semana (até 6 meses), mês ou ano.
2. **Pede atenção:** só aparece com número real: produtos no mínimo ou abaixo, produtos que acabam
   em 15 dias, dinheiro parado e perdas da última contagem. Cada item leva à lista certa.
3. **Onde ganhamos:** curva ABC (novo), produtos, marcas, em alta e em queda, vendedores, dia da
   semana e formas de pagamento. Clicar num item filtra o painel inteiro.
4. **Estoque, o que fazer (novo):** estoque a custo, giro no período, valor parado e três listas
   (abaixo do mínimo, parados há N dias, cobertura menor que 15 dias), cada uma com CSV.
5. **Última contagem (novo):** itens contados, % com diferença, falta e sobra a custo e os
   produtos de maior diferença.
6. **Clientes:** os que mais compram e os que sumiram.

## Regras de cálculo

| Indicador | Regra |
| --- | --- |
| Margem bruta | (faturamento − custo) ÷ faturamento, só das vendas do RVendas com custo gravado no item (`order_items.unit_cost`). O sistema antigo não guardou custo e fica de fora; a tela diz sobre quanto foi calculada e quantas vendas ficaram sem custo. Variação em pontos percentuais. |
| Curva ABC | Produtos por faturamento no período. A até 80% do acumulado (quem cruza os 80% fica em A), B até 95%, C o resto. Desempate pelo id. |
| Abaixo do mínimo | `products.min_stock` preenchido e estoque ≤ mínimo. Produto sem mínimo fica fora. |
| Parados | Estoque > 0 e nenhuma venda há N dias (padrão 90; 30, 60, 90, 180 ou 365). Valor a custo atual. |
| Cobertura | Estoque ÷ média diária vendida nos últimos 30 dias; lista quem dura menos de 15 dias. |
| Giro | Custo do que foi vendido no período ÷ estoque médio a custo, contando só a partir da primeira movimentação de estoque. Custo atual do produto nos dois lados. Sem estoque no período, a tela diz "Sem base". |
| Divergência | Último inventário fechado: cada movimentação de inventário é contado − sistema. Falta e sobra somadas a custo. |

Estoque e contagem são os de hoje: marca e produto filtram; período, vendedor e cliente não (o
período só muda o giro). Divisor zero mostra uma palavra ("Sem custo", "Sem base"), nunca 0.

## API (admin)

| Endpoint | Devolve |
| --- | --- |
| `GET /api/analytics` | Painel (já existia), agora com `margin` no período e no anterior |
| `GET /api/analytics/abc?class=&page=` | Curva ABC paginada e o resumo de cada classe |
| `GET /api/analytics/abc.csv` | A curva inteira em CSV |
| `GET /api/analytics/stock?idle_days=` | Estoque a custo, giro e as três listas (20 linhas cada) |
| `GET /api/analytics/stock.csv?list=below_min\|idle\|coverage` | Uma lista inteira em CSV |
| `GET /api/analytics/count` | Divergência do último inventário fechado (ou `null`) |

Todos aceitam os filtros do painel (`from`, `to`, `seller`, `brand`, `product_id`,
`customer_id`). CSV com `;`, vírgula decimal e BOM, para abrir direto no Excel.

## Dados novos

- Migration `007_min_stock.sql`: `products.min_stock` (opcional). Editável no cadastro do produto.

## Fica para depois

- Integração com Mercado Livre e Shopee (e a margem por canal que depende dela).
- Metas, previsão de demanda e sugestão automática de compra.
- Alertas por WhatsApp ou e-mail.
- Custo histórico do sistema antigo, se o ERP antigo tiver esse dado para importar.
