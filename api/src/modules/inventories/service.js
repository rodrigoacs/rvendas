import { inTransaction, pool } from '../../db/pool.js';
import { conflict, notFound } from '../../lib/errors.js';
import { pagedResponse, parsePagination } from '../../lib/pagination.js';
import { createValidator } from '../../lib/validation.js';
import { insertMovement, lockWithStock } from '../stock/repository.js';
import * as repo from './repository.js';

const STATUS_LABELS = { open: 'aberto', closed: 'fechado', canceled: 'cancelado' };

async function requireOpen(db, id, lock) {
  const inventory = await repo.find(db, id, { lock });
  if (!inventory) throw notFound('Inventário não encontrado');
  if (inventory.status !== 'open') throw conflict(`O inventário está ${STATUS_LABELS[inventory.status]}`);
  return inventory;
}

export async function list(query) {
  const page = parsePagination(query);
  return pagedResponse(await repo.list(pool, query, page), page);
}

export async function detail(id) {
  const inventory = await repo.find(pool, id);
  if (!inventory) throw notFound('Inventário não encontrado');
  const items = await repo.preview(pool, id);
  return { ...inventory, items, with_difference: items.filter((i) => i.difference !== 0).length };
}

export async function open(body, user) {
  const v = createValidator(body);
  const description = v.text('description', { max: 200 });
  v.finish();
  const current = await repo.findOpen(pool);
  if (current) throw conflict(`Já existe um inventário aberto (nº ${current.id}). Feche ou cancele antes de abrir outro.`);
  return inTransaction((db) => repo.open(db, { description, userId: user.id }));
}

export async function count(id, productId, body, user) {
  const v = createValidator(body);
  v.decimal('quantity', { required: true, min: 0, places: 3, max: 999_999_999 });
  v.text('section', { max: 60 });
  const { quantity, section = null } = v.finish();
  return inTransaction(async (db) => {
    // FOR SHARE: a contagem espera um fechamento em andamento e depois vê o status novo.
    await requireOpen(db, id, 'share');
    if (!(await lockWithStock(db, [Number(productId)])).size) throw notFound('Produto não encontrado');
    return repo.count(db, { inventoryId: id, productId, quantity, section, userId: user.id });
  });
}

/** Lança uma movimentação `inventory` com a diferença de cada item contado. Não contado não muda. */
export async function close(id, user) {
  return inTransaction(async (db) => {
    await requireOpen(db, id, 'update');
    await lockWithStock(db, await repo.countedProducts(db, id));
    const adjustments = (await repo.preview(db, id)).filter((i) => i.difference !== 0);
    for (const item of adjustments) {
      await insertMovement(db, {
        product_id: item.product_id,
        type: 'inventory',
        quantity: item.difference,
        inventory_id: id,
        user_id: user.id,
      });
    }
    return { ...(await repo.finish(db, id, 'closed', user.id)), adjustments: adjustments.length };
  });
}

export async function cancel(id, user) {
  return inTransaction(async (db) => {
    await requireOpen(db, id, 'update');
    return repo.finish(db, id, 'canceled', user.id);
  });
}
