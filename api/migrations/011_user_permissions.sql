-- Permissões por usuário: o operador ganha, uma a uma, as ações além de vender, contar e cadastrar
-- clientes (a lista e os nomes estão em src/lib/permissions.js). O admin pode tudo e ignora a lista.
-- Quem já é operador começa com o que já podia fazer: alterar preço, vender sem estoque e contar.
ALTER TABLE users ADD COLUMN permissions text[] NOT NULL DEFAULT '{change_price,sell_without_stock,count}';
