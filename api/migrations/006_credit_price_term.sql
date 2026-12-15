-- "30 dias crédito" do SIC é o cartão de crédito em 1x, não crediário: a condição vira "Crédito à vista".
INSERT INTO price_terms (code, name, position, admin_only) VALUES ('credit', 'Crédito à vista', 3, false);
UPDATE product_prices SET price_term = 'credit' WHERE price_term = 'store_credit';
UPDATE order_items SET price_term = 'credit' WHERE price_term = 'store_credit';
DELETE FROM price_terms WHERE code = 'store_credit';
