import { createFilters, insert, queryPage, updateById } from '../../db/sql.js';

export const COLUMNS = [
  'sku', 'ean', 'legacy_code', 'name', 'description', 'brand', 'category_id', 'unit', 'ncm',
  'price', 'cost', 'weight_kg', 'height_cm', 'width_cm', 'length_cm',
  'counter_reserve', 'sell_online', 'active',
];

// shortcut: a view stock_levels soma as movimentações de todos os produtos a cada consulta;
// basta para o catálogo de uma loja (milhares de itens). Se ficar lento, troque por uma tabela de saldos.
const select = (extras = '') => `
  SELECT p.*, c.name AS category, s.stock, s.available_online${extras},
         (p.weight_kg IS NULL OR p.height_cm IS NULL OR p.width_cm IS NULL OR p.length_cm IS NULL)
           AS missing_shipping_data
    FROM products p
    LEFT JOIN categories c ON c.id = p.category_id
    JOIN stock_levels s ON s.product_id = p.id`;

export async function findById(db, id) {
  return (await db.query(`${select()} WHERE p.id = $1`, [id])).rows[0];
}

/** Busca exata por EAN ou SKU, entre os ativos. Se um bater no EAN e outro no SKU, vale o EAN. */
export async function findByCode(db, code) {
  const { rows } = await db.query(
    `${select()} WHERE (p.ean = $1 OR p.sku = $1) AND p.active ORDER BY (p.ean = $1) DESC LIMIT 1`,
    [code],
  );
  return rows[0];
}

/**
 * Filtros: q (nome sem acento, por trecho ou parecido; SKU pelo começo; EAN exato), category_id,
 * sell_online, missing_shipping_data, active (padrão: só ativos), below (estoque menor que).
 */
export function list(db, filters, pagination) {
  const f = createFilters();
  let similarity = ', 0 AS similarity';
  if (filters.q) {
    const q = f.param(filters.q);
    similarity = `, word_similarity(normalize_search(${q}), normalize_search(p.name)) AS similarity`;
    f.add(`(normalize_search(p.name) LIKE '%' || normalize_search(${q}) || '%'
            OR normalize_search(${q}) <% normalize_search(p.name)
            OR p.sku ILIKE ${q} || '%' OR p.ean = ${q})`);
  }
  if (filters.category_id) f.add('p.category_id = ?', filters.category_id);
  if (filters.sell_online !== undefined) f.add('p.sell_online = ?', filters.sell_online === 'true');
  if (filters.missing_shipping_data === 'true') {
    f.add('(p.weight_kg IS NULL OR p.height_cm IS NULL OR p.width_cm IS NULL OR p.length_cm IS NULL)');
  }
  f.add('p.active = ?', filters.active !== 'false');
  if (filters.below !== undefined) f.add('s.stock < ?', filters.below);
  return queryPage(
    db,
    { sql: `${select(similarity)} ${f.where}`, params: f.params, order: 'similarity DESC, name' },
    pagination,
  );
}

export const create = (db, data) => insert(db, 'products', data, COLUMNS);
export const update = (db, id, data) => updateById(db, 'products', id, data, COLUMNS);
