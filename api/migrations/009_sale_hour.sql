-- Hora das vendas do SIC, para o painel mostrar as vendas por hora do dia.
ALTER TABLE legacy_sales ADD COLUMN sold_at_time time;

-- sales_facts ganha a hora (0 a 23) no fim: CREATE OR REPLACE só aceita coluna nova no fim.
CREATE OR REPLACE VIEW sales_facts AS
SELECT 'sic-' || s.id AS sale_key, s.sold_on, s.seller, s.customer_id,
       i.product_id, i.quantity, i.total AS revenue, extract(hour FROM s.sold_at_time)::int AS hour
  FROM legacy_sales s
  JOIN legacy_sale_items i ON i.sale_id = s.id
UNION ALL
SELECT 'rv-' || o.id, (o.completed_at AT TIME ZONE 'America/Sao_Paulo')::date, u.name, o.customer_id,
       m.product_id, m.quantity, m.revenue, extract(hour FROM o.completed_at AT TIME ZONE 'America/Sao_Paulo')::int
  FROM orders o
  JOIN order_item_margins m ON m.order_id = o.id
  JOIN users u ON u.id = o.user_id
 WHERE o.status = 'completed';
