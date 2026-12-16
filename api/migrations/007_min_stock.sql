-- Estoque mínimo por produto: abaixo dele, o produto entra na lista de compra do painel.
-- Vazio quer dizer "sem mínimo definido" (o produto fica fora da lista).
ALTER TABLE products ADD COLUMN min_stock numeric(12,3) CHECK (min_stock >= 0);
