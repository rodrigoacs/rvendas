import { createFilters, insert, queryPage } from '../../db/sql.js';

function filters({ branch_id, customer_id, status, q }) {
  const f = createFilters();
  if (branch_id) f.add('branch_id = ?', branch_id);
  if (customer_id) f.add('customer_id = ?', customer_id);
  if (status === 'open') f.add('balance > 0');
  if (status === 'paid') f.add('balance = 0');
  if (q) f.add('(customer ILIKE ? OR number::text = ?)', `%${q}%`, q);
  return f;
}

/** Notas da página e o total que falta receber em todas as notas do filtro. */
export async function list(db, query, pagination) {
  const f = filters(query);
  const page = await queryPage(db, { sql: `SELECT * FROM signed_notes ${f.where}`, params: f.params, order: 'completed_at DESC' }, pagination);
  const { rows } = await db.query(`SELECT coalesce(sum(balance), 0) AS balance FROM signed_notes ${f.where}`, f.params);
  return { ...page, balance: rows[0].balance };
}

export async function find(db, id, { lock } = {}) {
  // Trava a linha do pagamento da venda: dois recebimentos ao mesmo tempo não passam do saldo.
  if (lock) await db.query('SELECT 1 FROM order_payments WHERE id = $1 FOR UPDATE', [id]);
  return (await db.query('SELECT * FROM signed_notes WHERE id = $1', [id])).rows[0];
}

export async function payments(db, noteId) {
  const { rows } = await db.query(
    `SELECT r.id, r.amount, r.received_at, r.canceled_at, m.name AS method_name, u.name AS user_name,
            cu.name AS canceled_by_name, b.name AS branch
       FROM signed_note_payments r
       JOIN payment_methods m ON m.code = r.method
       JOIN users u ON u.id = r.user_id
       JOIN branches b ON b.id = r.branch_id
       LEFT JOIN users cu ON cu.id = r.canceled_by
      WHERE r.order_payment_id = $1
      ORDER BY r.received_at`,
    [noteId],
  );
  return rows;
}

export const insertPayment = (db, data) =>
  insert(db, 'signed_note_payments', data, ['order_payment_id', 'branch_id', 'method', 'amount', 'user_id']);

export async function cancelPayment(db, noteId, paymentId, userId) {
  const { rowCount } = await db.query(
    `UPDATE signed_note_payments SET canceled_at = now(), canceled_by = $3
      WHERE id = $2 AND order_payment_id = $1 AND canceled_at IS NULL`,
    [noteId, paymentId, userId],
  );
  return rowCount > 0;
}

/** A venda tem recebimento de nota assinada que não foi estornado? */
export async function orderHasPayments(db, orderId) {
  const { rows } = await db.query(
    `SELECT 1 FROM signed_note_payments r JOIN order_payments p ON p.id = r.order_payment_id
      WHERE p.order_id = $1 AND r.canceled_at IS NULL LIMIT 1`,
    [orderId],
  );
  return rows.length > 0;
}
