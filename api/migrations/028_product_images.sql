-- Fotos do produto, quantas quiser; a de menor position é a capa. O arquivo fica no disco (IMAGES_DIR),
-- fora do banco: <file>.jpg e a miniatura <file>-thumb.jpg. file é sorteado, porque o endereço é
-- público (os marketplaces buscam a foto por ele). source_hash barra a mesma foto duas vezes no produto.
CREATE TABLE product_images (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  product_id  bigint NOT NULL REFERENCES products (id),
  file        uuid NOT NULL UNIQUE,
  source_hash text NOT NULL,
  position    integer NOT NULL,
  width       integer NOT NULL,
  height      integer NOT NULL,
  created_by  bigint REFERENCES users (id), -- nulo: veio da importação
  created_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT product_images_same_photo UNIQUE (product_id, source_hash)
);
CREATE INDEX product_images_product ON product_images (product_id, position);
