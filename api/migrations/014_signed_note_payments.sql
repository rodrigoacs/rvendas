-- Pagamento parcial da nota assinada: cada recebimento abate parte do valor que ficou na nota.
-- Recebimento lançado errado não se apaga: é estornado (canceled_at), como a venda.
CREATE TABLE signed_note_payments (
  id               bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_payment_id bigint NOT NULL REFERENCES order_payments (id),
  branch_id        bigint NOT NULL REFERENCES branches (id), -- caixa onde o dinheiro entrou
  method           text NOT NULL REFERENCES payment_methods (code) CHECK (method <> 'signed_note'),
  amount           numeric(12,2) NOT NULL CHECK (amount > 0),
  user_id          bigint NOT NULL REFERENCES users (id),
  received_at      timestamptz NOT NULL DEFAULT now(),
  canceled_at      timestamptz,
  canceled_by      bigint REFERENCES users (id),
  CHECK ((canceled_at IS NULL) = (canceled_by IS NULL))
);
CREATE INDEX signed_note_payments_note ON signed_note_payments (order_payment_id);
CREATE INDEX signed_note_payments_day ON signed_note_payments (received_at);

CREATE FUNCTION signed_note_payments_protected() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' OR OLD.canceled_at IS NOT NULL
     OR to_jsonb(NEW) - 'canceled_at' - 'canceled_by' <> to_jsonb(OLD) - 'canceled_at' - 'canceled_by' THEN
    RAISE EXCEPTION 'Recebimento de nota assinada não se altera nem se apaga: estorne-o';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER signed_note_payments_protected BEFORE UPDATE OR DELETE ON signed_note_payments
  FOR EACH ROW EXECUTE FUNCTION signed_note_payments_protected();

-- Cada nota assinada de venda finalizada, com o que já foi pago e o que falta.
CREATE VIEW signed_notes AS
SELECT p.id, o.id AS order_id, o.number, o.branch_id, b.name AS branch, o.completed_at,
       o.customer_id, c.name AS customer, p.amount,
       coalesce(sum(r.amount) FILTER (WHERE r.canceled_at IS NULL), 0) AS paid,
       p.amount - coalesce(sum(r.amount) FILTER (WHERE r.canceled_at IS NULL), 0) AS balance
  FROM order_payments p
  JOIN orders o ON o.id = p.order_id AND o.status = 'completed'
  JOIN branches b ON b.id = o.branch_id
  JOIN customers c ON c.id = o.customer_id
  LEFT JOIN signed_note_payments r ON r.order_payment_id = p.id
 WHERE p.method = 'signed_note'
 GROUP BY p.id, o.id, b.name, c.name;
