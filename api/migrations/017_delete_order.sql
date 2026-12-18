-- Venda excluída pelo admin: some das listas, do caixa e do painel. Não se apaga a linha porque
-- as movimentações de estoque (imutáveis) apontam para ela; a finalizada devolve o estoque antes.
ALTER TABLE orders DROP CONSTRAINT orders_status_check;
ALTER TABLE orders
  ADD CONSTRAINT orders_status_check CHECK (status IN ('open', 'completed', 'canceled', 'deleted')),
  ADD COLUMN deleted_at    timestamptz,
  ADD COLUMN deleted_by    bigint REFERENCES users (id),
  ADD COLUMN delete_reason text,
  ADD CONSTRAINT orders_deleted_check CHECK (status <> 'deleted' OR (deleted_at IS NOT NULL AND deleted_by IS NOT NULL));

-- Finalizada só vira cancelada ou excluída; cancelada só vira excluída; excluída não muda mais.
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
       OR (NEW.customer_id, NEW.user_id, NEW.subtotal, NEW.discount, NEW.total)
          IS DISTINCT FROM (OLD.customer_id, OLD.user_id, OLD.subtotal, OLD.discount, OLD.total)
     ) THEN
    RAISE EXCEPTION 'Pedido % está finalizado: para corrigir, cancele e faça outro', OLD.number;
  END IF;
  RETURN NEW;
END $$;
