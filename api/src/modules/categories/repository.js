import { insert, updateById } from '../../db/sql.js';

export async function list(db) {
  const { rows } = await db.query(
    `SELECT c.id, c.name, count(p.id) FILTER (WHERE p.active) AS products
       FROM categories c LEFT JOIN products p ON p.category_id = c.id
      GROUP BY c.id ORDER BY c.name`,
  );
  return rows;
}

export const create = (db, data) => insert(db, 'categories', data, ['name']);
export const update = (db, id, data) => updateById(db, 'categories', id, data, ['name']);

/** A FK de produtos impede apagar categoria em uso (vira 409 no tratador de erros). */
export async function remove(db, id) {
  return (await db.query('DELETE FROM categories WHERE id = $1', [id])).rowCount;
}
