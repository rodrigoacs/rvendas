-- As cores passam a ser as da marca RVendas, iguais em toda loja (decisão do dono em 19/12/2026):
-- sai a personalização de cor principal e de destaque. Nome fantasia e logo continuam por loja.
ALTER TABLE store
  DROP COLUMN brand_color,
  DROP COLUMN accent_color;
