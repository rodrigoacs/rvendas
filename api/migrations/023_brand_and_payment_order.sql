-- Marca da loja (whitelabel): cor principal (botão que conclui, texto branco) e cor de destaque
-- (teclas da barra de atalhos, sobre o painel escuro), tiradas do logo. Em branco valem as do RVendas.
-- O contraste é conferido na API, que sabe sugerir o tom mais próximo que passa.
ALTER TABLE store
  ADD COLUMN brand_color  text CHECK (brand_color ~ '^#[0-9a-f]{6}$'),
  ADD COLUMN accent_color text CHECK (accent_color ~ '^#[0-9a-f]{6}$');

-- Ordem fixa das formas de pagamento na venda (as duas primeiras aparecem grandes). Quem muda é o admin.
ALTER TABLE payment_methods ADD COLUMN position smallint;
UPDATE payment_methods m SET position = o.n FROM (
  SELECT code, row_number() OVER (
    ORDER BY array_position(ARRAY['pix', 'cash', 'debit', 'credit', 'signed_note'], code) NULLS LAST, name
  ) AS n FROM payment_methods
) o WHERE o.code = m.code;
ALTER TABLE payment_methods ALTER COLUMN position SET NOT NULL;
