-- Histórico de vendas do ERP antigo (SIC), só para análise: não mexe no estoque nem vira pedido.
-- Os ids são o "Controle" do SIC, para a importação poder rodar de novo sem duplicar.
-- O dono autorizou trazer o histórico com o cliente de cada venda (SPEC, seção 10).
CREATE TABLE legacy_sales (
  id          bigint PRIMARY KEY,
  sold_on     date NOT NULL,
  seller      text,
  customer_id bigint REFERENCES customers (id)
);
CREATE INDEX ON legacy_sales (sold_on);
CREATE INDEX ON legacy_sales (customer_id);

CREATE TABLE legacy_sale_items (
  id         bigint PRIMARY KEY,
  sale_id    bigint NOT NULL REFERENCES legacy_sales (id) ON DELETE CASCADE,
  product_id bigint NOT NULL REFERENCES products (id),
  quantity   numeric(14,3) NOT NULL,
  total      numeric(14,2) NOT NULL CHECK (total >= 0)
);
CREATE INDEX ON legacy_sale_items (sale_id);
CREATE INDEX ON legacy_sale_items (product_id);

-- Uma linha por item vendido, do SIC e do RVendas, na mesma forma, para o painel de desempenho.
-- revenue já desconta a parte do desconto do pedido que cabe ao item.
CREATE VIEW sales_facts AS
SELECT 'sic-' || s.id AS sale_key, s.sold_on, s.seller, s.customer_id,
       i.product_id, i.quantity, i.total AS revenue
  FROM legacy_sales s
  JOIN legacy_sale_items i ON i.sale_id = s.id
UNION ALL
SELECT 'rv-' || o.id, (o.completed_at AT TIME ZONE 'America/Sao_Paulo')::date, u.name, o.customer_id,
       m.product_id, m.quantity, m.revenue
  FROM orders o
  JOIN order_item_margins m ON m.order_id = o.id
  JOIN users u ON u.id = o.user_id
 WHERE o.status = 'completed';

ALTER TABLE imports DROP CONSTRAINT imports_source_check;
ALTER TABLE imports ADD CONSTRAINT imports_source_check CHECK (source IN ('count', 'products', 'customers', 'sales'));
