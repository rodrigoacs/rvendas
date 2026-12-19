-- Imprimir a notinha sozinha ao finalizar a venda (D4). Desligada por padrão: vale quando o
-- programa de impressão do caixa responde e o formato padrão é a térmica 80mm.
ALTER TABLE store ADD COLUMN auto_print boolean NOT NULL DEFAULT false;
