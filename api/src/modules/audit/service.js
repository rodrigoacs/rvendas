import { pool } from '../../db/pool.js';
import { pagedResponse, parsePagination } from '../../lib/pagination.js';
import { PERMISSIONS } from '../../lib/permissions.js';
import { createValidator } from '../../lib/validation.js';
import * as repo from './repository.js';

const permissionNames = new Map(PERMISSIONS.map((p) => [p.code, p.name]));

/** Troca códigos por nomes: "categoria: 3" vira "categoria: Tintas". Sem nome (já apagado), fica o código. */
function readable(field, value, names) {
  if (value === null) return null;
  if (field === 'permissions') return value.map((code) => permissionNames.get(code) ?? code);
  return names[field]?.get(String(value)) ?? value;
}

/**
 * Filtros: q (cadastro ou valor, antes ou depois), entity, entity_id, product_id (o cadastro dele e onde
 * ele aparece: vendas e contagens), action, field, user_id ('system' = sem usuário), operation, from, to.
 */
export async function list(query) {
  const v = createValidator(query);
  for (const name of ['q', 'entity', 'entity_id', 'field']) v.text(name, { max: 200 });
  v.id('product_id');
  if (query.user_id !== 'system') v.id('user_id');
  v.option('action', repo.ACTIONS);
  v.text('operation', { format: /^[0-9a-f-]{36}$/, formatMessage: 'Operação inválida' });
  v.date('from');
  v.date('to');
  const filters = { ...v.finish(), system: query.user_id === 'system' };
  const page = parsePagination(query);
  const { items, total } = await repo.list(pool, filters, page);
  const names = await repo.names(pool, items);
  return pagedResponse({
    total,
    items: items.map(({ changes, context, ...item }) => ({
      ...item,
      context: Object.entries(context).map(([field, value]) => ({ field, value: readable(field, value, names) })),
      changes: Object.entries(changes).map(([field, [before, after]]) => ({
        field, before: readable(field, before, names), after: readable(field, after, names),
      })),
    })),
  }, page);
}
