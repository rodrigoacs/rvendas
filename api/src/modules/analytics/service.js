import { pool } from '../../db/pool.js';
import { createValidator } from '../../lib/validation.js';
import * as repo from './repository.js';

const DAY = 86400000;
const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
const toMs = (date) => Date.parse(`${date}T00:00:00Z`);

// Até 2 meses, por dia; até 3 anos, por mês; mais que isso, por ano.
function granularityFor(from, to) {
  const days = (toMs(to) - toMs(from)) / DAY;
  return days <= 62 ? 'day' : days <= 1100 ? 'month' : 'year';
}

/**
 * Painel de desempenho. Filtros: from e to (padrão: os 12 meses até a última venda), seller,
 * brand, product_id e customer_id. Compara com o período anterior de mesmo tamanho.
 */
export async function dashboard(query) {
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
  const range = await repo.bounds(pool);
  const v = createValidator(query);
  const to = v.date('to', { fallback: range.last ?? today });
  const from = v.date('from', { fallback: iso(toMs(to ?? today) - 364 * DAY) });
  const filters = {
    from, to,
    seller: v.text('seller', { max: 200 }) ?? null,
    brand: v.text('brand', { max: 200 }) ?? null,
    productId: v.id('product_id') ?? null,
    customerId: v.id('customer_id') ?? null,
  };
  if (from && to && from > to) v.error('from', 'O início precisa ser antes do fim');
  v.finish();

  const length = toMs(to) - toMs(from);
  const previous = { ...filters, to: iso(toMs(from) - DAY), from: iso(toMs(from) - DAY - length) };
  const granularity = granularityFor(from, to);
  const [data, before, dormant, names] = await Promise.all([
    repo.breakdown(pool, filters, granularity),
    repo.totals(pool, previous),
    repo.dormant(pool, filters),
    repo.filterNames(pool, filters.productId, filters.customerId),
  ]);
  const { productId, customerId, ...rest } = filters;
  return {
    filters: { ...rest, product_id: productId, customer_id: customerId, ...names },
    range: { first: range.first ?? today, last: range.last ?? today },
    granularity,
    previous: { from: previous.from, to: previous.to, ...before },
    ...data,
    dormant,
  };
}
