import { pool } from '../../db/pool.js';
import { notFound } from '../../lib/errors.js';
import { createValidator, isValidCnpj } from '../../lib/validation.js';
import * as repo from './repository.js';

export const findStore = () => repo.findStore(pool);
export const listMethods = () => repo.listMethods(pool);
export const listTerms = () => repo.listTerms(pool);

export function updateStore(body) {
  const v = createValidator(body, { partial: true });
  v.text('trade_name', { required: true, max: 120 });
  v.text('legal_name', { max: 200 });
  const cnpj = v.text('cnpj', { max: 20 })?.replace(/[\s.\-/]/g, '').toUpperCase();
  if (cnpj && !isValidCnpj(cnpj)) v.error('cnpj', 'CNPJ inválido');
  else if (cnpj) v.data.cnpj = cnpj;
  v.text('receipt_footer', { max: 500 });
  v.option('receipt_format', ['80mm', 'a4']);
  return repo.updateStore(pool, v.finish());
}

export const listBranches = () => repo.listBranches(pool);

function validateBranch(body, { partial }) {
  const v = createValidator(body, { partial });
  v.text('name', { required: true, max: 80 });
  v.text('address', { max: 300 });
  for (const c of ['phone', 'whatsapp']) v.text(c, { max: 30 });
  return v.finish();
}

export const createBranch = (body) => repo.createBranch(pool, validateBranch(body, { partial: false }));

export async function updateBranch(id, body) {
  const branch = await repo.updateBranch(pool, id, validateBranch(body, { partial: true }));
  if (!branch) throw notFound('Loja não encontrada');
  return branch;
}

export async function updateMethod(code, body) {
  const v = createValidator(body, { partial: true });
  v.text('name', { required: true, max: 60 });
  v.decimal('fee_percent', { required: true, min: 0, max: 100, places: 2 });
  v.boolean('active', { required: true });
  const method = await repo.updateMethod(pool, code, v.finish());
  if (!method) throw notFound('Forma de pagamento não encontrada');
  return method;
}
