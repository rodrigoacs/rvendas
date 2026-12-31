-- Auditoria: toda linha criada, alterada ou apagada nas tabelas do sistema vira um registro aqui, com
-- o antes e o depois de cada campo. Quem grava é o banco (trigger), então nenhuma tela ou script escapa.
-- Quem fez vem de app.actor, que a API define em cada transação (inTransaction); vazio = script ou SQL direto.
CREATE TABLE audit_log (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  at         timestamptz NOT NULL DEFAULT now(),
  operation  uuid,                         -- igual em tudo que mudou na mesma ação da pessoa
  user_id    bigint REFERENCES users (id),
  action     text NOT NULL CHECK (action IN ('insert', 'update', 'delete')),
  entity     text NOT NULL,                -- a que cadastro pertence: product, order, customer...
  entity_id  text,
  label      text,                         -- nome do cadastro na hora da mudança
  table_name text NOT NULL,
  context    jsonb NOT NULL DEFAULT '{}',  -- qual linha do cadastro: a condição do preço, o produto do item
  changes    jsonb NOT NULL,               -- { campo: [antes, depois] }
  ip         text,
  user_agent text,
  request    text                          -- "PATCH /api/products/12"
);
CREATE INDEX audit_log_at ON audit_log (at DESC, id DESC);
CREATE INDEX audit_log_entity ON audit_log (entity, entity_id, at DESC);
CREATE INDEX audit_log_product ON audit_log ((context ->> 'product_id'), at DESC) WHERE context ? 'product_id';
CREATE INDEX audit_log_user ON audit_log (user_id, at DESC);
CREATE INDEX audit_log_operation ON audit_log (operation);

CREATE FUNCTION audit_label(p_entity text, p_id text) RETURNS text LANGUAGE sql STABLE AS $$
  SELECT CASE p_entity
    WHEN 'product'        THEN (SELECT name || ' · ' || sku FROM products WHERE id = p_id::bigint)
    WHEN 'customer'       THEN (SELECT name FROM customers WHERE id = p_id::bigint)
    WHEN 'order'          THEN (SELECT 'Venda ' || number FROM orders WHERE id = p_id::bigint)
    WHEN 'inventory'      THEN (SELECT 'Inventário ' || id || coalesce(': ' || description, '') FROM inventories WHERE id = p_id::bigint)
    WHEN 'user'           THEN (SELECT name FROM users WHERE id = p_id::bigint)
    WHEN 'branch'         THEN (SELECT name FROM branches WHERE id = p_id::bigint)
    WHEN 'category'       THEN (SELECT name FROM categories WHERE id = p_id::bigint)
    WHEN 'store'          THEN (SELECT trade_name FROM store)
    WHEN 'payment_method' THEN (SELECT name FROM payment_methods WHERE code = p_id)
    WHEN 'price_term'     THEN (SELECT name FROM price_terms WHERE code = p_id)
    ELSE p_id
  END
$$;

-- Argumentos: cadastro, coluna com o id dele e colunas que dizem qual linha é (context).
CREATE FUNCTION audit_change() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_actor   jsonb := nullif(current_setting('app.actor', true), '')::jsonb;
  v_old     jsonb := CASE WHEN TG_OP <> 'INSERT' THEN to_jsonb(OLD) ELSE '{}' END;
  v_new     jsonb := CASE WHEN TG_OP <> 'DELETE' THEN to_jsonb(NEW) ELSE '{}' END;
  v_row     jsonb := CASE WHEN TG_OP = 'DELETE' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END;
  v_keys    text[] := TG_ARGV[1:];
  v_id      text := v_row ->> TG_ARGV[1];
  v_context jsonb;
  v_changes jsonb;
BEGIN
  -- Recebimento de nota assinada: pertence à venda, que está no pagamento.
  IF TG_TABLE_NAME = 'signed_note_payments' THEN
    SELECT order_id::text INTO v_id FROM order_payments WHERE id = v_id::bigint;
  END IF;

  SELECT coalesce(jsonb_object_agg(k, v_row -> k), '{}') INTO v_context FROM unnest(TG_ARGV[2:]) k;

  SELECT jsonb_object_agg(key, CASE
           -- Mudou, mas o conteúdo não se guarda: senha é segredo e o logo é um arquivo inteiro.
           WHEN key IN ('password_hash', 'logo') THEN jsonb_build_array(
             CASE WHEN jsonb_typeof(coalesce(v_old -> key, 'null')) <> 'null' THEN '(conteúdo não guardado)' END,
             CASE WHEN jsonb_typeof(coalesce(v_new -> key, 'null')) <> 'null' THEN '(conteúdo não guardado)' END)
           ELSE jsonb_build_array(v_old -> key, v_new -> key) END)
    INTO v_changes
    FROM jsonb_object_keys(v_old || v_new) key
   WHERE key NOT IN ('id', 'created_at', 'updated_at', 'updated_by', 'source_hash')
     AND (TG_OP = 'UPDATE' OR key <> ALL (v_keys))
     AND coalesce(v_old -> key, 'null') IS DISTINCT FROM coalesce(v_new -> key, 'null');

  -- Salvar sem mudar nada não é mudança.
  IF TG_OP = 'UPDATE' AND v_changes IS NULL THEN RETURN NULL; END IF;

  INSERT INTO audit_log (operation, user_id, action, entity, entity_id, label, table_name, context, changes, ip, user_agent, request)
  VALUES ((v_actor ->> 'operation')::uuid, (v_actor ->> 'user_id')::bigint, lower(TG_OP), TG_ARGV[0], v_id,
          -- Apagado já não está na tabela: o nome sai da própria linha.
          coalesce(audit_label(TG_ARGV[0], v_id), v_row ->> 'name', v_id),
          TG_TABLE_NAME, v_context, coalesce(v_changes, '{}'), v_actor ->> 'ip', v_actor ->> 'user_agent', v_actor ->> 'request');
  RETURN NULL;
END $$;

CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON products               FOR EACH ROW EXECUTE FUNCTION audit_change('product', 'id');
CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON product_prices         FOR EACH ROW EXECUTE FUNCTION audit_change('product', 'product_id', 'price_term');
CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON product_images         FOR EACH ROW EXECUTE FUNCTION audit_change('product', 'product_id');
CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON stock_movements        FOR EACH ROW EXECUTE FUNCTION audit_change('product', 'product_id');
CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON categories             FOR EACH ROW EXECUTE FUNCTION audit_change('category', 'id');
CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON customers              FOR EACH ROW EXECUTE FUNCTION audit_change('customer', 'id');
CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON customer_addresses     FOR EACH ROW EXECUTE FUNCTION audit_change('customer', 'customer_id');
CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON orders                 FOR EACH ROW EXECUTE FUNCTION audit_change('order', 'id');
CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON order_items            FOR EACH ROW EXECUTE FUNCTION audit_change('order', 'order_id', 'product_id', 'price_term');
CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON order_payments         FOR EACH ROW EXECUTE FUNCTION audit_change('order', 'order_id', 'method');
CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON signed_note_payments   FOR EACH ROW EXECUTE FUNCTION audit_change('order', 'order_payment_id', 'method');
CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON inventories            FOR EACH ROW EXECUTE FUNCTION audit_change('inventory', 'id');
CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON inventory_items        FOR EACH ROW EXECUTE FUNCTION audit_change('inventory', 'inventory_id', 'product_id');
CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON users                  FOR EACH ROW EXECUTE FUNCTION audit_change('user', 'id');
CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON store                  FOR EACH ROW EXECUTE FUNCTION audit_change('store', 'id');
CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON branches               FOR EACH ROW EXECUTE FUNCTION audit_change('branch', 'id');
CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON payment_methods        FOR EACH ROW EXECUTE FUNCTION audit_change('payment_method', 'code');
CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON branch_payment_methods FOR EACH ROW EXECUTE FUNCTION audit_change('payment_method', 'method', 'branch_id');
CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON price_terms            FOR EACH ROW EXECUTE FUNCTION audit_change('price_term', 'code');
CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON branch_price_terms     FOR EACH ROW EXECUTE FUNCTION audit_change('price_term', 'term', 'branch_id');
CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON seller_goals           FOR EACH ROW EXECUTE FUNCTION audit_change('goal', 'seller', 'month');
CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON action_plans           FOR EACH ROW EXECUTE FUNCTION audit_change('plan', 'month');

-- O registro não se altera nem se apaga. A exceção é a LGPD: anonimizar o cliente também apaga os
-- dados pessoais que ficaram no antes e depois.
CREATE FUNCTION protect_audit_log() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND current_setting('app.audit_erase', true) = 'on' THEN RETURN NEW; END IF;
  RAISE EXCEPTION 'audit_log é imutável';
END $$;
CREATE TRIGGER audit_log_immutable BEFORE UPDATE OR DELETE ON audit_log
  FOR EACH ROW EXECUTE FUNCTION protect_audit_log();
CREATE TRIGGER audit_log_no_truncate BEFORE TRUNCATE ON audit_log
  FOR EACH STATEMENT EXECUTE FUNCTION protect_audit_log();

CREATE FUNCTION erase_customer_audit(p_customer bigint) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('app.audit_erase', 'on', true);
  UPDATE audit_log a
     SET label = audit_label('customer', a.entity_id),
         changes = coalesce((SELECT jsonb_object_agg(key, '["(dado apagado)", "(dado apagado)"]'::jsonb) FROM jsonb_object_keys(a.changes) key), '{}')
   WHERE entity = 'customer' AND entity_id = p_customer::text;
  PERFORM set_config('app.audit_erase', 'off', true);
END $$;
