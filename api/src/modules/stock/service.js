import { inTransaction, pool } from '../../db/pool.js';
import { conflict, forbidden, notFound } from '../../lib/errors.js';
import { pagedResponse, parsePagination } from '../../lib/pagination.js';
import { createValidator } from '../../lib/validation.js';
import * as repo from './repository.js';

function validate(body, user) {
  const v = createValidator(body);
  v.id('product_id', { required: true });
  const type = v.option('type', ['in', 'out', 'adjustment'], { required: true, labels: ['entrada', 'saída', 'ajuste'] });
  // Entrada e saída vêm positivas (o sinal sai do tipo); ajuste vem com o sinal da correção.
  v.decimal('quantity', { required: true, places: 3, max: 999_999_999, ...(type === 'adjustment' ? { nonZero: true, min: -999_999_999 } : { greaterThan: 0 }) });
  v.text('reason', { max: 500 });
  v.boolean('force', { fallback: false });
  const data = v.finish();

  const admin = user.role === 'admin';
  if (data.type === 'adjustment' && !admin) throw forbidden('Só o admin lança ajuste');
  if (data.force && !admin) throw forbidden('Só o admin pode forçar estoque negativo');
  if ((data.type === 'adjustment' || data.force) && !data.reason) {
    v.error('reason', data.force ? 'Obrigatório para forçar estoque negativo' : 'Obrigatório no ajuste');
    v.finish();
  }
  return data;
}

export function requireStock(product, quantity, force) {
  const finalStock = product.stock + quantity;
  if (finalStock < 0 && !force) {
    throw conflict(`Estoque insuficiente de ${product.sku}: há ${product.stock}, saída de ${-quantity}`, {
      quantity: 'Maior que o estoque',
    });
  }
}

export async function post(body, user) {
  const data = validate(body, user);
  const quantity = data.type === 'out' ? -data.quantity : data.quantity;
  return inTransaction(async (db) => {
    const product = (await repo.lockWithStock(db, [data.product_id])).get(data.product_id);
    if (!product) throw notFound('Produto não encontrado');
    requireStock(product, quantity, data.force);
    const movement = await repo.insertMovement(db, {
      product_id: product.id,
      type: data.type,
      quantity,
      reason: data.reason,
      forced: data.force && product.stock + quantity < 0,
      user_id: user.id,
    });
    return { movement, stock: product.stock + quantity };
  });
}

export async function listMovements(query) {
  const page = parsePagination(query);
  return pagedResponse(await repo.listMovements(pool, query, page), page);
}
