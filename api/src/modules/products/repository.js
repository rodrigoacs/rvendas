import { createFilters, insert, queryPage, updateById } from '../../db/sql.js';

export const COLUMNS = [
  'sku', 'ean', 'legacy_code', 'name', 'description', 'brand', 'category_id', 'unit', 'ncm',
  'price', 'cost', 'weight_kg', 'height_cm', 'width_cm', 'length_cm',
  'counter_reserve', 'min_stock', 'sell_online', 'active',
];

// shortcut: a view stock_levels soma as movimentações de todos os produtos a cada consulta;
// basta para o catálogo de uma loja (milhares de itens). Se ficar lento, troque por uma tabela de saldos.
const select = (extras = '') => `
  SELECT p.*, c.name AS category, s.stock, s.available_online${extras},
         (SELECT i.file FROM product_images i WHERE i.product_id = p.id ORDER BY i.position, i.id LIMIT 1) AS image,
         (p.weight_kg IS NULL OR p.height_cm IS NULL OR p.width_cm IS NULL OR p.length_cm IS NULL)
           AS missing_shipping_data
    FROM products p
    LEFT JOIN categories c ON c.id = p.category_id
    JOIN stock_levels s ON s.product_id = p.id`;

const BELOW_MIN = 's.stock < p.min_stock';
const MISSING_COST = '(p.cost IS NULL OR p.cost = 0)';
// Nunca entrou em contagem de inventário aberto ou fechado (o cancelado não vale). NOT IN com
// subconsulta vira hash: uma passada em inventory_items, não uma por produto.
const NEVER_COUNTED = `p.id NOT IN (SELECT i.product_id FROM inventory_items i
                       JOIN inventories v ON v.id = i.inventory_id WHERE v.status <> 'canceled')`;
// Filtro de saldo: ?stock=positive|zero|negative. Valor fora da lista é ignorado.
const STOCK = { positive: 's.stock > 0', zero: 's.stock = 0', negative: 's.stock < 0' };

// Preços por condição (fora o à vista, que é p.price): { installments_12: 41.9, ... }.
const PRICES = `, (SELECT coalesce(jsonb_object_agg(pp.price_term, pp.price), '{}')
                     FROM product_prices pp WHERE pp.product_id = p.id) AS prices`;

export async function findById(db, id) {
  return (await db.query(`${select(PRICES)} WHERE p.id = $1`, [id])).rows[0];
}

/** Busca exata por EAN ou SKU, entre os ativos. Se um bater no EAN e outro no SKU, vale o EAN. */
export async function findByCode(db, code) {
  const { rows } = await db.query(
    `${select(PRICES)} WHERE (p.ean = $1 OR p.sku = $1) AND p.active ORDER BY (p.ean = $1) DESC LIMIT 1`,
    [code],
  );
  return rows[0];
}

/**
 * Filtros: q (nome sem acento, por trecho ou parecido; SKU pelo começo; EAN exato), category_id,
 * sell_online, missing_shipping_data, active (padrão: só ativos), below (estoque menor que),
 * below_min (estoque menor que o mínimo do produto), missing_cost (sem custo),
 * brand (nome exato), missing_brand (sem marca), missing_category (sem categoria),
 * stock (positive, zero ou negative: com estoque, sem estoque, negativo), never_counted (nunca contado),
 * name (nome exato, sem diferenciar maiúsculas: as outras marcas do mesmo produto).
 */
export function list(db, filters, pagination) {
  const f = createFilters();
  let similarity = ', 0 AS similarity';
  if (filters.q) {
    const q = f.param(filters.q);
    similarity = `, word_similarity(normalize_search(${q}), normalize_search(p.name)) AS similarity`;
    // Cada palavra em qualquer ordem: "tinta branca" acha "TINTA ACRILICA BRANCA".
    const words = filters.q.trim().split(/\s+/).map((w) => `normalize_search(p.name) LIKE '%' || normalize_search(${f.param(w)}) || '%'`);
    f.add(`((${words.join(' AND ')})
            OR normalize_search(${q}) <% normalize_search(p.name)
            OR p.sku ILIKE ${q} || '%' OR p.ean = ${q})`);
  }
  if (filters.name) f.add('lower(p.name) = lower(?)', filters.name);
  if (filters.category_id) f.add('p.category_id = ?', filters.category_id);
  if (filters.missing_category === 'true') f.add('p.category_id IS NULL');
  if (filters.brand) f.add('p.brand = ?', filters.brand);
  if (filters.missing_brand === 'true') f.add('p.brand IS NULL');
  if (filters.sell_online !== undefined) f.add('p.sell_online = ?', filters.sell_online === 'true');
  if (filters.missing_shipping_data === 'true') {
    f.add('(p.weight_kg IS NULL OR p.height_cm IS NULL OR p.width_cm IS NULL OR p.length_cm IS NULL)');
  }
  f.add('p.active = ?', filters.active !== 'false');
  if (filters.below !== undefined) f.add('s.stock < ?', filters.below);
  if (filters.below_min === 'true') f.add(BELOW_MIN);
  if (filters.missing_cost === 'true') f.add(MISSING_COST);
  if (filters.never_counted === 'true') f.add(NEVER_COUNTED);
  if (Object.hasOwn(STOCK, filters.stock)) f.add(STOCK[filters.stock]);
  return queryPage(
    db,
    { sql: `${select(similarity)} ${f.where}`, params: f.params, order: 'similarity DESC, name' },
    pagination,
  );
}

/** Contagens dos atalhos do topo da lista de produtos, entre os ativos. */
export async function counts(db) {
  const { rows } = await db.query(
    `SELECT count(*) FILTER (WHERE ${BELOW_MIN}) AS below_min,
            count(*) FILTER (WHERE ${MISSING_COST}) AS missing_cost,
            count(*) FILTER (WHERE ${STOCK.positive}) AS stock_positive,
            count(*) FILTER (WHERE ${STOCK.zero}) AS stock_zero,
            count(*) FILTER (WHERE ${STOCK.negative}) AS stock_negative,
            count(*) FILTER (WHERE ${NEVER_COUNTED}) AS never_counted,
            count(*) FILTER (WHERE p.brand IS NULL) AS missing_brand,
            count(*) FILTER (WHERE p.category_id IS NULL) AS missing_category,
            count(*) AS active
       FROM products p JOIN stock_levels s ON s.product_id = p.id
      WHERE p.active`,
  );
  return rows[0];
}

export const create = (db, data) => insert(db, 'products', data, COLUMNS);
export const update = (db, id, data) => updateById(db, 'products', id, data, COLUMNS);

/** Marcas dos produtos ativos; as grafias parecidas saem juntas (sem ligar para acento e maiúscula). */
export async function listBrands(db) {
  const { rows } = await db.query(
    `SELECT brand AS name, count(*) AS products FROM products
      WHERE active AND brand IS NOT NULL GROUP BY brand ORDER BY normalize_search(brand), brand`,
  );
  return rows;
}

/** Devolve quantos produtos mudaram de marca. Inclui os inativos, para a grafia velha não voltar com eles. */
export async function mergeBrands(db, brands, keep) {
  return (await db.query('UPDATE products SET brand = $2 WHERE brand = ANY($1::text[]) AND brand <> $2', [brands, keep])).rowCount;
}

/** Grava os preços por condição: valor null apaga o preço daquela condição. */
export async function savePrices(db, productId, prices) {
  for (const [term, price] of Object.entries(prices)) {
    await db.query(
      price === null
        ? 'DELETE FROM product_prices WHERE product_id = $1 AND price_term = $2'
        : `INSERT INTO product_prices (product_id, price_term, price) VALUES ($1, $2, $3)
           ON CONFLICT (product_id, price_term) DO UPDATE SET price = EXCLUDED.price`,
      price === null ? [productId, term] : [productId, term, price],
    );
  }
}

/**
 * Tira `sourceId` de linha porque ele passou a ser uma condição de `targetId`: a contagem do
 * inventário aberto, as fotos (depois das que ele já tem) e o saldo de estoque vão para o produto que
 * fica (o saldo por dois ajustes).
 * Vendas e movimentações antigas continuam no produto que saiu. Devolve false se a contagem não
 * pôde ir (o outro produto já tinha sido contado).
 */
export async function retireInto(db, sourceId, targetId, userId) {
  await db.query(
    `UPDATE inventory_items i SET product_id = $2 FROM inventories v
      WHERE v.id = i.inventory_id AND v.status = 'open' AND i.product_id = $1
        AND NOT EXISTS (SELECT 1 FROM inventory_items x WHERE x.inventory_id = i.inventory_id AND x.product_id = $2)`,
    [sourceId, targetId],
  );
  const { rows: left } = await db.query(
    `SELECT 1 FROM inventory_items i JOIN inventories v ON v.id = i.inventory_id
      WHERE v.status = 'open' AND i.product_id = $1`,
    [sourceId],
  );
  const { rows: [{ stock }] } = await db.query('SELECT stock FROM stock_levels WHERE product_id = $1', [sourceId]);
  if (Number(stock) !== 0) {
    const reason = 'Produto unido a outro como condição de preço';
    await db.query(
      `INSERT INTO stock_movements (product_id, type, quantity, reason, user_id)
       VALUES ($1, 'adjustment', $3, $4, $5), ($2, 'adjustment', $6, $4, $5)`,
      [sourceId, targetId, -stock, reason, userId, stock],
    );
  }
  await db.query(
    `UPDATE product_images i SET product_id = $2,
            position = i.position + (SELECT coalesce(max(position), 0) FROM product_images WHERE product_id = $2)
      WHERE i.product_id = $1
        AND NOT EXISTS (SELECT 1 FROM product_images x WHERE x.product_id = $2 AND x.source_hash = i.source_hash)`,
    [sourceId, targetId],
  );
  await db.query('UPDATE products SET legacy_code = NULL, active = false WHERE id = $1', [sourceId]);
  return !left.length;
}
