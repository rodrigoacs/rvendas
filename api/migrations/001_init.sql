-- rvendas.com: schema inicial do núcleo interno (v1).
-- Cobre todas as fases da docs/SPEC.md. Cada fase implementa a API sobre estas tabelas.

CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS unaccent;

-- Normaliza texto para busca: minúsculas e sem acento ("Cimento CP-II" = "cimento cp-ii").
-- unaccent() não é IMMUTABLE, então a função fixa o dicionário para poder ser usada em índice.
CREATE FUNCTION normalizar_busca(texto text) RETURNS text
  LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT
  AS $$ SELECT lower(public.unaccent('public.unaccent'::regdictionary, texto)) $$;

CREATE FUNCTION definir_atualizado_em() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  NEW.atualizado_em := now();
  RETURN NEW;
END $$;

-- ---------------------------------------------------------------------------------------------
-- Usuários e sessões
-- ---------------------------------------------------------------------------------------------

CREATE TABLE usuarios (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  nome          text NOT NULL CHECK (btrim(nome) <> ''),
  email         text NOT NULL UNIQUE CHECK (email = lower(email) AND email LIKE '%_@_%'),
  senha_hash    text NOT NULL,
  papel         text NOT NULL CHECK (papel IN ('admin', 'operador')),
  ativo         boolean NOT NULL DEFAULT true,
  criado_em     timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER usuarios_atualizado_em BEFORE UPDATE ON usuarios
  FOR EACH ROW EXECUTE FUNCTION definir_atualizado_em();

-- Guarda o sha256 do token, nunca o token: um vazamento do banco não entrega sessões válidas.
CREATE TABLE sessoes (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  usuario_id bigint NOT NULL REFERENCES usuarios (id) ON DELETE CASCADE,
  token_hash bytea NOT NULL UNIQUE,
  ip         text,
  user_agent text,
  criado_em  timestamptz NOT NULL DEFAULT now(),
  expira_em  timestamptz NOT NULL
);
CREATE INDEX sessoes_expira_em ON sessoes (expira_em);
CREATE INDEX sessoes_usuario ON sessoes (usuario_id);

-- ---------------------------------------------------------------------------------------------
-- Catálogo
-- ---------------------------------------------------------------------------------------------

CREATE TABLE categorias (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  nome          text NOT NULL CHECK (btrim(nome) <> ''),
  criado_em     timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
-- Nome único sem diferenciar maiúsculas nem acento.
CREATE UNIQUE INDEX categorias_nome_unico ON categorias (normalizar_busca(nome));
CREATE TRIGGER categorias_atualizado_em BEFORE UPDATE ON categorias
  FOR EACH ROW EXECUTE FUNCTION definir_atualizado_em();

CREATE TABLE produtos (
  id                     bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  sku                    text NOT NULL UNIQUE CHECK (btrim(sku) <> ''),
  ean                    text UNIQUE CHECK (ean ~ '^[0-9]{8,14}$'),
  legado_codigo          text UNIQUE,
  nome                   text NOT NULL CHECK (btrim(nome) <> ''),
  descricao              text,
  marca                  text,
  categoria_id           bigint REFERENCES categorias (id),
  -- UN, PC, M, M2, M3, KG, L, SC, CX, RL, BR, MIL...
  unidade                text NOT NULL DEFAULT 'UN' CHECK (unidade ~ '^[A-Z0-9]{1,6}$'),
  ncm                    text CHECK (ncm ~ '^[0-9]{8}$'),
  preco                  numeric(12,2) CHECK (preco >= 0),
  custo                  numeric(12,2) CHECK (custo >= 0),
  -- Sempre com a embalagem final: é o que os marketplaces usam para cobrar frete.
  peso_kg                numeric(10,3) CHECK (peso_kg > 0),
  altura_cm              numeric(10,2) CHECK (altura_cm > 0),
  largura_cm             numeric(10,2) CHECK (largura_cm > 0),
  comprimento_cm         numeric(10,2) CHECK (comprimento_cm > 0),
  estoque_reserva_balcao numeric(12,3) NOT NULL DEFAULT 0 CHECK (estoque_reserva_balcao >= 0),
  vender_online          boolean NOT NULL DEFAULT false,
  ativo                  boolean NOT NULL DEFAULT true,
  criado_em              timestamptz NOT NULL DEFAULT now(),
  atualizado_em          timestamptz NOT NULL DEFAULT now(),
  -- A API valida antes e devolve 422 com os campos que faltam; isto é a última barreira.
  CONSTRAINT produtos_dados_online CHECK (
    NOT vender_online OR (
      preco IS NOT NULL AND peso_kg IS NOT NULL AND altura_cm IS NOT NULL
      AND largura_cm IS NOT NULL AND comprimento_cm IS NOT NULL
    )
  )
);
CREATE INDEX produtos_nome_trgm ON produtos USING gin (normalizar_busca(nome) gin_trgm_ops);
CREATE INDEX produtos_categoria ON produtos (categoria_id);
CREATE TRIGGER produtos_atualizado_em BEFORE UPDATE ON produtos
  FOR EACH ROW EXECUTE FUNCTION definir_atualizado_em();

-- ---------------------------------------------------------------------------------------------
-- Clientes
-- ---------------------------------------------------------------------------------------------

CREATE TABLE clientes (
  id                  bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tipo                text NOT NULL CHECK (tipo IN ('PF', 'PJ')),
  -- CPF: 11 dígitos. CNPJ: 12 caracteres alfanuméricos + 2 dígitos verificadores (o CNPJ
  -- alfanumérico existe desde julho de 2026; o numérico antigo continua válido).
  documento           text UNIQUE,
  nome                text NOT NULL CHECK (btrim(nome) <> ''),
  nome_fantasia       text,
  inscricao_estadual  text CHECK (inscricao_estadual ~ '^([0-9]+|ISENTO)$'),
  email               text CHECK (email = lower(email) AND email LIKE '%_@_%'),
  telefone            text CHECK (telefone ~ '^[0-9]{10,11}$'),
  celular             text CHECK (celular ~ '^[0-9]{10,11}$'),
  observacoes         text,
  aceita_marketing    boolean NOT NULL DEFAULT false,
  aceita_marketing_em timestamptz,
  legado_codigo       text UNIQUE,
  ativo               boolean NOT NULL DEFAULT true,
  anonimizado_em      timestamptz,
  criado_em           timestamptz NOT NULL DEFAULT now(),
  atualizado_em       timestamptz NOT NULL DEFAULT now(),
  CHECK (
    documento IS NULL
    OR (tipo = 'PF' AND documento ~ '^[0-9]{11}$')
    OR (tipo = 'PJ' AND documento ~ '^[0-9A-Z]{12}[0-9]{2}$')
  ),
  -- PJ exige CNPJ, a não ser que o cliente tenha sido anonimizado (LGPD).
  CHECK (tipo = 'PF' OR documento IS NOT NULL OR anonimizado_em IS NOT NULL),
  CHECK (NOT aceita_marketing OR aceita_marketing_em IS NOT NULL)
);
CREATE INDEX clientes_nome_trgm ON clientes USING gin (normalizar_busca(nome) gin_trgm_ops);
CREATE TRIGGER clientes_atualizado_em BEFORE UPDATE ON clientes
  FOR EACH ROW EXECUTE FUNCTION definir_atualizado_em();

CREATE TABLE clientes_enderecos (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  cliente_id    bigint NOT NULL REFERENCES clientes (id) ON DELETE CASCADE,
  principal     boolean NOT NULL DEFAULT false,
  cep           text CHECK (cep ~ '^[0-9]{8}$'),
  logradouro    text NOT NULL CHECK (btrim(logradouro) <> ''),
  numero        text,
  complemento   text,
  bairro        text,
  cidade        text NOT NULL CHECK (btrim(cidade) <> ''),
  uf            text NOT NULL CHECK (uf IN (
                  'AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA',
                  'PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO')),
  codigo_ibge   text CHECK (codigo_ibge ~ '^[0-9]{7}$'),
  referencia    text,
  criado_em     timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX clientes_enderecos_cliente ON clientes_enderecos (cliente_id);
CREATE UNIQUE INDEX clientes_enderecos_um_principal ON clientes_enderecos (cliente_id) WHERE principal;
CREATE TRIGGER clientes_enderecos_atualizado_em BEFORE UPDATE ON clientes_enderecos
  FOR EACH ROW EXECUTE FUNCTION definir_atualizado_em();

-- ---------------------------------------------------------------------------------------------
-- Loja e formas de pagamento
-- ---------------------------------------------------------------------------------------------

-- Uma linha só, com os dados que saem na notinha de balcão.
CREATE TABLE loja (
  id              smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  nome_fantasia   text NOT NULL,
  razao_social    text,
  cnpj            text CHECK (cnpj ~ '^[0-9A-Z]{12}[0-9]{2}$'),
  endereco        text,
  telefone        text,
  whatsapp        text,
  rodape_notinha  text,
  formato_notinha text NOT NULL DEFAULT '80mm' CHECK (formato_notinha IN ('80mm', 'a4')),
  atualizado_em   timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER loja_atualizado_em BEFORE UPDATE ON loja
  FOR EACH ROW EXECUTE FUNCTION definir_atualizado_em();
INSERT INTO loja (nome_fantasia) VALUES ('Real Material');

CREATE TABLE formas_pagamento (
  codigo          text PRIMARY KEY,
  nome            text NOT NULL,
  taxa_percentual numeric(5,2) NOT NULL DEFAULT 0 CHECK (taxa_percentual BETWEEN 0 AND 100),
  ativo           boolean NOT NULL DEFAULT true
);
INSERT INTO formas_pagamento (codigo, nome) VALUES
  ('dinheiro', 'Dinheiro'),
  ('pix', 'Pix'),
  ('debito', 'Cartão de débito'),
  ('credito', 'Cartão de crédito');

-- ---------------------------------------------------------------------------------------------
-- Pedidos (venda no balcão)
-- ---------------------------------------------------------------------------------------------

CREATE SEQUENCE pedidos_numero_seq;

CREATE TABLE pedidos (
  id                  bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  numero              bigint NOT NULL UNIQUE DEFAULT nextval('pedidos_numero_seq'),
  canal               text NOT NULL DEFAULT 'balcao' CHECK (canal IN ('balcao')),
  status              text NOT NULL DEFAULT 'aberto' CHECK (status IN ('aberto', 'finalizado', 'cancelado')),
  cliente_id          bigint REFERENCES clientes (id),
  usuario_id          bigint NOT NULL REFERENCES usuarios (id),
  subtotal            numeric(12,2) NOT NULL DEFAULT 0 CHECK (subtotal >= 0),
  desconto            numeric(12,2) NOT NULL DEFAULT 0 CHECK (desconto >= 0),
  total               numeric(12,2) NOT NULL DEFAULT 0 CHECK (total >= 0),
  observacoes         text,
  forcado             boolean NOT NULL DEFAULT false,
  motivo_forcado      text,
  criado_em           timestamptz NOT NULL DEFAULT now(),
  atualizado_em       timestamptz NOT NULL DEFAULT now(),
  finalizado_em       timestamptz,
  cancelado_em        timestamptz,
  cancelado_por       bigint REFERENCES usuarios (id),
  motivo_cancelamento text,
  CHECK (total = subtotal - desconto),
  CHECK (NOT forcado OR btrim(coalesce(motivo_forcado, '')) <> ''),
  CHECK (status <> 'finalizado' OR finalizado_em IS NOT NULL),
  CHECK (status <> 'cancelado' OR (cancelado_em IS NOT NULL AND cancelado_por IS NOT NULL))
);
ALTER SEQUENCE pedidos_numero_seq OWNED BY pedidos.numero;
CREATE INDEX pedidos_status ON pedidos (status, criado_em);
CREATE INDEX pedidos_cliente ON pedidos (cliente_id);
CREATE INDEX pedidos_finalizado_em ON pedidos (finalizado_em) WHERE status = 'finalizado';
CREATE TRIGGER pedidos_atualizado_em BEFORE UPDATE ON pedidos
  FOR EACH ROW EXECUTE FUNCTION definir_atualizado_em();

-- Pedido finalizado nunca é editado: só pode ser cancelado. Pedido cancelado não muda mais.
CREATE FUNCTION proteger_pedido() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status = 'cancelado' THEN
    RAISE EXCEPTION 'Pedido % está cancelado e não pode ser alterado', OLD.numero;
  END IF;
  IF OLD.status = 'finalizado' AND (
       NEW.status <> 'cancelado'
       OR (NEW.cliente_id, NEW.usuario_id, NEW.subtotal, NEW.desconto, NEW.total)
          IS DISTINCT FROM (OLD.cliente_id, OLD.usuario_id, OLD.subtotal, OLD.desconto, OLD.total)
     ) THEN
    RAISE EXCEPTION 'Pedido % está finalizado: para corrigir, cancele e faça outro', OLD.numero;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER pedidos_protegidos BEFORE UPDATE ON pedidos
  FOR EACH ROW EXECUTE FUNCTION proteger_pedido();

CREATE TABLE pedido_itens (
  id               bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  pedido_id        bigint NOT NULL REFERENCES pedidos (id),
  produto_id       bigint NOT NULL REFERENCES produtos (id),
  quantidade       numeric(12,3) NOT NULL CHECK (quantidade > 0),
  -- Cópias do produto no momento da venda: mudar o produto depois não altera vendas passadas.
  preco_unitario   numeric(12,2) NOT NULL CHECK (preco_unitario >= 0),
  custo_unitario   numeric(12,2) CHECK (custo_unitario >= 0),
  desconto         numeric(12,2) NOT NULL DEFAULT 0 CHECK (desconto >= 0),
  -- total = quantidade × preco_unitario − desconto (o desconto do próprio item)
  total            numeric(12,2) NOT NULL CHECK (total >= 0),
  -- Parte do desconto do pedido que cabe a este item, para a margem por item.
  desconto_rateado numeric(12,2) NOT NULL DEFAULT 0 CHECK (desconto_rateado >= 0),
  UNIQUE (pedido_id, produto_id),
  CHECK (desconto_rateado <= total)
);
CREATE INDEX pedido_itens_produto ON pedido_itens (produto_id);

CREATE TABLE pedido_pagamentos (
  id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  pedido_id       bigint NOT NULL REFERENCES pedidos (id),
  forma           text NOT NULL REFERENCES formas_pagamento (codigo),
  valor           numeric(12,2) NOT NULL CHECK (valor > 0),
  taxa_percentual numeric(5,2) NOT NULL DEFAULT 0 CHECK (taxa_percentual BETWEEN 0 AND 100),
  valor_recebido  numeric(12,2),
  troco           numeric(12,2),
  CHECK (forma = 'dinheiro' OR (valor_recebido IS NULL AND troco IS NULL)),
  CHECK (valor_recebido IS NULL OR (valor_recebido >= valor AND troco = valor_recebido - valor))
);
CREATE INDEX pedido_pagamentos_pedido ON pedido_pagamentos (pedido_id);

-- Margem de cada item, sobre as cópias gravadas no pedido. Fonte única para o detalhe do pedido
-- e para o relatório de margem. A taxa é a média das taxas dos pagamentos, ponderada pelo valor.
CREATE VIEW pedido_itens_margem AS
WITH taxas AS (
  SELECT pedido_id, sum(valor * taxa_percentual) / nullif(sum(valor), 0) AS taxa_media
    FROM pedido_pagamentos
   GROUP BY pedido_id
), base AS (
  SELECT i.id AS item_id, i.pedido_id, i.produto_id, i.quantidade,
         i.total - i.desconto_rateado                                              AS receita,
         round(i.quantidade * coalesce(i.custo_unitario, 0), 2)                    AS custo,
         round((i.total - i.desconto_rateado) * coalesce(t.taxa_media, 0) / 100, 2) AS taxa,
         i.custo_unitario IS NULL                                                  AS sem_custo
    FROM pedido_itens i
    LEFT JOIN taxas t USING (pedido_id)
)
SELECT base.*, receita - custo - taxa AS margem FROM base;

-- Itens e pagamentos só mudam enquanto o pedido está aberto.
CREATE FUNCTION exigir_pedido_aberto() RETURNS trigger
  LANGUAGE plpgsql AS $$
DECLARE
  v_status text;
BEGIN
  SELECT status INTO v_status FROM pedidos
   WHERE id = CASE WHEN TG_OP = 'DELETE' THEN OLD.pedido_id ELSE NEW.pedido_id END;
  IF v_status <> 'aberto' THEN
    RAISE EXCEPTION 'Pedido não está aberto (status %): itens e pagamentos não podem mudar', v_status;
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;
CREATE TRIGGER pedido_itens_so_aberto BEFORE INSERT OR UPDATE OR DELETE ON pedido_itens
  FOR EACH ROW EXECUTE FUNCTION exigir_pedido_aberto();
CREATE TRIGGER pedido_pagamentos_so_aberto BEFORE INSERT OR UPDATE OR DELETE ON pedido_pagamentos
  FOR EACH ROW EXECUTE FUNCTION exigir_pedido_aberto();

-- ---------------------------------------------------------------------------------------------
-- Inventário
-- ---------------------------------------------------------------------------------------------

CREATE TABLE inventarios (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  descricao     text,
  status        text NOT NULL DEFAULT 'aberto' CHECK (status IN ('aberto', 'fechado', 'cancelado')),
  aberto_por    bigint NOT NULL REFERENCES usuarios (id),
  aberto_em     timestamptz NOT NULL DEFAULT now(),
  fechado_por   bigint REFERENCES usuarios (id),
  fechado_em    timestamptz,
  cancelado_por bigint REFERENCES usuarios (id),
  cancelado_em  timestamptz,
  CHECK (status <> 'fechado' OR (fechado_por IS NOT NULL AND fechado_em IS NOT NULL)),
  CHECK (status <> 'cancelado' OR (cancelado_por IS NOT NULL AND cancelado_em IS NOT NULL))
);
-- Só um inventário aberto por vez.
CREATE UNIQUE INDEX inventarios_um_aberto ON inventarios ((true)) WHERE status = 'aberto';

-- Recontar sobrescreve: a chave é (inventario, produto).
CREATE TABLE inventario_itens (
  inventario_id bigint NOT NULL REFERENCES inventarios (id),
  produto_id    bigint NOT NULL REFERENCES produtos (id),
  quantidade    numeric(12,3) NOT NULL CHECK (quantidade >= 0),
  setor         text,
  usuario_id    bigint NOT NULL REFERENCES usuarios (id),
  contado_em    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (inventario_id, produto_id)
);

-- ---------------------------------------------------------------------------------------------
-- Importação (staging em 2 passos)
-- ---------------------------------------------------------------------------------------------

CREATE TABLE importacoes (
  id               bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  origem           text NOT NULL CHECK (origem IN ('contagem', 'produtos', 'clientes')),
  status           text NOT NULL DEFAULT 'validada' CHECK (status IN ('validada', 'aplicada')),
  arquivo_nome     text,
  codificacao      text CHECK (codificacao IN ('utf-8', 'latin1')),
  separador        text CHECK (separador IN (';', ',')),
  inventario_id    bigint REFERENCES inventarios (id),
  total_linhas     integer NOT NULL DEFAULT 0,
  linhas_ok        integer NOT NULL DEFAULT 0,
  linhas_erro      integer NOT NULL DEFAULT 0,
  linhas_ignoradas integer NOT NULL DEFAULT 0,
  usuario_id       bigint NOT NULL REFERENCES usuarios (id),
  criado_em        timestamptz NOT NULL DEFAULT now(),
  aplicado_por     bigint REFERENCES usuarios (id),
  aplicado_em      timestamptz,
  CHECK (origem <> 'contagem' OR inventario_id IS NOT NULL),
  CHECK (status <> 'aplicada' OR (aplicado_por IS NOT NULL AND aplicado_em IS NOT NULL))
);

CREATE TABLE importacao_linhas (
  id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  importacao_id   bigint NOT NULL REFERENCES importacoes (id) ON DELETE CASCADE,
  numero          integer NOT NULL,
  status          text NOT NULL CHECK (status IN ('ok', 'erro', 'ignorada')),
  dados_originais jsonb NOT NULL,
  dados           jsonb,
  erros           jsonb,
  UNIQUE (importacao_id, numero)
);
CREATE INDEX importacao_linhas_status ON importacao_linhas (importacao_id, status);

-- ---------------------------------------------------------------------------------------------
-- Estoque: movimentações são a fonte única da verdade
-- ---------------------------------------------------------------------------------------------

CREATE TABLE movimentacoes_estoque (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  produto_id    bigint NOT NULL REFERENCES produtos (id),
  tipo          text NOT NULL CHECK (tipo IN (
                  'entrada', 'saida', 'ajuste', 'inventario', 'importacao', 'venda', 'cancelamento_venda')),
  -- Positivo entra, negativo sai.
  quantidade    numeric(12,3) NOT NULL CHECK (quantidade <> 0),
  motivo        text,
  forcado       boolean NOT NULL DEFAULT false,
  usuario_id    bigint NOT NULL REFERENCES usuarios (id),
  pedido_id     bigint REFERENCES pedidos (id),
  inventario_id bigint REFERENCES inventarios (id),
  importacao_id bigint REFERENCES importacoes (id),
  criado_em     timestamptz NOT NULL DEFAULT now(),
  CHECK (tipo NOT IN ('venda', 'cancelamento_venda') OR pedido_id IS NOT NULL),
  CHECK (tipo <> 'venda' OR quantidade < 0),
  CHECK (tipo <> 'cancelamento_venda' OR quantidade > 0),
  CHECK (tipo <> 'entrada' OR quantidade > 0),
  CHECK (tipo <> 'saida' OR quantidade < 0),
  CHECK (tipo <> 'inventario' OR inventario_id IS NOT NULL),
  CHECK (tipo <> 'importacao' OR importacao_id IS NOT NULL),
  CHECK ((tipo <> 'ajuste' AND NOT forcado) OR btrim(coalesce(motivo, '')) <> '')
);
CREATE INDEX movimentacoes_produto ON movimentacoes_estoque (produto_id, criado_em);
CREATE INDEX movimentacoes_pedido ON movimentacoes_estoque (pedido_id) WHERE pedido_id IS NOT NULL;

CREATE FUNCTION bloquear_alteracao_movimentacao() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'movimentacoes_estoque é imutável: para corrigir, lance um ajuste';
END $$;
CREATE TRIGGER movimentacoes_imutaveis BEFORE UPDATE OR DELETE ON movimentacoes_estoque
  FOR EACH ROW EXECUTE FUNCTION bloquear_alteracao_movimentacao();
CREATE TRIGGER movimentacoes_sem_truncate BEFORE TRUNCATE ON movimentacoes_estoque
  FOR EACH STATEMENT EXECUTE FUNCTION bloquear_alteracao_movimentacao();

CREATE VIEW estoque_saldos AS
SELECT p.id                                                         AS produto_id,
       coalesce(sum(m.quantidade), 0)::numeric(12,3)                AS saldo,
       p.estoque_reserva_balcao                                     AS reserva_balcao,
       greatest(coalesce(sum(m.quantidade), 0) - p.estoque_reserva_balcao, 0)::numeric(12,3)
                                                                    AS disponivel_online
  FROM produtos p
  LEFT JOIN movimentacoes_estoque m ON m.produto_id = p.id
 GROUP BY p.id;
