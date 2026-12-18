-- Taxa de entrega da venda, preenchida no balcão: entra no total que o cliente paga, não na margem dos produtos.
ALTER TABLE orders
  ADD COLUMN delivery_fee numeric(12,2) NOT NULL DEFAULT 0 CHECK (delivery_fee >= 0),
  DROP CONSTRAINT orders_check,
  ADD CONSTRAINT orders_total_matches CHECK (total = subtotal - discount + delivery_fee);

CREATE OR REPLACE FUNCTION protect_order() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status = 'deleted' THEN
    RAISE EXCEPTION 'Pedido % foi excluído e não pode ser alterado', OLD.number;
  END IF;
  IF OLD.status = 'canceled' AND NEW.status <> 'deleted' THEN
    RAISE EXCEPTION 'Pedido % está cancelado e não pode ser alterado', OLD.number;
  END IF;
  IF OLD.status = 'completed' AND (
       NEW.status NOT IN ('canceled', 'deleted')
       OR (NEW.customer_id, NEW.user_id, NEW.subtotal, NEW.discount, NEW.delivery_fee, NEW.total)
          IS DISTINCT FROM (OLD.customer_id, OLD.user_id, OLD.subtotal, OLD.discount, OLD.delivery_fee, OLD.total)
     ) THEN
    RAISE EXCEPTION 'Pedido % está finalizado: para corrigir, cancele e faça outro', OLD.number;
  END IF;
  RETURN NEW;
END $$;
