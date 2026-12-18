-- Vendedor do sistema antigo que é o mesmo usuário no RVendas (ex.: "Edila" = "Edyla Oliveira"):
-- no painel, as vendas antigas dele aparecem com o nome do usuário.
CREATE TABLE legacy_seller_links (
  seller  text PRIMARY KEY,
  user_id bigint NOT NULL REFERENCES users (id)
);

CREATE OR REPLACE VIEW sales_facts AS
SELECT 'sic-' || s.id AS sale_key, s.sold_on, coalesce(u.name, s.seller) AS seller, s.customer_id,
       i.product_id, i.quantity, i.total AS revenue, extract(hour FROM s.sold_at_time)::int AS hour,
       (SELECT min(id) FROM branches) AS branch_id
  FROM legacy_sales s
  JOIN legacy_sale_items i ON i.sale_id = s.id
  LEFT JOIN legacy_seller_links l ON l.seller = s.seller
  LEFT JOIN users u ON u.id = l.user_id
UNION ALL
SELECT 'rv-' || o.id, (o.completed_at AT TIME ZONE 'America/Sao_Paulo')::date, u.name, o.customer_id,
       m.product_id, m.quantity, m.revenue, extract(hour FROM o.completed_at AT TIME ZONE 'America/Sao_Paulo')::int,
       o.branch_id
  FROM orders o
  JOIN order_item_margins m ON m.order_id = o.id
  JOIN users u ON u.id = o.user_id
 WHERE o.status = 'completed';
