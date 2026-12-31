import { createFilters, insert, queryPage, updateById } from '../../db/sql.js';

export const COLUMNS = [
  'type', 'document', 'name', 'trade_name', 'state_registration', 'email', 'phone', 'mobile',
  'notes', 'marketing_opt_in', 'marketing_opt_in_at', 'legacy_code', 'active',
];
export const ADDRESS_COLUMNS = [
  'customer_id', 'is_primary', 'postal_code', 'street', 'number', 'complement', 'district', 'city', 'state', 'ibge_code', 'reference',
];

/** Filtros: q (nome sem acento, e-mail, ou dígitos de documento/telefone) e active (padrão: só ativos). */
export function list(db, { q, active }, pagination) {
  const f = createFilters();
  let similarity = ', 0 AS similarity';
  if (q) {
    const term = f.param(q);
    const digits = f.param(q.replace(/[\s.\-/()]/g, '').toUpperCase());
    similarity = `, word_similarity(normalize_search(${term}), normalize_search(name)) AS similarity`;
    f.add(`(normalize_search(name) LIKE '%' || normalize_search(${term}) || '%'
            OR normalize_search(${term}) <% normalize_search(name)
            OR email ILIKE ${term} || '%'
            OR (${digits} ~ '^[0-9A-Z]{3,}$' AND (document LIKE ${digits} || '%'
                OR phone LIKE '%' || ${digits} || '%' OR mobile LIKE '%' || ${digits} || '%')))`);
  }
  f.add('active = ?', active !== 'false');
  return queryPage(
    db,
    {
      sql: `SELECT id, type, document, name, trade_name, email, phone, mobile, active${similarity},
                   (SELECT to_jsonb(a) - 'customer_id' - 'created_at' - 'updated_at' FROM customer_addresses a
                     WHERE a.customer_id = customers.id AND a.is_primary) AS address
              FROM customers ${f.where}`,
      params: f.params,
      order: 'similarity DESC, name',
    },
    pagination,
  );
}

export async function find(db, id, { lock } = {}) {
  return (await db.query(`SELECT * FROM customers WHERE id = $1 ${lock ? 'FOR UPDATE' : ''}`, [id])).rows[0];
}

export async function findByDocument(db, document) {
  return (await db.query('SELECT id, name FROM customers WHERE document = $1', [document])).rows[0];
}

export const create = (db, data) => insert(db, 'customers', data, COLUMNS);
export const update = (db, id, data) => updateById(db, 'customers', id, data, COLUMNS);

export async function addresses(db, customerId) {
  const { rows } = await db.query('SELECT * FROM customer_addresses WHERE customer_id = $1 ORDER BY is_primary DESC, id', [customerId]);
  return rows;
}

export async function findAddress(db, customerId, id) {
  return (await db.query('SELECT * FROM customer_addresses WHERE customer_id = $1 AND id = $2', [customerId, id])).rows[0];
}

export const createAddress = (db, data) => insert(db, 'customer_addresses', data, ADDRESS_COLUMNS);
export const updateAddress = (db, id, data) => updateById(db, 'customer_addresses', id, data, ADDRESS_COLUMNS);

export async function removeAddress(db, id) {
  await db.query('DELETE FROM customer_addresses WHERE id = $1', [id]);
}

/** O índice único só deixa um principal: desmarca os outros antes de marcar um. */
export async function clearPrimary(db, customerId) {
  await db.query('UPDATE customer_addresses SET is_primary = false WHERE customer_id = $1 AND is_primary', [customerId]);
}

/** Se o cliente ficou sem endereço principal, o mais antigo vira o principal. */
export async function ensurePrimary(db, customerId) {
  await db.query(
    `UPDATE customer_addresses SET is_primary = true
      WHERE id = (SELECT id FROM customer_addresses WHERE customer_id = $1 ORDER BY id LIMIT 1)
        AND NOT EXISTS (SELECT 1 FROM customer_addresses WHERE customer_id = $1 AND is_primary)`,
    [customerId],
  );
}

export async function orders(db, customerId, { limit = null, withItems = false, branchId = null } = {}) {
  const items = withItems
    ? `, (SELECT json_agg(json_build_object('product', p.name, 'sku', p.sku, 'quantity', i.quantity,
                 'unit_price', i.unit_price, 'discount', i.discount, 'total', i.total) ORDER BY i.id)
            FROM order_items i JOIN products p ON p.id = i.product_id WHERE i.order_id = o.id) AS items`
    : '';
  const { rows } = await db.query(
    `SELECT o.id, o.number, o.status, o.total, o.created_at, o.completed_at${items}
       FROM orders o WHERE o.customer_id = $1 AND o.status <> 'deleted' AND ($3::bigint IS NULL OR o.branch_id = $3)
      ORDER BY o.created_at DESC LIMIT $2`,
    [customerId, limit, branchId],
  );
  return rows;
}

export async function anonymize(db, id) {
  await db.query('DELETE FROM customer_addresses WHERE customer_id = $1', [id]);
  const { rows } = await db.query(
    `UPDATE customers
        SET name = 'Cliente anonimizado #' || id, document = NULL, trade_name = NULL,
            state_registration = NULL, email = NULL, phone = NULL, mobile = NULL, notes = NULL,
            marketing_opt_in = false, marketing_opt_in_at = NULL, legacy_code = NULL,
            active = false, anonymized_at = now()
      WHERE id = $1 RETURNING *`,
    [id],
  );
  await db.query('SELECT erase_customer_audit($1)', [id]);
  return rows[0];
}
