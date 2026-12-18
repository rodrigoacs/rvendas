-- Configurações por loja. Formas de pagamento e condições de preço têm o cadastro na empresa
-- (nome e regras); cada loja liga ou desliga cada uma, e a forma de pagamento tem a taxa da
-- maquininha daquela loja. O que era da empresa vira o valor inicial de todas as lojas.
ALTER TABLE payment_methods ADD COLUMN requires_customer boolean NOT NULL DEFAULT false;
UPDATE payment_methods SET requires_customer = true WHERE code IN ('store_credit', 'signed_note');

CREATE TABLE branch_payment_methods (
  branch_id   bigint NOT NULL REFERENCES branches (id),
  method      text NOT NULL REFERENCES payment_methods (code),
  active      boolean NOT NULL DEFAULT true,
  fee_percent numeric(5,2) NOT NULL DEFAULT 0 CHECK (fee_percent BETWEEN 0 AND 100),
  PRIMARY KEY (branch_id, method)
);
INSERT INTO branch_payment_methods (branch_id, method, active, fee_percent)
SELECT b.id, m.code, m.active, m.fee_percent FROM branches b CROSS JOIN payment_methods m;
ALTER TABLE payment_methods DROP COLUMN active, DROP COLUMN fee_percent;

CREATE TABLE branch_price_terms (
  branch_id bigint NOT NULL REFERENCES branches (id),
  term      text NOT NULL REFERENCES price_terms (code),
  active    boolean NOT NULL DEFAULT true,
  PRIMARY KEY (branch_id, term),
  -- À vista é a condição padrão da venda: nunca sai de uma loja.
  CHECK (active OR term <> 'cash')
);
INSERT INTO branch_price_terms (branch_id, term) SELECT b.id, t.code FROM branches b CROSS JOIN price_terms t;

-- Notinha por loja: em branco, vale o que está na empresa.
ALTER TABLE branches
  ADD COLUMN legal_name     text,
  ADD COLUMN cnpj           text,
  ADD COLUMN receipt_footer text,
  ADD COLUMN receipt_format text CHECK (receipt_format IN ('80mm', 'a4'));
