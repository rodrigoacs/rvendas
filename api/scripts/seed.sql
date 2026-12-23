-- Dados de exemplo para desenvolvimento. Nunca rode em produção.
-- Uso: docker exec -i rvendas-dev-db-1 psql -U rvendas -d rvendas -v ON_ERROR_STOP=1 < scripts/seed.sql
BEGIN;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM products) THEN RAISE EXCEPTION 'Já há produtos: o banco não está vazio'; END IF;
  IF NOT EXISTS (SELECT 1 FROM users) THEN RAISE EXCEPTION 'Crie um admin antes (node --env-file=.env scripts/create-admin.js)'; END IF;
END $$;

UPDATE store SET trade_name = 'Loja Exemplo', legal_name = 'Loja Exemplo Materiais de Construção Ltda', cnpj = '62776861907976',
  receipt_footer = 'Troca em até 7 dias com a notinha. Obrigado pela preferência!';

-- Três frentes de loja; a primeira já existe (a migration a cria) e fica com os usuários.
UPDATE branches SET name = 'Centro', address = 'Av. Brasil, 1500 - Centro - Campinas/SP', phone = '1932345678', whatsapp = '19991234567'
 WHERE id = first_branch();
INSERT INTO branches (name, address, phone) VALUES
  ('Taquaral', 'Av. Heitor Penteado, 820 - Taquaral - Campinas/SP', '1932346789'),
  ('Barão Geraldo', 'Av. Santa Isabel, 300 - Barão Geraldo - Campinas/SP', '1932347890');

UPDATE branch_payment_methods SET fee_percent = CASE method WHEN 'debit' THEN 1.49 WHEN 'credit' THEN 3.19 ELSE 0 END;

INSERT INTO categories (name) VALUES
  ('Cimento e argamassa'), ('Hidráulica'), ('Elétrica'), ('Tintas'),
  ('Ferramentas'), ('Pisos e revestimentos'), ('Madeira'), ('Fixação');

INSERT INTO products (sku, name, brand, category_id, unit, price, cost, counter_reserve)
SELECT p.sku, p.name, p.brand, c.id, p.unit, p.price, p.cost, p.reserve
  FROM (VALUES
    ('CIM-50',   'Cimento CP II 50kg',              'Votoran',   'Cimento e argamassa',   'SC',  38.90,  29.50, 10),
    ('ARG-AC1',  'Argamassa AC-I 20kg',             'Quartzolit','Cimento e argamassa',   'SC',  18.50,  12.10, 5),
    ('ARG-AC3',  'Argamassa AC-III 20kg',           'Quartzolit','Cimento e argamassa',   'SC',  42.00,  30.80, 0),
    ('CAL-20',   'Cal hidratada 20kg',              'Itaú',      'Cimento e argamassa',   'SC',  16.90,  11.00, 0),
    ('REJ-1',    'Rejunte flexível 1kg cinza',      'Quartzolit','Cimento e argamassa',   'UN',  12.40,   7.20, 0),
    ('TUB-25',   'Tubo PVC soldável 25mm 6m',       'Tigre',     'Hidráulica',            'BR',  27.90,  18.60, 0),
    ('TUB-100',  'Tubo esgoto 100mm 6m',            'Tigre',     'Hidráulica',            'BR',  89.00,  61.00, 0),
    ('JOE-25',   'Joelho 90° soldável 25mm',        'Tigre',     'Hidráulica',            'UN',   1.90,   0.85, 0),
    ('REG-34',   'Registro de gaveta 3/4',          'Deca',      'Hidráulica',            'UN',  64.90,  41.00, 0),
    ('CXA-1000', 'Caixa d''água 1000L',             'Fortlev',   'Hidráulica',            'UN', 489.00, 360.00, 1),
    ('FIO-25',   'Cabo flexível 2,5mm rolo 100m',   'Sil',       'Elétrica',              'RL', 229.00, 168.00, 0),
    ('FIO-4',    'Cabo flexível 4mm (metro)',       'Sil',       'Elétrica',              'M',    5.80,   3.60, 0),
    ('DIS-20',   'Disjuntor bipolar 20A',           'Steck',     'Elétrica',              'UN',  39.90,  24.00, 0),
    ('TOM-10',   'Tomada 10A com placa',            'Tramontina','Elétrica',              'UN',  14.90,   8.10, 0),
    ('LAM-9',    'Lâmpada LED 9W',                  'Philips',   'Elétrica',              'UN',   9.90,   5.20, 0),
    ('TIN-18B',  'Tinta acrílica branco 18L',       'Suvinil',   'Tintas',                'GL', 389.00, 270.00, 0),
    ('TIN-36P',  'Tinta acrílica palha 3,6L',       'Coral',     'Tintas',                'GL',  98.00,  66.00, 0),
    ('MAS-18',   'Massa corrida 18L',               'Coral',     'Tintas',                'GL',  79.90,  52.00, 0),
    ('ROL-23',   'Rolo de lã 23cm',                 'Atlas',     'Tintas',                'UN',  29.90,  16.50, 0),
    ('MAR-1',    'Martelo unha 27mm',               'Tramontina','Ferramentas',           'UN',  45.90,  28.00, 0),
    ('TRE-8',    'Trena 8m',                        'Stanley',   'Ferramentas',           'UN',  54.90,  33.00, 0),
    ('COL-PED',  'Colher de pedreiro 8"',           'Tramontina','Ferramentas',           'UN',  32.00,  18.90, 0),
    ('FUR-650',  'Furadeira de impacto 650W',       'Bosch',     'Ferramentas',           'UN', 349.00, 248.00, 0),
    ('PIS-6060', 'Porcelanato 60x60 acetinado',     'Portinari', 'Pisos e revestimentos', 'M2',  69.90,  44.00, 0),
    ('PIS-CER',  'Piso cerâmico 45x45',             'Eliane',    'Pisos e revestimentos', 'M2',  32.90,  20.50, 0),
    ('REV-3060', 'Revestimento 30x60 branco',       'Eliane',    'Pisos e revestimentos', 'M2',  45.00,  28.70, 0),
    ('MAD-SAR',  'Sarrafo pinus 2,5x5cm 3m',        NULL,        'Madeira',               'UN',  11.50,   6.80, 0),
    ('MAD-TAB',  'Tábua pinus 30cm 3m',             NULL,        'Madeira',               'UN',  48.00,  31.00, 0),
    ('COMP-18',  'Compensado 18mm 1,60x2,20',       NULL,        'Madeira',               'UN', 189.00, 132.00, 0),
    ('PAR-6',    'Parafuso com bucha 6mm (cento)',  'Vonder',    'Fixação',               'CT',  22.90,  12.40, 0),
    ('PRE-18',   'Prego 18x27 (kg)',                'Gerdau',    'Fixação',               'KG',  19.90,  12.00, 0),
    ('SIL-280',  'Silicone incolor 280g',           'Tekbond',   'Fixação',               'UN',  18.90,  10.30, 0)
  ) AS p(sku, name, brand, cat, unit, price, cost, reserve)
  JOIN categories c ON c.name = p.cat;

-- Produto sem custo, para a tela de margem mostrar o aviso.
INSERT INTO products (sku, name, unit, price) VALUES ('AREIA-M3', 'Areia média (m³)', 'M3', 140.00);

INSERT INTO customers (type, document, name, trade_name, email, mobile, marketing_opt_in, marketing_opt_in_at) VALUES
  ('PF', '02858795886', 'Mariana Souza',        NULL, 'mariana.souza@example.com', '19998761234', true, now()),
  ('PF', '64769148208', 'José Carlos Pereira',  NULL, NULL,                        '19997654321', false, NULL),
  ('PF', '76602326732', 'Ana Paula Ribeiro',    NULL, 'anapaula@example.com',      '19991112233', false, NULL),
  ('PF', '39731560343', 'Ricardo Almeida',      NULL, NULL,                        '19995556677', true, now()),
  ('PF', '41691190616', 'Fernanda Lima',        NULL, 'fe.lima@example.com',       NULL,          false, NULL),
  ('PF', NULL,          'Seu Antônio (pedreiro)', NULL, NULL,                      '19993334455', false, NULL),
  ('PJ', '62807941398613', 'Construtora Horizonte Ltda', 'Horizonte Obras', 'compras@example.com', '1932221100', false, NULL),
  ('PJ', '84236376560810', 'Silva & Filhos Reformas ME', 'Silva Reformas',  NULL,                  '19992223344', false, NULL),
  ('PJ', '92496756310204', 'Condomínio Jardim das Flores', NULL,            'sindico@example.com', NULL,          false, NULL);

INSERT INTO customer_addresses (customer_id, is_primary, postal_code, street, number, district, city, state)
SELECT id, true, '13010000', 'Rua ' || split_part(name, ' ', 1) || ' de Oliveira', (100 + id * 7)::text, 'Centro', 'Campinas', 'SP'
  FROM customers;

-- Entrada inicial de estoque e uma venda por dia nos últimos 60 dias (às vezes duas).
DO $$
DECLARE
  v_user   bigint := (SELECT min(id) FROM users);
  v_order  bigint;
  v_when   timestamptz;
  v_total   numeric(12,2);
  v_method text;
  v_prod   record;
  d int; n int;
BEGIN
  PERFORM setseed(0.42);

  INSERT INTO stock_movements (product_id, type, quantity, reason, user_id, created_at)
  SELECT id, 'in', 40 + floor(random() * 160), 'Estoque inicial', v_user, now() - interval '61 days'
    FROM products;

  FOR d IN REVERSE 60..0 LOOP
    FOR n IN 1..(1 + floor(random() * 2))::int LOOP
      v_when := date_trunc('day', now()) - d * interval '1 day' + interval '8 hours' + random() * interval '9 hours';
      CONTINUE WHEN v_when > now();

      INSERT INTO orders (customer_id, user_id, created_at)
      VALUES (CASE WHEN random() < 0.6 THEN (SELECT id FROM customers ORDER BY random() LIMIT 1) END, v_user, v_when)
      RETURNING id INTO v_order;

      FOR v_prod IN SELECT id, price, cost FROM products ORDER BY random() LIMIT (1 + floor(random() * 4))::int LOOP
        INSERT INTO order_items (order_id, product_id, quantity, unit_price, unit_cost, total)
        SELECT v_order, v_prod.id, q, v_prod.price, v_prod.cost, round(q * v_prod.price, 2)
          FROM (SELECT (1 + floor(random() * 5))::numeric AS q) s;
        INSERT INTO stock_movements (product_id, type, quantity, user_id, order_id, created_at)
        SELECT product_id, 'sale', -quantity, v_user, v_order, v_when
          FROM order_items WHERE order_id = v_order AND product_id = v_prod.id;
      END LOOP;

      SELECT sum(total) INTO v_total FROM order_items WHERE order_id = v_order;
      v_method := (ARRAY['cash', 'pix', 'pix', 'debit', 'credit'])[1 + floor(random() * 5)::int];
      INSERT INTO order_payments (order_id, method, amount, fee_percent)
      SELECT v_order, v_method, v_total, fee_percent FROM branch_payment_methods
       WHERE method = v_method AND branch_id = first_branch();

      UPDATE orders SET subtotal = v_total, total = v_total, status = 'completed', completed_at = v_when
       WHERE id = v_order;
    END LOOP;
  END LOOP;
END $$;

COMMIT;

SELECT (SELECT count(*) FROM products) AS products, (SELECT count(*) FROM customers) AS customers,
       (SELECT count(*) FROM orders WHERE status = 'completed') AS sales,
       (SELECT sum(total) FROM orders WHERE status = 'completed') AS revenue;
