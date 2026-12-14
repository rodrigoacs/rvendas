-- RVendas: schema inicial do núcleo interno (v1).
-- Cobre todas as fases da docs/SPEC.md. Cada fase implementa a API sobre estas tabelas.

CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS unaccent;

-- Normaliza texto para busca: minúsculas e sem acento ("Cimento CP-II" = "cimento cp-ii").
-- unaccent() não é IMMUTABLE, então a função fixa o dicionário para poder ser usada em índice.
CREATE FUNCTION normalize_search(input text) RETURNS text
  LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT
  AS $$ SELECT lower(public.unaccent('public.unaccent'::regdictionary, input)) $$;

CREATE FUNCTION set_updated_at() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END $$;

-- ---------------------------------------------------------------------------------------------
-- Usuários e sessões
-- ---------------------------------------------------------------------------------------------

-- Usuários entram com login e senha, sem e-mail.
CREATE TABLE users (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name          text NOT NULL CHECK (btrim(name) <> ''),
  login         text NOT NULL UNIQUE CHECK (login ~ '^[a-z0-9._-]{3,40}$'),
  password_hash text NOT NULL,
  role          text NOT NULL CHECK (role IN ('admin', 'operator')),
  active        boolean NOT NULL DEFAULT true,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER users_updated_at BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Guarda o sha256 do token, nunca o token: um vazamento do banco não entrega sessões válidas.
CREATE TABLE sessions (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id    bigint NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  token_hash bytea NOT NULL UNIQUE,
  ip         text,
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);
CREATE INDEX sessions_expires_at ON sessions (expires_at);
CREATE INDEX sessions_user ON sessions (user_id);

-- ---------------------------------------------------------------------------------------------
-- Catálogo
-- ---------------------------------------------------------------------------------------------

CREATE TABLE categories (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name       text NOT NULL CHECK (btrim(name) <> ''),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Nome único sem diferenciar maiúsculas nem acento.
CREATE UNIQUE INDEX categories_name_unique ON categories (normalize_search(name));
CREATE TRIGGER categories_updated_at BEFORE UPDATE ON categories
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE products (
  id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  sku             text NOT NULL UNIQUE CHECK (btrim(sku) <> ''),
  ean             text UNIQUE CHECK (ean ~ '^[0-9]{8,14}$'),
  legacy_code     text UNIQUE,
  name            text NOT NULL CHECK (btrim(name) <> ''),
  description     text,
  brand           text,
  category_id     bigint REFERENCES categories (id),
  -- UN, PC, M, M2, M3, KG, L, SC, CX, RL, BR, MIL...
  unit            text NOT NULL DEFAULT 'UN' CHECK (unit ~ '^[A-Z0-9]{1,6}$'),
  ncm             text CHECK (ncm ~ '^[0-9]{8}$'),
  price           numeric(12,2) CHECK (price >= 0),
  cost            numeric(12,2) CHECK (cost >= 0),
  -- Sempre com a embalagem final: é o que os marketplaces usam para cobrar frete.
  weight_kg       numeric(10,3) CHECK (weight_kg > 0),
  height_cm       numeric(10,2) CHECK (height_cm > 0),
  width_cm        numeric(10,2) CHECK (width_cm > 0),
  length_cm       numeric(10,2) CHECK (length_cm > 0),
  -- Quantidade que nunca vai para a venda online (reserva do balcão).
  counter_reserve numeric(12,3) NOT NULL DEFAULT 0 CHECK (counter_reserve >= 0),
  sell_online     boolean NOT NULL DEFAULT false,
  active          boolean NOT NULL DEFAULT true,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  -- A API valida antes e devolve 422 com os campos que faltam; isto é a última barreira.
  CONSTRAINT products_online_data CHECK (
    NOT sell_online OR (
      price IS NOT NULL AND weight_kg IS NOT NULL AND height_cm IS NOT NULL
      AND width_cm IS NOT NULL AND length_cm IS NOT NULL
    )
  )
);
CREATE INDEX products_name_trgm ON products USING gin (normalize_search(name) gin_trgm_ops);
CREATE INDEX products_category ON products (category_id);
CREATE TRIGGER products_updated_at BEFORE UPDATE ON products
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------------------------------------------------------------------------------------------
-- Clientes
-- ---------------------------------------------------------------------------------------------

CREATE TABLE customers (
  id                  bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  type                text NOT NULL CHECK (type IN ('PF', 'PJ')),
  -- CPF: 11 dígitos. CNPJ: 12 caracteres alfanuméricos + 2 dígitos verificadores (o CNPJ
  -- alfanumérico existe desde julho de 2026; o numérico antigo continua válido).
  document            text UNIQUE,
  name                text NOT NULL CHECK (btrim(name) <> ''),
  trade_name          text,
  state_registration  text CHECK (state_registration ~ '^([0-9]+|ISENTO)$'),
  email               text CHECK (email = lower(email) AND email LIKE '%_@_%'),
  phone               text CHECK (phone ~ '^[0-9]{10,11}$'),
  mobile              text CHECK (mobile ~ '^[0-9]{10,11}$'),
  notes               text,
  marketing_opt_in    boolean NOT NULL DEFAULT false,
  marketing_opt_in_at timestamptz,
  legacy_code         text UNIQUE,
  active              boolean NOT NULL DEFAULT true,
  anonymized_at       timestamptz,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  CHECK (
    document IS NULL
    OR (type = 'PF' AND document ~ '^[0-9]{11}$')
    OR (type = 'PJ' AND document ~ '^[0-9A-Z]{12}[0-9]{2}$')
  ),
  -- PJ exige CNPJ, a não ser que o cliente tenha sido anonimizado (LGPD).
  CHECK (type = 'PF' OR document IS NOT NULL OR anonymized_at IS NOT NULL),
  CHECK (NOT marketing_opt_in OR marketing_opt_in_at IS NOT NULL)
);
CREATE INDEX customers_name_trgm ON customers USING gin (normalize_search(name) gin_trgm_ops);
CREATE TRIGGER customers_updated_at BEFORE UPDATE ON customers
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE customer_addresses (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  customer_id bigint NOT NULL REFERENCES customers (id) ON DELETE CASCADE,
  is_primary  boolean NOT NULL DEFAULT false,
  postal_code text CHECK (postal_code ~ '^[0-9]{8}$'),
  street      text NOT NULL CHECK (btrim(street) <> ''),
  number      text,
  complement  text,
  district    text,
  city        text NOT NULL CHECK (btrim(city) <> ''),
  state       text NOT NULL CHECK (state IN (
                'AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA',
                'PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO')),
  ibge_code   text CHECK (ibge_code ~ '^[0-9]{7}$'),
  reference   text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX customer_addresses_customer ON customer_addresses (customer_id);
CREATE UNIQUE INDEX customer_addresses_one_primary ON customer_addresses (customer_id) WHERE is_primary;
CREATE TRIGGER customer_addresses_updated_at BEFORE UPDATE ON customer_addresses
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------------------------------------------------------------------------------------------
-- Loja e formas de pagamento
-- ---------------------------------------------------------------------------------------------

-- Uma linha só, com os dados que saem na notinha de balcão.
CREATE TABLE store (
  id             smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  trade_name     text NOT NULL,
  legal_name     text,
  cnpj           text CHECK (cnpj ~ '^[0-9A-Z]{12}[0-9]{2}$'),
  address        text,
  phone          text,
  whatsapp       text,
  receipt_footer text,
  receipt_format text NOT NULL DEFAULT '80mm' CHECK (receipt_format IN ('80mm', 'a4')),
  updated_at     timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER store_updated_at BEFORE UPDATE ON store
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
INSERT INTO store (trade_name) VALUES ('Minha loja');

CREATE TABLE payment_methods (
  code        text PRIMARY KEY,
  name        text NOT NULL,
  fee_percent numeric(5,2) NOT NULL DEFAULT 0 CHECK (fee_percent BETWEEN 0 AND 100),
  active      boolean NOT NULL DEFAULT true
);
INSERT INTO payment_methods (code, name) VALUES
  ('cash', 'Dinheiro'),
  ('pix', 'Pix'),
  ('debit', 'Cartão de débito'),
  ('credit', 'Cartão de crédito');

-- ---------------------------------------------------------------------------------------------
-- Pedidos (venda no balcão)
-- ---------------------------------------------------------------------------------------------

CREATE SEQUENCE orders_number_seq;

CREATE TABLE orders (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  number        bigint NOT NULL UNIQUE DEFAULT nextval('orders_number_seq'),
  channel       text NOT NULL DEFAULT 'counter' CHECK (channel IN ('counter')),
  status        text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'completed', 'canceled')),
  customer_id   bigint REFERENCES customers (id),
  user_id       bigint NOT NULL REFERENCES users (id),
  subtotal      numeric(12,2) NOT NULL DEFAULT 0 CHECK (subtotal >= 0),
  discount      numeric(12,2) NOT NULL DEFAULT 0 CHECK (discount >= 0),
  total         numeric(12,2) NOT NULL DEFAULT 0 CHECK (total >= 0),
  notes         text,
  forced        boolean NOT NULL DEFAULT false,
  forced_reason text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  completed_at  timestamptz,
  canceled_at   timestamptz,
  canceled_by   bigint REFERENCES users (id),
  cancel_reason text,
  CHECK (total = subtotal - discount),
  CHECK (NOT forced OR btrim(coalesce(forced_reason, '')) <> ''),
  CHECK (status <> 'completed' OR completed_at IS NOT NULL),
  CHECK (status <> 'canceled' OR (canceled_at IS NOT NULL AND canceled_by IS NOT NULL))
);
ALTER SEQUENCE orders_number_seq OWNED BY orders.number;
CREATE INDEX orders_status ON orders (status, created_at);
CREATE INDEX orders_customer ON orders (customer_id);
CREATE INDEX orders_completed_at ON orders (completed_at) WHERE status = 'completed';
CREATE TRIGGER orders_updated_at BEFORE UPDATE ON orders
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Pedido finalizado nunca é editado: só pode ser cancelado. Pedido cancelado não muda mais.
CREATE FUNCTION protect_order() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status = 'canceled' THEN
    RAISE EXCEPTION 'Pedido % está cancelado e não pode ser alterado', OLD.number;
  END IF;
  IF OLD.status = 'completed' AND (
       NEW.status <> 'canceled'
       OR (NEW.customer_id, NEW.user_id, NEW.subtotal, NEW.discount, NEW.total)
          IS DISTINCT FROM (OLD.customer_id, OLD.user_id, OLD.subtotal, OLD.discount, OLD.total)
     ) THEN
    RAISE EXCEPTION 'Pedido % está finalizado: para corrigir, cancele e faça outro', OLD.number;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER orders_protected BEFORE UPDATE ON orders
  FOR EACH ROW EXECUTE FUNCTION protect_order();

CREATE TABLE order_items (
  id                 bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id           bigint NOT NULL REFERENCES orders (id),
  product_id         bigint NOT NULL REFERENCES products (id),
  quantity           numeric(12,3) NOT NULL CHECK (quantity > 0),
  -- Cópias do produto no momento da venda: mudar o produto depois não altera vendas passadas.
  unit_price         numeric(12,2) NOT NULL CHECK (unit_price >= 0),
  unit_cost          numeric(12,2) CHECK (unit_cost >= 0),
  discount           numeric(12,2) NOT NULL DEFAULT 0 CHECK (discount >= 0),
  -- total = quantity × unit_price − discount (o desconto do próprio item)
  total              numeric(12,2) NOT NULL CHECK (total >= 0),
  -- Parte do desconto do pedido que cabe a este item, para a margem por item.
  allocated_discount numeric(12,2) NOT NULL DEFAULT 0 CHECK (allocated_discount >= 0),
  UNIQUE (order_id, product_id),
  CHECK (allocated_discount <= total)
);
CREATE INDEX order_items_product ON order_items (product_id);

CREATE TABLE order_payments (
  id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id        bigint NOT NULL REFERENCES orders (id),
  method          text NOT NULL REFERENCES payment_methods (code),
  amount          numeric(12,2) NOT NULL CHECK (amount > 0),
  fee_percent     numeric(5,2) NOT NULL DEFAULT 0 CHECK (fee_percent BETWEEN 0 AND 100),
  amount_received numeric(12,2),
  change          numeric(12,2),
  CHECK (method = 'cash' OR (amount_received IS NULL AND change IS NULL)),
  CHECK (amount_received IS NULL OR (amount_received >= amount AND change = amount_received - amount))
);
CREATE INDEX order_payments_order ON order_payments (order_id);

-- Margem de cada item, sobre as cópias gravadas no pedido. Fonte única para o detalhe do pedido
-- e para o relatório de margem. A taxa é a média das taxas dos pagamentos, ponderada pelo valor.
CREATE VIEW order_item_margins AS
WITH fees AS (
  SELECT order_id, sum(amount * fee_percent) / nullif(sum(amount), 0) AS avg_fee
    FROM order_payments
   GROUP BY order_id
), base AS (
  SELECT i.id AS item_id, i.order_id, i.product_id, i.quantity,
         i.total - i.allocated_discount                                          AS revenue,
         round(i.quantity * coalesce(i.unit_cost, 0), 2)                         AS cost,
         round((i.total - i.allocated_discount) * coalesce(f.avg_fee, 0) / 100, 2) AS fee,
         i.unit_cost IS NULL                                                     AS missing_cost
    FROM order_items i
    LEFT JOIN fees f USING (order_id)
)
SELECT base.*, revenue - cost - fee AS margin FROM base;

-- Itens e pagamentos só mudam enquanto o pedido está aberto.
CREATE FUNCTION require_open_order() RETURNS trigger
  LANGUAGE plpgsql AS $$
DECLARE
  v_status text;
BEGIN
  SELECT status INTO v_status FROM orders
   WHERE id = CASE WHEN TG_OP = 'DELETE' THEN OLD.order_id ELSE NEW.order_id END;
  IF v_status <> 'open' THEN
    RAISE EXCEPTION 'Pedido não está aberto (status %): itens e pagamentos não podem mudar', v_status;
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;
CREATE TRIGGER order_items_only_open BEFORE INSERT OR UPDATE OR DELETE ON order_items
  FOR EACH ROW EXECUTE FUNCTION require_open_order();
CREATE TRIGGER order_payments_only_open BEFORE INSERT OR UPDATE OR DELETE ON order_payments
  FOR EACH ROW EXECUTE FUNCTION require_open_order();

-- ---------------------------------------------------------------------------------------------
-- Inventário
-- ---------------------------------------------------------------------------------------------

CREATE TABLE inventories (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  description text,
  status      text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed', 'canceled')),
  opened_by   bigint NOT NULL REFERENCES users (id),
  opened_at   timestamptz NOT NULL DEFAULT now(),
  closed_by   bigint REFERENCES users (id),
  closed_at   timestamptz,
  canceled_by bigint REFERENCES users (id),
  canceled_at timestamptz,
  CHECK (status <> 'closed' OR (closed_by IS NOT NULL AND closed_at IS NOT NULL)),
  CHECK (status <> 'canceled' OR (canceled_by IS NOT NULL AND canceled_at IS NOT NULL))
);
-- Só um inventário aberto por vez.
CREATE UNIQUE INDEX inventories_one_open ON inventories ((true)) WHERE status = 'open';

-- Recontar sobrescreve: a chave é (inventário, produto).
CREATE TABLE inventory_items (
  inventory_id bigint NOT NULL REFERENCES inventories (id),
  product_id   bigint NOT NULL REFERENCES products (id),
  quantity     numeric(12,3) NOT NULL CHECK (quantity >= 0),
  section      text,
  user_id      bigint NOT NULL REFERENCES users (id),
  counted_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (inventory_id, product_id)
);

-- ---------------------------------------------------------------------------------------------
-- Importação (staging em 2 passos)
-- ---------------------------------------------------------------------------------------------

CREATE TABLE imports (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  source       text NOT NULL CHECK (source IN ('count', 'products', 'customers')),
  status       text NOT NULL DEFAULT 'validated' CHECK (status IN ('validated', 'applied')),
  file_name    text,
  encoding     text CHECK (encoding IN ('utf-8', 'latin1')),
  delimiter    text CHECK (delimiter IN (';', ',')),
  inventory_id bigint REFERENCES inventories (id),
  total_rows   integer NOT NULL DEFAULT 0,
  ok_rows      integer NOT NULL DEFAULT 0,
  error_rows   integer NOT NULL DEFAULT 0,
  skipped_rows integer NOT NULL DEFAULT 0,
  user_id      bigint NOT NULL REFERENCES users (id),
  created_at   timestamptz NOT NULL DEFAULT now(),
  applied_by   bigint REFERENCES users (id),
  applied_at   timestamptz,
  CHECK (source <> 'count' OR inventory_id IS NOT NULL),
  CHECK (status <> 'applied' OR (applied_by IS NOT NULL AND applied_at IS NOT NULL))
);

CREATE TABLE import_rows (
  id        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  import_id bigint NOT NULL REFERENCES imports (id) ON DELETE CASCADE,
  number    integer NOT NULL,
  status    text NOT NULL CHECK (status IN ('ok', 'error', 'skipped')),
  raw_data  jsonb NOT NULL,
  data      jsonb,
  errors    jsonb,
  UNIQUE (import_id, number)
);
CREATE INDEX import_rows_status ON import_rows (import_id, status);

-- ---------------------------------------------------------------------------------------------
-- Estoque: movimentações são a fonte única da verdade
-- ---------------------------------------------------------------------------------------------

CREATE TABLE stock_movements (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  product_id   bigint NOT NULL REFERENCES products (id),
  type         text NOT NULL CHECK (type IN (
                 'in', 'out', 'adjustment', 'inventory', 'import', 'sale', 'sale_cancel')),
  -- Positivo entra, negativo sai.
  quantity     numeric(12,3) NOT NULL CHECK (quantity <> 0),
  reason       text,
  forced       boolean NOT NULL DEFAULT false,
  user_id      bigint NOT NULL REFERENCES users (id),
  order_id     bigint REFERENCES orders (id),
  inventory_id bigint REFERENCES inventories (id),
  import_id    bigint REFERENCES imports (id),
  created_at   timestamptz NOT NULL DEFAULT now(),
  CHECK (type NOT IN ('sale', 'sale_cancel') OR order_id IS NOT NULL),
  CHECK (type <> 'sale' OR quantity < 0),
  CHECK (type <> 'sale_cancel' OR quantity > 0),
  CHECK (type <> 'in' OR quantity > 0),
  CHECK (type <> 'out' OR quantity < 0),
  CHECK (type <> 'inventory' OR inventory_id IS NOT NULL),
  CHECK (type <> 'import' OR import_id IS NOT NULL),
  CHECK ((type <> 'adjustment' AND NOT forced) OR btrim(coalesce(reason, '')) <> '')
);
CREATE INDEX stock_movements_product ON stock_movements (product_id, created_at);
CREATE INDEX stock_movements_order ON stock_movements (order_id) WHERE order_id IS NOT NULL;

CREATE FUNCTION block_movement_change() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'stock_movements é imutável: para corrigir, lance um ajuste';
END $$;
CREATE TRIGGER stock_movements_immutable BEFORE UPDATE OR DELETE ON stock_movements
  FOR EACH ROW EXECUTE FUNCTION block_movement_change();
CREATE TRIGGER stock_movements_no_truncate BEFORE TRUNCATE ON stock_movements
  FOR EACH STATEMENT EXECUTE FUNCTION block_movement_change();

CREATE VIEW stock_levels AS
SELECT p.id                                                   AS product_id,
       coalesce(sum(m.quantity), 0)::numeric(12,3)            AS stock,
       p.counter_reserve                                      AS counter_reserve,
       greatest(coalesce(sum(m.quantity), 0) - p.counter_reserve, 0)::numeric(12,3)
                                                              AS available_online
  FROM products p
  LEFT JOIN stock_movements m ON m.product_id = p.id
 GROUP BY p.id;
