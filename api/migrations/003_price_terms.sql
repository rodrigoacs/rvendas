-- Condições de preço. A loja cobra preços diferentes pelo mesmo produto conforme a condição:
-- à vista, débito, crediário, cartão parcelado, retirada na loja ou valor autorizado.
-- O preço à vista continua em products.price; as outras condições ficam em product_prices.
-- A condição é de cada item da venda, então uma venda pode misturar condições.

CREATE TABLE price_terms (
  code       text PRIMARY KEY,
  name       text NOT NULL,
  position   smallint NOT NULL,
  -- Preço abaixo do à vista que só o admin libera, como o desconto acima do limite do operador.
  admin_only boolean NOT NULL DEFAULT false
);
INSERT INTO price_terms (code, name, position, admin_only) VALUES
  ('cash', 'À vista', 1, false),
  ('debit', 'Débito', 2, false),
  ('store_credit', 'Crediário 30 dias', 3, false),
  ('installments_3', 'Cartão 3x', 4, false),
  ('installments_6', 'Cartão 6x', 5, false),
  ('installments_12', 'Cartão 12x', 6, false),
  ('pickup', 'Retirar na loja', 7, false),
  ('authorized', 'Valor autorizado', 8, true);

CREATE TABLE product_prices (
  product_id  bigint NOT NULL REFERENCES products (id),
  price_term  text NOT NULL REFERENCES price_terms (code),
  price       numeric(12,2) NOT NULL CHECK (price >= 0),
  -- Código do produto no ERP antigo que tinha este preço (lá, cada condição era um produto).
  legacy_code text UNIQUE,
  PRIMARY KEY (product_id, price_term),
  CHECK (price_term <> 'cash')
);

-- O mesmo produto pode entrar na venda em duas condições (parte à vista, parte parcelada).
ALTER TABLE order_items ADD COLUMN price_term text NOT NULL DEFAULT 'cash' REFERENCES price_terms (code);
ALTER TABLE order_items DROP CONSTRAINT order_items_order_id_product_id_key;
ALTER TABLE order_items ADD UNIQUE (order_id, product_id, price_term);

-- Crediário da loja (venda a prazo). Exige cliente na venda.
INSERT INTO payment_methods (code, name) VALUES ('store_credit', 'Crediário');
