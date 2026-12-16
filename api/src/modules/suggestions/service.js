import { pool } from '../../db/pool.js';
import { notFound } from '../../lib/errors.js';
import * as repo from './repository.js';

export async function list(field) {
  if (!Object.hasOwn(repo.SOURCES, field)) throw notFound('Campo sem sugestões');
  return repo.list(pool, field);
}
