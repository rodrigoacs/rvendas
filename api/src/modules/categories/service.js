import { pool } from '../../db/pool.js';
import { notFound } from '../../lib/errors.js';
import { createValidator } from '../../lib/validation.js';
import * as repo from './repository.js';

function validate(body) {
  const v = createValidator(body);
  v.text('name', { required: true, max: 80 });
  return v.finish();
}

export const list = () => repo.list(pool);
export const create = (body) => repo.create(pool, validate(body));

export async function update(id, body) {
  const category = await repo.update(pool, id, validate(body));
  if (!category) throw notFound('Categoria não encontrada');
  return category;
}

export async function remove(id) {
  if (!(await repo.remove(pool, id))) throw notFound('Categoria não encontrada');
}
