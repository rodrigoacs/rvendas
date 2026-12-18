-- Preço alterado na venda: unit_price é o cobrado; list_price guarda o preço da tabela na hora,
-- para o dono ver o que foi mudado. A notinha mostra só o cobrado.
ALTER TABLE order_items ADD COLUMN list_price numeric(12,2) CHECK (list_price >= 0);
-- Vendas já fechadas: a trava de item só com pedido aberto fica desligada só para o preenchimento.
ALTER TABLE order_items DISABLE TRIGGER order_items_only_open;
UPDATE order_items SET list_price = unit_price;
ALTER TABLE order_items ENABLE TRIGGER order_items_only_open;
