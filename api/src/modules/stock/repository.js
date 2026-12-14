import { createFilters, queryPage } from '../../db/sql.js';

/**
 * Trava as linhas dos produtos (FOR UPDATE, em ordem de id para duas transações com os mesmos
 * produtos não se travarem uma à outra) e devolve um Map id → { id, sku, name, stock }.
 * Usar dentro de inTransaction, antes de conferir estoque e lançar movimentação.
 */
export async function lockWithStock(db, ids) {
  const { rows } = await db.query(
    `SELECT p.id, p.sku, p.name, s.stock
       FROM products p JOIN stock_levels s ON s.product_id = p.id
      WHERE p.id = ANY($1::bigint[])
      ORDER BY p.id
        FOR UPDATE OF p`,
    [ids],
  );
  return new Map(rows.map((r) => [Number(r.id), r]));
}

export async function insertMovement(db, m) {
  const { rows } = await db.query(
    `INSERT INTO stock_movements
       (product_id, type, quantity, reason, forced, user_id, order_id, inventory_id, import_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING *`,
    [m.product_id, m.type, m.quantity, m.reason ?? null, m.forced ?? false, m.user_id,
      m.order_id ?? null, m.inventory_id ?? null, m.import_id ?? null],
  );
  return rows[0];
}

export function listMovements(db, { product_id, order_id }, pagination) {
  const f = createFilters();
  if (product_id) f.add('m.product_id = ?', product_id);
  if (order_id) f.add('m.order_id = ?', order_id);
  return queryPage(
    db,
    {
      sql: `SELECT m.*, p.sku, p.name AS product, u.name AS user
              FROM stock_movements m
              JOIN products p ON p.id = m.product_id
              JOIN users u ON u.id = m.user_id
            ${f.where}`,
      params: f.params,
      order: 'created_at DESC, id DESC',
    },
    pagination,
  );
}
