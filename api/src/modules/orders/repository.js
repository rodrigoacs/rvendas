import { createFilters, queryPage } from '../../db/sql.js';

// Fuso da loja: "vendas do dia 10" são as do dia 10 no horário de Brasília, não em UTC.
const LOCAL_DAY = (column) => `(${column} AT TIME ZONE 'America/Sao_Paulo')::date`;

// Valor digitado como dinheiro: "123,45", "123.45", "R$ 1.234,50". Devolve o número ou null.
function moneyValue(text) {
  const t = text.replace(/r\$|\s/gi, '');
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(t)) return Number(t.replace(/\./g, '').replace(',', '.'));
  if (/^\d+([.,]\d{1,2})?$/.test(t)) return Number(t.replace(',', '.'));
  return null;
}

// Filtros da lista de vendas, usados na lista e no resumo do rodapé.
function listFilters({ status, customer_id, user_id, branch_id, from, to, number, payment, q }) {
  const f = createFilters();
  if (branch_id) f.add('o.branch_id = ?', branch_id);
  if (status) f.add('o.status = ?', status);
  else f.add("o.status <> 'deleted'");
  if (customer_id) f.add('o.customer_id = ?', customer_id);
  if (user_id) f.add('o.user_id = ?', user_id);
  if (number) f.add('o.number = ?', number);
  if (from) f.add(`${LOCAL_DAY('o.created_at')} >= ?`, from);
  if (to) f.add(`${LOCAL_DAY('o.created_at')} <= ?`, to);
  if (payment) f.add('EXISTS (SELECT 1 FROM order_payments p WHERE p.order_id = o.id AND p.method = ?)', payment);
  // Uma busca só: nome do cliente (palavras em qualquer ordem, sem acento), número, documento e valor.
  const text = q?.trim();
  if (text) {
    const words = text.split(/\s+/).map((w) => `normalize_search(c.name) LIKE '%' || normalize_search(${f.param(w)}) || '%'`);
    const or = [`(${words.join(' AND ')})`];
    const digits = text.replace(/[\s.\-/]/g, '');
    if (/^\d+$/.test(digits)) {
      if (digits.length <= 9) or.push(`o.number = ${f.param(Number(digits))}`);
      if (digits.length >= 11) or.push(`c.document = ${f.param(digits)}`);
    }
    const value = moneyValue(text);
    if (value != null) or.push(`o.total = ${f.param(value)}`);
    f.add(`(${or.join(' OR ')})`);
  }
  return f;
}

const LIST_FROM = `FROM orders o
              LEFT JOIN customers c ON c.id = o.customer_id
              JOIN users u ON u.id = o.user_id
              JOIN branches b ON b.id = o.branch_id`;

export function list(db, filters, pagination) {
  const f = listFilters(filters);
  return queryPage(
    db,
    {
      sql: `SELECT o.id, o.number, o.status, o.total, o.created_at, o.completed_at,
                   c.name AS customer, u.name AS seller, b.name AS branch,
                   (SELECT count(*) FROM order_items i WHERE i.order_id = o.id) AS items,
                   (SELECT string_agg(DISTINCT m.name, ', ') FROM order_payments p
                      JOIN payment_methods m ON m.code = p.method WHERE p.order_id = o.id) AS payments
              ${LIST_FROM}
            ${f.where}`,
      params: f.params,
      order: 'created_at DESC',
    },
    pagination,
  );
}

/** Rodapé da lista: quantas finalizadas e quanto somam, com os mesmos filtros. */
export async function listSummary(db, filters) {
  const f = listFilters(filters);
  const { rows } = await db.query(
    `SELECT count(*) FILTER (WHERE o.status = 'completed') AS completed,
            coalesce(sum(o.total) FILTER (WHERE o.status = 'completed'), 0) AS amount
       ${LIST_FROM} ${f.where}`,
    f.params,
  );
  return rows[0];
}

export async function find(db, id, { lock } = {}) {
  const { rows } = await db.query(
    `SELECT o.*, u.name AS seller, cb.name AS canceled_by_name, ccb.name AS customer_changed_by_name,
            to_jsonb(b) AS branch
       FROM orders o
       JOIN users u ON u.id = o.user_id
       JOIN branches b ON b.id = o.branch_id
       LEFT JOIN users cb ON cb.id = o.canceled_by
       LEFT JOIN users ccb ON ccb.id = o.customer_changed_by
      WHERE o.id = $1 ${lock ? 'FOR UPDATE OF o' : ''}`,
    [id],
  );
  return rows[0];
}

/** Dados do cliente que a venda e a notinha mostram, com o endereço principal. */
export async function orderCustomer(db, customerId) {
  if (!customerId) return null;
  const { rows } = await db.query(
    `SELECT c.id, c.type, c.name, c.document, c.phone, c.mobile,
            to_jsonb(a) - 'customer_id' - 'created_at' - 'updated_at' AS address
       FROM customers c
       LEFT JOIN customer_addresses a ON a.customer_id = c.id AND a.is_primary
      WHERE c.id = $1`,
    [customerId],
  );
  return rows[0];
}

export async function items(db, orderId) {
  const { rows } = await db.query(
    `SELECT i.*, p.sku, p.ean, p.name, p.brand, p.unit, t.name AS price_term_name
       FROM order_items i
       JOIN products p ON p.id = i.product_id
       JOIN price_terms t ON t.code = i.price_term
      WHERE i.order_id = $1 ORDER BY i.id`,
    [orderId],
  );
  return rows;
}

export async function payments(db, orderId) {
  const { rows } = await db.query(
    `SELECT op.*, m.name AS method_name
       FROM order_payments op JOIN payment_methods m ON m.code = op.method
      WHERE op.order_id = $1 ORDER BY op.id`,
    [orderId],
  );
  return rows;
}

export async function itemMargins(db, orderId) {
  return (await db.query('SELECT * FROM order_item_margins WHERE order_id = $1 ORDER BY item_id', [orderId])).rows;
}

// Venda que o vendedor começou e largou sem nada: reaproveitada em vez de abrir outra.
export async function findBlankOpen(db, userId) {
  const { rows } = await db.query(
    `SELECT o.id FROM orders o
      WHERE o.user_id = $1 AND o.status = 'open' AND o.customer_id IS NULL AND o.notes IS NULL
        AND NOT EXISTS (SELECT 1 FROM order_items i WHERE i.order_id = o.id)
      ORDER BY o.id DESC LIMIT 1 FOR UPDATE`,
    [userId],
  );
  return rows[0]?.id;
}

export async function create(db, { userId, customerId, notes }) {
  const { rows } = await db.query(
    'INSERT INTO orders (user_id, customer_id, notes) VALUES ($1, $2, $3) RETURNING id',
    [userId, customerId, notes],
  );
  return rows[0].id;
}

export async function updateHeader(db, id, data) {
  const names = Object.keys(data).filter((c) => ['customer_id', 'notes'].includes(c));
  if (!names.length) return;
  await db.query(`UPDATE orders SET ${names.map((c, i) => `${c} = $${i + 2}`).join(', ')} WHERE id = $1`, [id, ...names.map((c) => data[c])]);
}

/** Troca o cliente da venda finalizada e registra quem trocou. */
export async function changeCustomer(db, id, { customerId, userId }) {
  await db.query('UPDATE orders SET customer_id = $2, customer_changed_at = now(), customer_changed_by = $3 WHERE id = $1', [id, customerId, userId]);
}

export async function saveTotals(db, id, { subtotal, discount, delivery_fee, total }) {
  await db.query('UPDATE orders SET subtotal = $2, discount = $3, delivery_fee = $4, total = $5 WHERE id = $1', [id, subtotal, discount, delivery_fee, total]);
}

export async function insertItem(db, { orderId, product, priceTerm, price, quantity, discount }) {
  await db.query(
    `INSERT INTO order_items (order_id, product_id, price_term, quantity, unit_price, list_price, unit_cost, discount, total)
     VALUES ($1, $2, $3, $4, $5, $5, $6, $7, 0)`,
    [orderId, product.id, priceTerm, quantity, price, product.cost, discount],
  );
}

export async function updateItem(db, itemId, { quantity, discount, total, allocated_discount, unit_price }) {
  await db.query(
    `UPDATE order_items
        SET quantity = coalesce($2, quantity), discount = coalesce($3, discount),
            total = coalesce($4, total), allocated_discount = coalesce($5, allocated_discount),
            unit_price = coalesce($6, unit_price)
      WHERE id = $1`,
    [itemId, quantity, discount, total, allocated_discount, unit_price],
  );
}

export async function removeItem(db, itemId) {
  await db.query('DELETE FROM order_items WHERE id = $1', [itemId]);
}

export async function insertPayment(db, orderId, p) {
  await db.query(
    `INSERT INTO order_payments (order_id, method, amount, fee_percent, amount_received, change)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [orderId, p.method, p.amount, p.fee_percent, p.amount_received ?? null, p.change ?? null],
  );
}

export async function complete(db, id, { forced, reason }) {
  await db.query(
    `UPDATE orders SET status = 'completed', completed_at = now(), forced = $2, forced_reason = $3 WHERE id = $1`,
    [id, forced, reason],
  );
}

export async function cancel(db, id, { userId, reason }) {
  await db.query(
    `UPDATE orders SET status = 'canceled', canceled_at = now(), canceled_by = $2, cancel_reason = $3 WHERE id = $1`,
    [id, userId, reason],
  );
}

export async function markDeleted(db, id, { userId, reason }) {
  await db.query(`UPDATE orders SET status = 'deleted', deleted_at = now(), deleted_by = $2, delete_reason = $3 WHERE id = $1`, [id, userId, reason]);
}

/** Pedidos finalizados no período (datas locais, inclusivas), com a margem somada de cada um. */
export async function marginByOrder(db, from, to, branchId) {
  const { rows } = await db.query(
    `SELECT o.id, o.number, o.completed_at, c.name AS customer, u.name AS seller, b.name AS branch,
            sum(m.revenue) AS revenue, sum(m.cost) AS cost, sum(m.fee) AS fee, sum(m.margin) AS margin,
            bool_or(m.missing_cost) AS missing_cost
       FROM orders o
       JOIN order_item_margins m ON m.order_id = o.id
       LEFT JOIN customers c ON c.id = o.customer_id
       JOIN users u ON u.id = o.user_id
       JOIN branches b ON b.id = o.branch_id
      WHERE o.status = 'completed' AND ${LOCAL_DAY('o.completed_at')} BETWEEN $1 AND $2
        AND ($3::bigint IS NULL OR o.branch_id = $3)
      GROUP BY o.id, c.name, u.name, b.name
      ORDER BY o.completed_at`,
    [from, to, branchId],
  );
  return rows;
}

/** Números do fechamento de caixa do dia `date` (horário da loja), de uma loja ou de todas. */
export async function cashClosing(db, date, branchId) {
  const branch = '($2::bigint IS NULL OR o.branch_id = $2)';
  const { rows } = await db.query(
    `WITH done AS (
       SELECT o.* FROM orders o
        WHERE o.status = 'completed' AND ${LOCAL_DAY('o.completed_at')} = $1 AND ${branch})
     SELECT (SELECT name FROM branches WHERE id = $2) AS branch,
       (SELECT json_build_object('orders', count(*), 'subtotal', coalesce(sum(subtotal), 0),
                                 'discount', coalesce(sum(discount), 0), 'total', coalesce(sum(total), 0)) FROM done) AS totals,
       (SELECT coalesce(json_agg(x ORDER BY x.total DESC), '[]') FROM (
          SELECT m.code, m.name, count(DISTINCT p.order_id) AS orders, sum(p.amount) AS total,
                 sum(round(p.amount * p.fee_percent / 100, 2)) AS fee,
                 sum(p.amount_received) AS received, sum(p.change) AS change
            FROM order_payments p JOIN done d ON d.id = p.order_id JOIN payment_methods m ON m.code = p.method
           GROUP BY m.code, m.name) x) AS payments,
       (SELECT coalesce(json_agg(x ORDER BY x.total DESC), '[]') FROM (
          SELECT u.name, count(*) AS orders, sum(d.total) AS total
            FROM done d JOIN users u ON u.id = d.user_id GROUP BY u.name) x) AS sellers,
       (SELECT json_build_object('orders', count(*), 'total', coalesce(sum(total), 0))
          FROM orders o WHERE o.status = 'canceled' AND ${LOCAL_DAY('o.canceled_at')} = $1 AND ${branch}) AS canceled,
       (SELECT count(*) FROM orders o WHERE o.status = 'open' AND ${branch})::int AS still_open,
       (SELECT coalesce(json_agg(x ORDER BY x.completed_at), '[]') FROM (
          SELECT d.id, d.number, d.completed_at, d.total, c.name AS customer, u.name AS seller,
                 (SELECT json_agg(json_build_object('name', m.name, 'amount', p.amount))
                    FROM order_payments p JOIN payment_methods m ON m.code = p.method WHERE p.order_id = d.id) AS payments
            FROM done d LEFT JOIN customers c ON c.id = d.customer_id JOIN users u ON u.id = d.user_id) x) AS orders,
       -- Dinheiro de nota assinada recebido no dia, neste caixa (não é venda do dia).
       (SELECT coalesce(json_agg(x ORDER BY x.total DESC), '[]') FROM (
          SELECT m.code, m.name, count(*) AS payments, sum(r.amount) AS total
            FROM signed_note_payments r JOIN payment_methods m ON m.code = r.method
           WHERE r.canceled_at IS NULL AND ${LOCAL_DAY('r.received_at')} = $1 AND ($2::bigint IS NULL OR r.branch_id = $2)
           GROUP BY m.code, m.name) x) AS note_payments`,
    [date, branchId],
  );
  return rows[0];
}
