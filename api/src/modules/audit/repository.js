import { createFilters, queryPage } from '../../db/sql.js';

export const ACTIONS = ['insert', 'update', 'delete'];

const LOCAL_MIDNIGHT = "::date::timestamp AT TIME ZONE 'America/Sao_Paulo'";

export function list(db, { q, entity, entity_id, product_id, action, field, user_id, system, operation, from, to }, pagination) {
  const f = createFilters();
  if (q) {
    // Os valores ficam como no banco: "1.234,50" digitado procura 1234.50.
    const value = /^[\d.]+,\d+$/.test(q) ? q.replaceAll('.', '').replace(',', '.') : q;
    f.add(`(normalize_search(a.label) LIKE '%' || normalize_search(?) || '%'
            OR normalize_search(a.changes::text) LIKE '%' || normalize_search(?) || '%')`, q, value);
  }
  if (entity) f.add('a.entity = ?', entity);
  if (entity_id) f.add('a.entity_id = ?', entity_id);
  if (product_id) f.add("((a.entity = 'product' AND a.entity_id = ?) OR a.context ->> 'product_id' = ?)", String(product_id), String(product_id));
  if (action) f.add('a.action = ?', action);
  if (field) f.add('(jsonb_exists(a.changes, ?) OR jsonb_exists(a.context, ?))', field, field);
  if (user_id) f.add('a.user_id = ?', user_id);
  if (system) f.add('a.user_id IS NULL');
  if (operation) f.add('a.operation = ?', operation);
  if (from) f.add(`a.at >= ?${LOCAL_MIDNIGHT}`, from);
  if (to) f.add(`a.at < (?::date + 1)::timestamp AT TIME ZONE 'America/Sao_Paulo'`, to);
  return queryPage(
    db,
    {
      sql: `SELECT a.*, u.name AS user FROM audit_log a LEFT JOIN users u ON u.id = a.user_id ${f.where}`,
      params: f.params,
      order: 'at DESC, id DESC',
    },
    pagination,
  );
}

// Campos que guardam o código de outro cadastro: onde está o nome.
const USER = ['users', 'id', 'name'];
const TERM = ['price_terms', 'code', 'name'];
const REFERENCES = {
  category_id: ['categories', 'id', 'name'],
  customer_id: ['customers', 'id', 'name'],
  product_id: ['products', 'id', "name || ' · ' || sku"],
  branch_id: ['branches', 'id', 'name'],
  order_id: ['orders', 'id', 'number::text'],
  method: ['payment_methods', 'code', 'name'],
  price_term: TERM,
  user_id: USER, opened_by: USER, closed_by: USER, canceled_by: USER, deleted_by: USER, created_by: USER, customer_changed_by: USER,
};

/** Nomes dos códigos que aparecem nos registros: { category_id: Map('3' → 'Tintas') }. */
export async function names(db, items) {
  const found = {};
  for (const { context, changes } of items) {
    for (const [field, values] of [...Object.entries(context).map(([k, v]) => [k, [v]]), ...Object.entries(changes)]) {
      if (!Object.hasOwn(REFERENCES, field)) continue;
      found[field] ??= new Set();
      for (const v of values) if (v !== null) found[field].add(String(v));
    }
  }
  const entries = Object.entries(found).map(async ([field, codes]) => {
    const [table, key, name] = REFERENCES[field];
    const { rows } = await db.query(`SELECT ${key}::text AS code, ${name} AS name FROM ${table} WHERE ${key}::text = ANY($1::text[])`, [[...codes]]);
    return [field, new Map(rows.map((r) => [r.code, r.name]))];
  });
  return Object.fromEntries(await Promise.all(entries));
}
