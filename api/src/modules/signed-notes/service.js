import { inTransaction, pool } from '../../db/pool.js';
import { conflict, forbidden, invalidData, notFound } from '../../lib/errors.js';
import { pagedResponse, parsePagination } from '../../lib/pagination.js';
import { can, canSeeBranch, visibleBranch } from '../../lib/permissions.js';
import { createValidator } from '../../lib/validation.js';
import { listMethods } from '../store/repository.js';
import * as repo from './repository.js';

/** Notas assinadas da loja (o admin escolhe a loja). status: open (padrão), paid ou all; q: cliente ou nº da venda; customer_id. */
export async function list(query, user) {
  const v = createValidator(query);
  const status = v.option('status', ['open', 'paid', 'all'], { fallback: 'open' });
  const q = v.text('q', { max: 120 });
  const customerId = v.id('customer_id');
  v.finish();
  const page = parsePagination(query);
  const { balance, ...rows } = await repo.list(pool, { status, q, customer_id: customerId, branch_id: visibleBranch(query, user) }, page);
  return { ...pagedResponse(rows, page), balance };
}

async function findVisible(db, id, user, options) {
  const note = Number.isInteger(Number(id)) ? await repo.find(db, Number(id), options) : undefined;
  if (!note || !canSeeBranch(user, note.branch_id)) throw notFound('Nota assinada não encontrada');
  return note;
}

async function detail(db, id, user) {
  return { ...(await findVisible(db, id, user)), payments: await repo.payments(db, id) };
}

export const find = (id, user) => detail(pool, id, user);

/** Recebe parte (ou todo) o valor da nota, numa forma de pagamento ligada na loja de quem recebe. */
export async function receive(id, body, user) {
  const v = createValidator(body);
  const amount = v.decimal('amount', { required: true, greaterThan: 0, places: 2 });
  const method = v.text('method', { required: true });
  v.finish();
  return inTransaction(async (db) => {
    const note = await findVisible(db, id, user, { lock: true });
    const accepted = (await listMethods(db, user.branch_id)).filter((m) => m.active && !m.requires_customer);
    if (!accepted.some((m) => m.code === method)) throw invalidData({ method: 'Forma de pagamento não aceita para receber nota' });
    if (amount > note.balance) throw invalidData({ amount: `Maior que o que falta na nota (${note.balance.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })})` });
    await repo.insertPayment(db, { order_payment_id: note.id, branch_id: user.branch_id, method, amount, user_id: user.id });
    return detail(db, note.id, user);
  });
}

/** Estorna um recebimento lançado errado: o valor volta a faltar na nota. */
export async function cancelPayment(id, paymentId, user) {
  if (!can(user, 'cancel_sale')) throw forbidden('Você não tem permissão para estornar recebimento');
  return inTransaction(async (db) => {
    const note = await findVisible(db, id, user, { lock: true });
    if (!(await repo.cancelPayment(db, note.id, Number(paymentId) || 0, user.id))) throw conflict('Recebimento não encontrado ou já estornado');
    return detail(db, note.id, user);
  });
}
