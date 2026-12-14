import { createFilters, queryPage } from '../../db/sql.js';

export function list(db, { status }, pagination) {
  const f = createFilters();
  if (status) f.add('i.status = ?', status);
  return queryPage(
    db,
    {
      sql: `SELECT i.*, u.name AS opened_by_name,
                   (SELECT count(*) FROM inventory_items x WHERE x.inventory_id = i.id) AS items
              FROM inventories i JOIN users u ON u.id = i.opened_by
            ${f.where}`,
      params: f.params,
      order: 'opened_at DESC',
    },
    pagination,
  );
}

export async function find(db, id, { lock } = {}) {
  const clause = { update: 'FOR UPDATE', share: 'FOR SHARE' }[lock] ?? '';
  return (await db.query(`SELECT * FROM inventories WHERE id = $1 ${clause}`, [id])).rows[0];
}

export async function findOpen(db) {
  return (await db.query(`SELECT * FROM inventories WHERE status = 'open'`)).rows[0];
}

export async function open(db, { description, userId }) {
  const { rows } = await db.query('INSERT INTO inventories (description, opened_by) VALUES ($1, $2) RETURNING *', [description, userId]);
  return rows[0];
}

/** Recontar sobrescreve a contagem anterior do produto. */
export async function count(db, { inventoryId, productId, quantity, section, userId }) {
  const { rows } = await db.query(
    `INSERT INTO inventory_items (inventory_id, product_id, quantity, section, user_id)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (inventory_id, product_id) DO UPDATE
       SET quantity = EXCLUDED.quantity, section = EXCLUDED.section,
           user_id = EXCLUDED.user_id, counted_at = now()
     RETURNING *`,
    [inventoryId, productId, quantity, section, userId],
  );
  return rows[0];
}

/** Itens contados com o estoque atual e a diferença (calculada no banco, sem erro de ponto flutuante). */
export async function preview(db, inventoryId) {
  const { rows } = await db.query(
    `SELECT it.product_id, p.sku, p.ean, p.name, p.unit, it.section, it.counted_at, u.name AS counted_by,
            it.quantity AS counted, s.stock AS current_stock, it.quantity - s.stock AS difference
       FROM inventory_items it
       JOIN products p ON p.id = it.product_id
       JOIN stock_levels s ON s.product_id = it.product_id
       JOIN users u ON u.id = it.user_id
      WHERE it.inventory_id = $1
      ORDER BY it.counted_at DESC`,
    [inventoryId],
  );
  return rows;
}

export async function countedProducts(db, inventoryId) {
  const { rows } = await db.query('SELECT product_id FROM inventory_items WHERE inventory_id = $1', [inventoryId]);
  return rows.map((r) => Number(r.product_id));
}

export async function finish(db, id, status, userId) {
  const [by, at] = status === 'closed' ? ['closed_by', 'closed_at'] : ['canceled_by', 'canceled_at'];
  const { rows } = await db.query(`UPDATE inventories SET status = $2, ${by} = $3, ${at} = now() WHERE id = $1 RETURNING *`, [id, status, userId]);
  return rows[0];
}
