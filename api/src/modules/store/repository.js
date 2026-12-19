import { insert, updateById } from '../../db/sql.js';

const STORE_COLUMNS = ['trade_name', 'legal_name', 'cnpj', 'receipt_footer', 'receipt_format', 'logo', 'brand_color', 'accent_color', 'auto_print'];
const BRANCH_COLUMNS = ['name', 'address', 'phone', 'whatsapp', 'legal_name', 'cnpj', 'receipt_footer', 'receipt_format'];

export async function findStore(db) {
  return (await db.query('SELECT * FROM store')).rows[0];
}

export async function updateStore(db, data) {
  const names = Object.keys(data).filter((c) => STORE_COLUMNS.includes(c));
  if (!names.length) return findStore(db);
  const { rows } = await db.query(
    `UPDATE store SET ${names.map((c, i) => `${c} = $${i + 1}`).join(', ')} RETURNING *`,
    names.map((c) => data[c]),
  );
  return rows[0];
}

export async function listBranches(db) {
  return (await db.query('SELECT * FROM branches ORDER BY name')).rows;
}

export const createBranch = (db, data) => insert(db, 'branches', data, BRANCH_COLUMNS);
export const updateBranch = (db, id, data) => updateById(db, 'branches', id, data, BRANCH_COLUMNS);

// Sem `branchId`: o cadastro da empresa. Com ele: cada item com `active` (e a taxa, na forma de
// pagamento) daquela loja.
export async function listTerms(db, branchId = null) {
  const { rows } = await db.query(
    `SELECT t.*, bt.active FROM price_terms t
       LEFT JOIN branch_price_terms bt ON bt.term = t.code AND bt.branch_id = $1
      ORDER BY t.position, t.name`,
    [branchId],
  );
  return branchId ? rows : rows.map(({ active, ...t }) => t);
}

export async function listMethods(db, branchId = null) {
  const { rows } = await db.query(
    `SELECT m.*, bm.active, bm.fee_percent FROM payment_methods m
       LEFT JOIN branch_payment_methods bm ON bm.method = m.code AND bm.branch_id = $1
      ORDER BY m.position, m.name`,
    [branchId],
  );
  return branchId ? rows : rows.map(({ active, fee_percent, ...m }) => m);
}

/** Código novo a partir do nome ("Cartão 18x" → cartao_18x), sem repetir os que já existem. */
async function newCode(db, table, name) {
  const base = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'item';
  const { rows } = await db.query(`SELECT code FROM ${table} WHERE code = $1 OR code LIKE $1 || '\\_%'`, [base]);
  const taken = new Set(rows.map((r) => r.code));
  let code = base;
  for (let n = 2; taken.has(code); n++) code = `${base}_${n}`;
  return code;
}

/** Cadastra na empresa e liga em todas as lojas (cada loja desliga o que não usa). */
export async function createTerm(db, { name, admin_only }) {
  const code = await newCode(db, 'price_terms', name);
  await db.query(
    `INSERT INTO price_terms (code, name, admin_only, position)
     VALUES ($1, $2, $3, (SELECT coalesce(max(position), 0) + 1 FROM price_terms))`,
    [code, name, admin_only ?? false],
  );
  await db.query('INSERT INTO branch_price_terms (branch_id, term) SELECT id, $1 FROM branches', [code]);
  return code;
}

export async function createMethod(db, { name, requires_customer, fee_percent }) {
  const code = await newCode(db, 'payment_methods', name);
  await db.query(
    `INSERT INTO payment_methods (code, name, requires_customer, position)
     VALUES ($1, $2, $3, (SELECT coalesce(max(position), 0) + 1 FROM payment_methods))`,
    [code, name, requires_customer ?? false],
  );
  await db.query(
    'INSERT INTO branch_payment_methods (branch_id, method, fee_percent) SELECT id, $1, $2 FROM branches',
    [code, fee_percent ?? 0],
  );
  return code;
}

/** Atualiza só as colunas de `allowed` presentes em `data`; devolve a linha ou undefined. */
async function updateWhere(db, table, where, keys, data, allowed) {
  const names = Object.keys(data).filter((c) => allowed.includes(c));
  if (!names.length) return (await db.query(`SELECT * FROM ${table} WHERE ${where}`, keys)).rows[0];
  const { rows } = await db.query(
    `UPDATE ${table} SET ${names.map((c, i) => `${c} = $${i + keys.length + 1}`).join(', ')} WHERE ${where} RETURNING *`,
    [...keys, ...names.map((c) => data[c])],
  );
  return rows[0];
}

export const updateTerm = (db, code, data) => updateWhere(db, 'price_terms', 'code = $1', [code], data, ['name', 'admin_only']);
export const updateMethod = (db, code, data) =>
  updateWhere(db, 'payment_methods', 'code = $1', [code], data, ['name', 'requires_customer']);
export const updateBranchTerm = (db, branchId, code, data) =>
  updateWhere(db, 'branch_price_terms', 'branch_id = $1 AND term = $2', [branchId, code], data, ['active']);
export const updateBranchMethod = (db, branchId, code, data) =>
  updateWhere(db, 'branch_payment_methods', 'branch_id = $1 AND method = $2', [branchId, code], data, ['active', 'fee_percent']);

/** Loja nova começa com todas as formas e condições ligadas (taxa zero). */
export async function seedBranch(db, branchId) {
  await db.query('INSERT INTO branch_price_terms (branch_id, term) SELECT $1, code FROM price_terms', [branchId]);
  await db.query('INSERT INTO branch_payment_methods (branch_id, method) SELECT $1, code FROM payment_methods', [branchId]);
}

/**
 * Exclui de vez uma forma de pagamento ou condição que nenhuma venda usou. Usada em venda não sai
 * (a venda antiga perderia a forma ou a condição): devolve { used: nº de vendas } e não mexe em nada.
 * A condição leva junto os preços dos produtos nela.
 */
async function deleteUnused(db, { usage, tables, code }) {
  const { rows } = await db.query(usage, [code]);
  if (rows[0].used) return { used: rows[0].used };
  for (const [table, column] of tables) await db.query(`DELETE FROM ${table} WHERE ${column} = $1`, [code]);
  return { deleted: true };
}

export const deleteMethod = (db, code) =>
  deleteUnused(db, {
    code,
    usage: `SELECT (SELECT count(DISTINCT order_id) FROM order_payments WHERE method = $1)
                 + (SELECT count(*) FROM signed_note_payments WHERE method = $1) AS used`,
    tables: [['branch_payment_methods', 'method'], ['payment_methods', 'code']],
  });

export const deleteTerm = (db, code) =>
  deleteUnused(db, {
    code,
    usage: 'SELECT count(DISTINCT order_id) AS used FROM order_items WHERE price_term = $1',
    tables: [['product_prices', 'price_term'], ['branch_price_terms', 'term'], ['price_terms', 'code']],
  });

/** Grava a ordem das formas de pagamento: `codes` na ordem nova, todas as formas da empresa. */
export async function reorderMethods(db, codes) {
  await db.query('UPDATE payment_methods m SET position = o.n FROM unnest($1::text[]) WITH ORDINALITY o(code, n) WHERE o.code = m.code', [codes]);
}
