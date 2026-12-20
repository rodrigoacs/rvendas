-- Nomes curtos para os botões pequenos de pagamento da venda, que quebravam em duas linhas
-- (decisão do dono em 19/12/2026). Só troca o nome que ainda é o padrão: o que a loja renomeou fica.
UPDATE payment_methods SET name = 'Débito' WHERE code = 'debit' AND name = 'Cartão de débito';
UPDATE payment_methods SET name = 'Crédito' WHERE code = 'credit' AND name = 'Cartão de crédito';
