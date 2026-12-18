-- Preço por volume: no SIC, "AC50" e "AC100" no nome eram o preço para quem leva acima de 50 ou
-- de 100 unidades (ou metros). Viram condições, como as de pagamento.
UPDATE price_terms SET position = 10 WHERE code = 'authorized';
INSERT INTO price_terms (code, name, position, admin_only) VALUES
  ('above_50', 'Acima de 50', 8, false),
  ('above_100', 'Acima de 100', 9, false);
