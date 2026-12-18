-- Painel de vendas: loja em cada venda (o sistema antigo não tinha loja: fica nula), metas por
-- vendedor e por mês e o plano de ação de cada mês.
CREATE OR REPLACE VIEW sales_facts AS
SELECT 'sic-' || s.id AS sale_key, s.sold_on, s.seller, s.customer_id,
       i.product_id, i.quantity, i.total AS revenue, extract(hour FROM s.sold_at_time)::int AS hour,
       NULL::bigint AS branch_id
  FROM legacy_sales s
  JOIN legacy_sale_items i ON i.sale_id = s.id
UNION ALL
SELECT 'rv-' || o.id, (o.completed_at AT TIME ZONE 'America/Sao_Paulo')::date, u.name, o.customer_id,
       m.product_id, m.quantity, m.revenue, extract(hour FROM o.completed_at AT TIME ZONE 'America/Sao_Paulo')::int,
       o.branch_id
  FROM orders o
  JOIN order_item_margins m ON m.order_id = o.id
  JOIN users u ON u.id = o.user_id
 WHERE o.status = 'completed';

-- O vendedor é o nome que aparece nas vendas (o do sistema antigo não é um usuário do RVendas).
CREATE TABLE seller_goals (
  seller     text NOT NULL,
  month      date NOT NULL CHECK (month = date_trunc('month', month)),
  amount     numeric(12,2) NOT NULL CHECK (amount >= 0),
  updated_by bigint NOT NULL REFERENCES users (id),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (seller, month)
);

CREATE TABLE action_plans (
  month      date PRIMARY KEY CHECK (month = date_trunc('month', month)),
  body       text NOT NULL,
  updated_by bigint NOT NULL REFERENCES users (id),
  updated_at timestamptz NOT NULL DEFAULT now()
);
