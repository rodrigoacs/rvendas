-- Frentes de loja (filiais) da mesma empresa. Razão social, CNPJ e notinha continuam na tabela
-- `store`; cada loja tem o próprio endereço e telefone. O estoque é um só, da empresa.

CREATE TABLE branches (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name       text NOT NULL UNIQUE CHECK (btrim(name) <> ''),
  address    text,
  phone      text,
  whatsapp   text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER branches_updated_at BEFORE UPDATE ON branches
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- A primeira loja herda o endereço e o telefone que eram da empresa.
INSERT INTO branches (name, address, phone, whatsapp) SELECT trade_name, address, phone, whatsapp FROM store;
ALTER TABLE store DROP COLUMN address, DROP COLUMN phone, DROP COLUMN whatsapp;

-- Todo usuário trabalha numa loja; sem loja informada, fica na primeira.
CREATE FUNCTION first_branch() RETURNS bigint
  LANGUAGE sql STABLE AS 'SELECT min(id) FROM branches';
ALTER TABLE users ADD COLUMN branch_id bigint REFERENCES branches (id) DEFAULT first_branch();
UPDATE users SET branch_id = first_branch() WHERE branch_id IS NULL;
ALTER TABLE users ALTER COLUMN branch_id SET NOT NULL;

-- A venda é da loja de quem a abriu. Pedidos antigos ficam na loja do vendedor; os gatilhos de
-- proteção ficam desligados só para esse preenchimento.
ALTER TABLE orders ADD COLUMN branch_id bigint REFERENCES branches (id);
ALTER TABLE orders DISABLE TRIGGER USER;
UPDATE orders o SET branch_id = u.branch_id FROM users u WHERE u.id = o.user_id;
ALTER TABLE orders ENABLE TRIGGER USER;
ALTER TABLE orders ALTER COLUMN branch_id SET NOT NULL;
CREATE INDEX orders_branch ON orders (branch_id, created_at);

CREATE FUNCTION set_order_branch() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  NEW.branch_id := coalesce(NEW.branch_id, (SELECT branch_id FROM users WHERE id = NEW.user_id));
  RETURN NEW;
END $$;
CREATE TRIGGER orders_branch BEFORE INSERT ON orders
  FOR EACH ROW EXECUTE FUNCTION set_order_branch();

-- A loja entra na lista do que não muda num pedido finalizado.
CREATE OR REPLACE FUNCTION protect_order() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status = 'canceled' THEN
    RAISE EXCEPTION 'Pedido % está cancelado e não pode ser alterado', OLD.number;
  END IF;
  IF OLD.status = 'completed' AND (
       NEW.status <> 'canceled'
       OR (NEW.customer_id, NEW.user_id, NEW.branch_id, NEW.subtotal, NEW.discount, NEW.total)
          IS DISTINCT FROM (OLD.customer_id, OLD.user_id, OLD.branch_id, OLD.subtotal, OLD.discount, OLD.total)
     ) THEN
    RAISE EXCEPTION 'Pedido % está finalizado: para corrigir, cancele e faça outro', OLD.number;
  END IF;
  RETURN NEW;
END $$;
