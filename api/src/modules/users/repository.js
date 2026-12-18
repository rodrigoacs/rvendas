import { createFilters, insert, queryPage, updateById } from '../../db/sql.js';

const COLUMNS = ['name', 'login', 'password_hash', 'role', 'permissions', 'active', 'branch_id'];
const PUBLIC = `id, name, login, role, permissions, active, branch_id, created_at, updated_at,
  (SELECT b.name FROM branches b WHERE b.id = users.branch_id) AS branch_name`;

/** Tira o hash da senha de tudo que sai do repositório para a API. */
const toPublic = (u) => u && Object.fromEntries(Object.entries(u).filter(([c]) => c !== 'password_hash'));

export async function findByLoginWithPassword(db, login) {
  const { rows } = await db.query(
    'SELECT u.*, b.name AS branch_name FROM users u JOIN branches b ON b.id = u.branch_id WHERE u.login = $1',
    [login],
  );
  return rows[0];
}

export async function findById(db, id) {
  return (await db.query(`SELECT ${PUBLIC} FROM users WHERE id = $1`, [id])).rows[0];
}

export function list(db, { q }, pagination) {
  const f = createFilters();
  if (q) f.add('(name ILIKE ? OR login ILIKE ?)', `%${q}%`, `%${q}%`);
  return queryPage(db, { sql: `SELECT ${PUBLIC} FROM users ${f.where}`, params: f.params, order: 'name' }, pagination);
}

export async function create(db, data) {
  return toPublic(await insert(db, 'users', data, COLUMNS));
}

export async function update(db, id, data) {
  return toPublic(await updateById(db, 'users', id, data, COLUMNS));
}
