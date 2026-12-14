-- Dados de exemplo para desenvolvimento. Nunca rode em produção.
-- Uso: docker exec -i rvendas-dev-db-1 psql -U rvendas -d rvendas -v ON_ERROR_STOP=1 < scripts/popular.sql
BEGIN;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM produtos) THEN RAISE EXCEPTION 'Já há produtos: o banco não está vazio'; END IF;
  IF NOT EXISTS (SELECT 1 FROM usuarios) THEN RAISE EXCEPTION 'Crie um admin antes (npm run criar-admin)'; END IF;
END $$;

UPDATE loja SET nome_fantasia = 'Loja Exemplo', razao_social = 'Loja Exemplo Materiais de Construção Ltda', cnpj = '62776861907976',
  endereco = 'Av. Brasil, 1500 - Centro - Campinas/SP', telefone = '1932345678', whatsapp = '19991234567',
  rodape_notinha = 'Troca em até 7 dias com a notinha. Obrigado pela preferência!';

UPDATE formas_pagamento SET taxa_percentual = CASE codigo WHEN 'debito' THEN 1.49 WHEN 'credito' THEN 3.19 ELSE 0 END;

INSERT INTO categorias (nome) VALUES
  ('Cimento e argamassa'), ('Hidráulica'), ('Elétrica'), ('Tintas'),
  ('Ferramentas'), ('Pisos e revestimentos'), ('Madeira'), ('Fixação');

INSERT INTO produtos (sku, nome, marca, categoria_id, unidade, preco, custo, estoque_reserva_balcao)
SELECT p.sku, p.nome, p.marca, c.id, p.un, p.preco, p.custo, p.reserva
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
  ) AS p(sku, nome, marca, cat, un, preco, custo, reserva)
  JOIN categorias c ON c.nome = p.cat;

-- Produto sem custo, para a tela de margem mostrar o aviso.
INSERT INTO produtos (sku, nome, unidade, preco) VALUES ('AREIA-M3', 'Areia média (m³)', 'M3', 140.00);

INSERT INTO clientes (tipo, documento, nome, nome_fantasia, email, celular, aceita_marketing, aceita_marketing_em) VALUES
  ('PF', '02858795886', 'Mariana Souza',        NULL, 'mariana.souza@example.com', '19998761234', true, now()),
  ('PF', '64769148208', 'José Carlos Pereira',  NULL, NULL,                        '19997654321', false, NULL),
  ('PF', '76602326732', 'Ana Paula Ribeiro',    NULL, 'anapaula@example.com',      '19991112233', false, NULL),
  ('PF', '39731560343', 'Ricardo Almeida',      NULL, NULL,                        '19995556677', true, now()),
  ('PF', '41691190616', 'Fernanda Lima',        NULL, 'fe.lima@example.com',       NULL,          false, NULL),
  ('PF', NULL,          'Seu Antônio (pedreiro)', NULL, NULL,                      '19993334455', false, NULL),
  ('PJ', '62807941398613', 'Construtora Horizonte Ltda', 'Horizonte Obras', 'compras@example.com', '1932221100', false, NULL),
  ('PJ', '84236376560810', 'Silva & Filhos Reformas ME', 'Silva Reformas',  NULL,                  '19992223344', false, NULL),
  ('PJ', '92496756310204', 'Condomínio Jardim das Flores', NULL,            'sindico@example.com', NULL,          false, NULL);

INSERT INTO clientes_enderecos (cliente_id, principal, cep, logradouro, numero, bairro, cidade, uf)
SELECT id, true, '13010000', 'Rua ' || split_part(nome, ' ', 1) || ' de Oliveira', (100 + id * 7)::text, 'Centro', 'Campinas', 'SP'
  FROM clientes;

-- Entrada inicial de estoque e uma venda por dia nos últimos 60 dias (às vezes duas).
DO $$
DECLARE
  v_usuario bigint := (SELECT min(id) FROM usuarios);
  v_pedido  bigint;
  v_quando  timestamptz;
  v_total   numeric(12,2);
  v_forma   text;
  v_prod    record;
  d int; n int;
BEGIN
  PERFORM setseed(0.42);

  INSERT INTO movimentacoes_estoque (produto_id, tipo, quantidade, motivo, usuario_id, criado_em)
  SELECT id, 'entrada', 40 + floor(random() * 160), 'Estoque inicial', v_usuario, now() - interval '61 days'
    FROM produtos;

  FOR d IN REVERSE 60..0 LOOP
    FOR n IN 1..(1 + floor(random() * 2))::int LOOP
      v_quando := date_trunc('day', now()) - d * interval '1 day' + interval '8 hours' + random() * interval '9 hours';
      CONTINUE WHEN v_quando > now();

      INSERT INTO pedidos (cliente_id, usuario_id, criado_em)
      VALUES (CASE WHEN random() < 0.6 THEN (SELECT id FROM clientes ORDER BY random() LIMIT 1) END, v_usuario, v_quando)
      RETURNING id INTO v_pedido;

      FOR v_prod IN SELECT id, preco, custo FROM produtos ORDER BY random() LIMIT (1 + floor(random() * 4))::int LOOP
        INSERT INTO pedido_itens (pedido_id, produto_id, quantidade, preco_unitario, custo_unitario, total)
        SELECT v_pedido, v_prod.id, q, v_prod.preco, v_prod.custo, round(q * v_prod.preco, 2)
          FROM (SELECT (1 + floor(random() * 5))::numeric AS q) s;
        INSERT INTO movimentacoes_estoque (produto_id, tipo, quantidade, usuario_id, pedido_id, criado_em)
        SELECT produto_id, 'venda', -quantidade, v_usuario, v_pedido, v_quando
          FROM pedido_itens WHERE pedido_id = v_pedido AND produto_id = v_prod.id;
      END LOOP;

      SELECT sum(total) INTO v_total FROM pedido_itens WHERE pedido_id = v_pedido;
      v_forma := (ARRAY['dinheiro', 'pix', 'pix', 'debito', 'credito'])[1 + floor(random() * 5)::int];
      INSERT INTO pedido_pagamentos (pedido_id, forma, valor, taxa_percentual)
      SELECT v_pedido, v_forma, v_total, taxa_percentual FROM formas_pagamento WHERE codigo = v_forma;

      UPDATE pedidos SET subtotal = v_total, total = v_total, status = 'finalizado', finalizado_em = v_quando
       WHERE id = v_pedido;
    END LOOP;
  END LOOP;
END $$;

COMMIT;

SELECT (SELECT count(*) FROM produtos) AS produtos, (SELECT count(*) FROM clientes) AS clientes,
       (SELECT count(*) FROM pedidos WHERE status = 'finalizado') AS vendas,
       (SELECT sum(total) FROM pedidos WHERE status = 'finalizado') AS faturamento;
