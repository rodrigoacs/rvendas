-- Crediário não existe na loja: quem paga depois usa a nota assinada, e "Crédito à vista" é a
-- condição de preço do cartão. Nenhuma venda usou a forma; se alguma tivesse usado, a chave
-- estrangeira barraria esta migration.
DELETE FROM branch_payment_methods WHERE method = 'store_credit';
DELETE FROM payment_methods WHERE code = 'store_credit';
