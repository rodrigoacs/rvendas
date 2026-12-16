import { inTransaction, pool } from '../../db/pool.js';
import { invalidData, notFound } from '../../lib/errors.js';
import { pagedResponse, parsePagination } from '../../lib/pagination.js';
import { createValidator, isValidGtin } from '../../lib/validation.js';
import { listTerms } from '../store/repository.js';
import * as repo from './repository.js';

const ONLINE_DATA = ['price', 'weight_kg', 'height_cm', 'width_cm', 'length_cm'];

function validateProduct(body, { partial }) {
  const v = createValidator(body, { partial });
  v.text('sku', { required: true, max: 60 });
  v.digits('ean', { check: isValidGtin, checkMessage: 'EAN inválido: confira os dígitos' });
  v.text('legacy_code', { max: 60 });
  v.text('name', { required: true, max: 200 });
  v.text('description', { max: 5000 });
  v.text('brand', { max: 100 });
  v.id('category_id');
  v.text('unit', { fallback: 'UN', uppercase: true, format: /^[A-Z0-9]{1,6}$/, formatMessage: 'Use até 6 letras ou números (UN, M, KG, SC...)' });
  v.digits('ncm', { lengths: [8] });
  for (const c of ['price', 'cost']) v.decimal(c, { min: 0, places: 2, max: 9_999_999_999 });
  v.decimal('weight_kg', { greaterThan: 0, places: 3, max: 9_999_999 });
  for (const c of ['height_cm', 'width_cm', 'length_cm']) v.decimal(c, { greaterThan: 0, places: 2, max: 99_999_999 });
  v.decimal('counter_reserve', { min: 0, places: 3, max: 999_999_999 });
  v.decimal('min_stock', { min: 0, places: 3, max: 999_999_999 });
  v.boolean('sell_online');
  v.boolean('active');
  return v.finish();
}

/**
 * `prices`: { condição: preço } das condições além do à vista (que é `price`). Null apaga.
 * Os erros saem com o campo prefixado: { 'prices.debit': '...' }.
 */
async function validatePrices(prices) {
  if (prices === undefined) return undefined;
  if (prices === null || typeof prices !== 'object' || Array.isArray(prices)) {
    throw invalidData({ prices: 'Envie um objeto { condição: preço }' });
  }
  const codes = (await listTerms(pool)).map((t) => t.code).filter((c) => c !== 'cash');
  const v = createValidator(prices, { partial: true });
  for (const code of codes) v.decimal(code, { min: 0, places: 2, max: 9_999_999_999 });
  for (const key of Object.keys(prices)) if (!codes.includes(key)) v.error(key, 'Condição desconhecida');
  try {
    return v.finish();
  } catch (error) {
    throw invalidData(Object.fromEntries(Object.entries(error.fields).map(([k, m]) => [`prices.${k}`, m])));
  }
}

/** Para vender online o produto precisa de preço, peso e medidas (já somando o que mudou). */
function requireOnlineData(product) {
  if (!product.sell_online) return;
  const missing = ONLINE_DATA.filter((c) => product[c] === null || product[c] === undefined);
  if (missing.length) {
    throw invalidData(
      Object.fromEntries(missing.map((c) => [c, 'Obrigatório para vender online'])),
      'Faltam dados para vender online',
    );
  }
}

export async function list(query) {
  const page = parsePagination(query);
  return pagedResponse(await repo.list(pool, query, page), page);
}

export async function find(id) {
  const product = await repo.findById(pool, id);
  if (!product) throw notFound('Produto não encontrado');
  return product;
}

export async function findByCode(code) {
  const product = await repo.findByCode(pool, code.trim());
  if (!product) throw notFound(`Nenhum produto ativo com o código ${code}`);
  return product;
}

export async function create(body) {
  const data = validateProduct(body, { partial: false });
  const prices = await validatePrices(body?.prices);
  requireOnlineData(data);
  return inTransaction(async (db) => {
    const { id } = await repo.create(db, data);
    if (prices) await repo.savePrices(db, id, prices);
    return repo.findById(db, id);
  });
}

export async function update(id, body) {
  const data = validateProduct(body, { partial: true });
  const prices = await validatePrices(body?.prices);
  requireOnlineData({ ...(await find(id)), ...data });
  return inTransaction(async (db) => {
    await repo.update(db, id, data);
    if (prices) await repo.savePrices(db, id, prices);
    return repo.findById(db, id);
  });
}
