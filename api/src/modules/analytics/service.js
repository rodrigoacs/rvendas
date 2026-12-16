import { pool } from '../../db/pool.js';
import { invalidData } from '../../lib/errors.js';
import { pagedResponse, parsePagination } from '../../lib/pagination.js';
import { createValidator } from '../../lib/validation.js';
import * as repo from './repository.js';

const DAY = 86400000;
const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
const toMs = (date) => Date.parse(`${date}T00:00:00Z`);

// Até 2 meses, por dia; até 6 meses, por semana; até 3 anos, por mês; mais que isso, por ano.
function granularityFor(from, to) {
  const days = (toMs(to) - toMs(from)) / DAY;
  return days <= 62 ? 'day' : days <= 190 ? 'week' : days <= 1100 ? 'month' : 'year';
}

/** Filtros do painel, iguais no painel e na lista de vendas. */
async function readFilters(query) {
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
  const range = await repo.bounds(pool);
  // from=all: desde a primeira venda (os links das fichas de produto e cliente).
  const v = createValidator(query.from === 'all' ? { ...query, from: range.first ?? today } : query);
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
  return { filters, range: { first: range.first ?? today, last: range.last ?? today } };
}

/** Vendas que batem com os filtros do painel, paginadas. */
export async function salesList(query) {
  const { filters } = await readFilters(query);
  const page = parsePagination(query);
  return pagedResponse(await repo.sales(pool, filters, page), page);
}

/**
 * Painel de desempenho. Filtros: from e to (padrão: os 12 meses até a última venda), seller,
 * brand, product_id e customer_id. Compara com o período anterior de mesmo tamanho.
 */
export async function dashboard(query) {
  const { filters, range } = await readFilters(query);
  const { from, to } = filters;
  const length = toMs(to) - toMs(from);
  const previous = { ...filters, to: iso(toMs(from) - DAY), from: iso(toMs(from) - DAY - length) };
  const granularity = granularityFor(from, to);
  const [data, before, dormant, names, movers] = await Promise.all([
    repo.breakdown(pool, filters, granularity),
    repo.totals(pool, previous),
    repo.dormant(pool, filters),
    repo.filterNames(pool, filters.productId, filters.customerId),
    repo.movers(pool, filters, previous.from),
  ]);
  const { productId, customerId, ...rest } = filters;
  return {
    filters: { ...rest, product_id: productId, customer_id: customerId, ...names },
    range,
    granularity,
    previous: { from: previous.from, to: previous.to, ...before },
    ...data,
    dormant,
    movers,
  };
}

// ---------- Curva ABC, estoque e contagem: blocos do painel com rota própria ----------

function readOptions(query) {
  const v = createValidator(query);
  const options = {
    abcClass: v.option('class', ['A', 'B', 'C'], { uppercase: true }) ?? null,
    idleDays: v.integer('idle_days', { min: 30, max: 730 }) ?? 90,
    list: v.option('list', repo.STOCK_LISTS) ?? null,
  };
  v.finish();
  return options;
}

/** Curva ABC do período com os filtros do painel, paginada, e o resumo de cada classe. */
export async function abc(query) {
  const { filters } = await readFilters(query);
  const { abcClass } = readOptions(query);
  const page = parsePagination(query);
  const [rows, classes] = await Promise.all([repo.abcPage(pool, filters, abcClass, page), repo.abcClasses(pool, filters)]);
  return { ...pagedResponse(rows, page), classes };
}

export async function abcExport(query) {
  const { filters } = await readFilters(query);
  return { filters, rows: await repo.abcAll(pool, filters, readOptions(query).abcClass) };
}

/**
 * Bloco de estoque: estoque a custo, giro no período e as três listas (abaixo do mínimo, parados
 * há `idle_days` dias e cobertura menor que 15 dias), cada uma com as primeiras 20 linhas.
 */
export async function stock(query) {
  const { filters } = await readFilters(query);
  const { idleDays } = readOptions(query);
  const [summary, turn, ...lists] = await Promise.all([
    repo.stockSummary(pool, filters, idleDays),
    repo.turnover(pool, filters),
    ...repo.STOCK_LISTS.map((list) => repo.stockList(pool, filters, list, idleDays, 20)),
  ]);
  const average = Number(turn.average_stock);
  return {
    idle_days: idleDays,
    summary,
    turnover: { ...turn, ratio: average > 0 ? Math.round((Number(turn.cost_of_sales) / average) * 100) / 100 : null },
    lists: Object.fromEntries(repo.STOCK_LISTS.map((list, i) => [list, lists[i]])),
  };
}

export async function stockExport(query) {
  const { filters } = await readFilters(query);
  const { idleDays, list } = readOptions(query);
  if (!list) throw invalidData({ list: 'Escolha a lista: below_min, idle ou coverage' });
  return { list, rows: await repo.stockList(pool, filters, list, idleDays) };
}

export const lastCount = () => repo.lastCount(pool);
