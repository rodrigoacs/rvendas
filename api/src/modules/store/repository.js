import { insert, updateById } from '../../db/sql.js';

const STORE_COLUMNS = ['trade_name', 'legal_name', 'cnpj', 'receipt_footer', 'receipt_format'];
const BRANCH_COLUMNS = ['name', 'address', 'phone', 'whatsapp'];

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

export async function listTerms(db) {
  return (await db.query('SELECT * FROM price_terms ORDER BY position')).rows;
}

export async function listMethods(db) {
  return (await db.query('SELECT * FROM payment_methods ORDER BY code')).rows;
}

export async function updateMethod(db, code, data) {
  const names = Object.keys(data).filter((c) => ['name', 'fee_percent', 'active'].includes(c));
  const { rows } = await db.query(
    `UPDATE payment_methods SET ${names.map((c, i) => `${c} = $${i + 2}`).join(', ') || 'code = code'}
      WHERE code = $1 RETURNING *`,
    [code, ...names.map((c) => data[c])],
  );
  return rows[0];
}
