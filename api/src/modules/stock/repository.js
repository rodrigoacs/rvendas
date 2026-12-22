import { LOCAL_DAY, createFilters, queryPage } from '../../db/sql.js';

/**
 * Trava as linhas dos produtos (FOR UPDATE, em ordem de id para duas transações com os mesmos
 * produtos não se travarem uma à outra) e devolve um Map id → { id, sku, name, stock }.
 * Usar dentro de inTransaction, antes de conferir estoque e lançar movimentação.
 */
export async function lockWithStock(db, ids) {
  // Duas consultas de propósito: quem espera a trava só enxerga a movimentação do outro numa consulta
  // que começa depois da espera. Juntas, o saldo seria o de antes.
  await db.query('SELECT 1 FROM products WHERE id = ANY($1::bigint[]) ORDER BY id FOR UPDATE', [ids]);
  const { rows } = await db.query(
    `SELECT p.id, p.sku, p.name, s.stock
       FROM products p JOIN stock_levels s ON s.product_id = p.id
      WHERE p.id = ANY($1::bigint[])`,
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

// Lista e auditoria: cada linha traz o saldo do produto logo depois dela e a origem (venda, inventário).
export function listMovements(db, { product_id, order_id, type, user_id, from, to, q }, pagination) {
  const f = createFilters();
  if (product_id) f.add('m.product_id = ?', product_id);
  if (order_id) f.add('m.order_id = ?', order_id);
  if (type) f.add('m.type = ?', type);
  if (user_id) f.add('m.user_id = ?', user_id);
  if (from) f.add(`${LOCAL_DAY('m.created_at')} >= ?`, from);
  if (to) f.add(`${LOCAL_DAY('m.created_at')} <= ?`, to);
  const text = q?.trim();
  if (text) f.add("(normalize_search(p.name) LIKE '%' || normalize_search(?) || '%' OR p.sku = ?)", text, text);
  return queryPage(
    db,
    {
      sql: `SELECT m.*, p.sku, p.name AS product, p.unit, u.name AS user, o.number AS order_number,
                   (SELECT sum(b.quantity) FROM stock_movements b
                     WHERE b.product_id = m.product_id AND (b.created_at, b.id) <= (m.created_at, m.id)) AS balance
              FROM stock_movements m
              JOIN products p ON p.id = m.product_id
              JOIN users u ON u.id = m.user_id
              LEFT JOIN orders o ON o.id = m.order_id
            ${f.where}`,
      params: f.params,
      order: 'created_at DESC, id DESC',
    },
    pagination,
  );
}
