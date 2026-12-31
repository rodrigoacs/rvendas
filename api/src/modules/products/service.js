import { inTransaction, pool } from '../../db/pool.js';
import { conflict, invalidData, notFound } from '../../lib/errors.js';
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
  const [rows, counts] = await Promise.all([repo.list(pool, query, page), repo.counts(pool)]);
  return { ...pagedResponse(rows, page), counts };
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

export const listBrands = () => repo.listBrands(pool);

/** Une grafias da mesma marca: os produtos de `brands` ficam todos com a marca `keep`, uma delas. */
export async function mergeBrands(body) {
  const brands = body?.brands;
  if (!Array.isArray(brands) || new Set(brands).size < 2 || !brands.every((b) => typeof b === 'string' && b.trim())) {
    throw invalidData({ brands: 'Escolha pelo menos duas marcas' });
  }
  if (!brands.includes(body.keep)) throw invalidData({ keep: 'Escolha qual das marcas fica' });
  return { products: await inTransaction((db) => repo.mergeBrands(db, brands, body.keep)) };
}

/**
 * Une `product_id` a este produto como a condição `price_term`: o preço à vista dele vira o preço
 * da condição aqui, e ele sai de linha (como a importação faz com o AC50 do SIC).
 */
export async function merge(id, body, user) {
  const terms = (await listTerms(pool)).filter((t) => t.code !== 'cash');
  const v = createValidator(body);
  v.id('product_id', { required: true });
  v.option('price_term', terms.map((t) => t.code), { required: true, labels: terms.map((t) => t.name) });
  const data = v.finish();
  if (String(data.product_id) === String(id)) throw invalidData({ product_id: 'Escolha outro produto' });
  return inTransaction(async (db) => {
    const { rows } = await db.query('SELECT id, sku, price, legacy_code, active FROM products WHERE id IN ($1, $2) FOR UPDATE', [id, data.product_id]);
    const target = rows.find((r) => String(r.id) === String(id));
    const source = rows.find((r) => String(r.id) === String(data.product_id));
    if (!target) throw notFound('Produto não encontrado');
    if (!source || !source.active) throw invalidData({ product_id: 'Produto não encontrado ou inativo' });
    if (source.price === null) throw invalidData({ product_id: `${source.sku} está sem preço à vista para virar a condição` });
    const term = terms.find((t) => t.code === data.price_term);
    const taken = await db.query('SELECT price FROM product_prices WHERE product_id = $1 AND price_term = $2', [id, term.code]);
    if (taken.rows.length) throw conflict(`Este produto já tem preço ${term.name}: apague esse preço antes de unir`);
    await db.query(
      'INSERT INTO product_prices (product_id, price_term, price, legacy_code) VALUES ($1, $2, $3, $4)',
      [id, term.code, source.price, source.legacy_code],
    );
    await repo.retireInto(db, source.id, id, user.id);
    return repo.findById(db, id);
  });
}
