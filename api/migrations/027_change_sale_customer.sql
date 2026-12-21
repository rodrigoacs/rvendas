-- Cliente de venda finalizada pode ser trocado (cliente errado na notinha), por quem tem a
-- permissão change_sale_customer. A troca fica registrada com quem e quando, como o cancelamento.
ALTER TABLE orders
  ADD COLUMN customer_changed_at timestamptz,
  ADD COLUMN customer_changed_by bigint REFERENCES users (id);

-- Finalizada continua imutável, menos a troca de cliente: com o status igual, só o cliente, o
-- registro da troca e o updated_at podem mudar, e toda troca grava um registro novo (quem e quando).
-- Fora isso, só vira cancelada ou excluída.
CREATE OR REPLACE FUNCTION protect_order() RETURNS trigger
  LANGUAGE plpgsql AS $$
DECLARE
  customer_change constant text[] := '{customer_id,customer_changed_at,customer_changed_by,updated_at}';
BEGIN
  IF OLD.status = 'deleted' THEN
    RAISE EXCEPTION 'Pedido % foi excluído e não pode ser alterado', OLD.number;
  END IF;
  IF OLD.status = 'canceled' AND NEW.status <> 'deleted' THEN
    RAISE EXCEPTION 'Pedido % está cancelado e não pode ser alterado', OLD.number;
  END IF;
  IF OLD.status = 'completed' AND NEW.status = 'completed' THEN
    IF to_jsonb(NEW) - customer_change IS DISTINCT FROM to_jsonb(OLD) - customer_change
       OR (NEW.customer_id IS DISTINCT FROM OLD.customer_id
           AND (NEW.customer_changed_by IS NULL OR NEW.customer_changed_at IS NOT DISTINCT FROM OLD.customer_changed_at)) THEN
      RAISE EXCEPTION 'Pedido % está finalizado: para corrigir, cancele e faça outro', OLD.number;
    END IF;
  ELSIF OLD.status = 'completed' AND (
       NEW.status NOT IN ('canceled', 'deleted')
       OR (NEW.customer_id, NEW.user_id, NEW.subtotal, NEW.discount, NEW.delivery_fee, NEW.total)
          IS DISTINCT FROM (OLD.customer_id, OLD.user_id, OLD.subtotal, OLD.discount, OLD.delivery_fee, OLD.total)
     ) THEN
    RAISE EXCEPTION 'Pedido % está finalizado: para corrigir, cancele e faça outro', OLD.number;
  END IF;
  RETURN NEW;
END $$;
