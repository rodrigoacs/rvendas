import { inTransaction, pool } from '../../db/pool.js';
import { invalidData } from '../../lib/errors.js';
import { pagedResponse, parsePagination } from '../../lib/pagination.js';
import { visibleBranch } from '../../lib/permissions.js';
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

/** Filtros do painel, iguais no painel e na lista de vendas. O operador só vê a loja dele. */
async function readFilters(query, user) {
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
    branchId: (user && visibleBranch(query, user)) ?? null,
    source: v.option('source', ['sic', 'rv']) ?? null,
  };
  if (from && to && from > to) v.error('from', 'O início precisa ser antes do fim');
  v.finish();
  return { filters, range: { first: range.first ?? today, last: range.last ?? today } };
}

/** Vendas que batem com os filtros do painel, paginadas. */
export async function salesList(query, user) {
  const { filters } = await readFilters(query, user);
  const page = parsePagination(query);
  return pagedResponse(await repo.sales(pool, filters, page), page);
}

/**
 * Painel de desempenho. Filtros: from e to (padrão: os 12 meses até a última venda), seller,
 * brand, product_id e customer_id. Compara com o período anterior de mesmo tamanho.
 */
export async function dashboard(query, user) {
  const { filters, range } = await readFilters(query, user);
  const { from, to } = filters;
  const length = toMs(to) - toMs(from);
  const previous = { ...filters, to: iso(toMs(from) - DAY), from: iso(toMs(from) - DAY - length) };
  const granularity = granularityFor(from, to);
  const [data, before, dormant, names, movers, sellersBefore, customerStatus, stockEntries] = await Promise.all([
    repo.breakdown(pool, filters, granularity),
    repo.totals(pool, previous),
    repo.dormant(pool, filters),
    repo.filterNames(pool, filters.productId, filters.customerId),
    repo.movers(pool, filters, previous.from),
    repo.sellers(pool, previous),
    repo.customerStatus(pool, filters),
    repo.stockEntries(pool, filters),
  ]);
  const { productId, customerId, branchId, source, ...rest } = filters;
  return {
    filters: { ...rest, product_id: productId, customer_id: customerId, branch_id: branchId, source, ...names },
    range,
    granularity,
    previous: { from: previous.from, to: previous.to, ...before, sellers: sellersBefore },
    ...data,
    dormant,
    movers,
    customer_status: customerStatus,
    stock_entries: stockEntries,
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
export async function abc(query, user) {
  const { filters } = await readFilters(query, user);
  const { abcClass } = readOptions(query);
  const page = parsePagination(query);
  const [rows, classes] = await Promise.all([repo.abcPage(pool, filters, abcClass, page), repo.abcClasses(pool, filters)]);
  return { ...pagedResponse(rows, page), classes };
}

export async function abcExport(query, user) {
  const { filters } = await readFilters(query, user);
  return { filters, rows: await repo.abcAll(pool, filters, readOptions(query).abcClass) };
}

/**
 * Bloco de estoque: estoque a custo, giro no período e as três listas (abaixo do mínimo, parados
 * há `idle_days` dias e cobertura menor que 15 dias), cada uma com as primeiras 20 linhas.
 */
export async function stock(query, user) {
  const { filters } = await readFilters(query, user);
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

export async function stockExport(query, user) {
  const { filters } = await readFilters(query, user);
  const { idleDays, list } = readOptions(query);
  if (!list) throw invalidData({ list: 'Escolha a lista: below_min, idle ou coverage' });
  return { list, rows: await repo.stockList(pool, filters, list, idleDays) };
}

export const lastCount = () => repo.lastCount(pool);

// ---------- Compras, metas e plano de ação ----------

/** Quanto comprar para cobrir `days` dias (30, 60 ou 90), pela venda do período. */
export async function purchase(query, user) {
  const { filters } = await readFilters(query, user);
  const v = createValidator(query);
  const days = v.option('days', ['30', '60', '90'], { fallback: '30' });
  v.finish();
  const page = parsePagination(query);
  return { days: Number(days), ...pagedResponse(await repo.purchase(pool, filters, Number(days), page), page) };
}

const thisMonth = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' }).slice(0, 7);
function readMonth(input) {
  const v = createValidator(input);
  const month = v.text('month', { fallback: thisMonth() });
  if (month && !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) v.error('month', 'Use o formato AAAA-MM');
  return { v, month };
}

/**
 * Metas do mês por vendedor, com o realizado e o que falta. Dias que restam: do dia de hoje ao fim
 * do mês, se o mês é o atual; mês passado não tem dia restante.
 */
export async function goals(query, user) {
  const { v, month } = readMonth(query);
  v.finish();
  const days = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
  const daysLeft = month === today.slice(0, 7) ? days - Number(today.slice(8)) + 1 : month > today.slice(0, 7) ? days : 0;
  return { month, days, days_left: daysLeft, sellers: await repo.goals(pool, month, visibleBranch(query, user) ?? null) };
}

/** Grava a meta de um vendedor no mês; amount vazio apaga a meta. */
export async function saveGoal(body, user) {
  const { v, month } = readMonth(body);
  const seller = v.text('seller', { required: true, max: 200 });
  const amount = v.decimal('amount', { min: 0, places: 2 }) ?? null;
  v.finish();
  await inTransaction((db) => repo.saveGoal(db, { seller, month, amount }, user.id));
  return goals({ month }, user);
}

export async function plan(query) {
  const { v, month } = readMonth(query);
  v.finish();
  return { month, ...(await repo.plan(pool, month)) };
}

export async function savePlan(body, user) {
  const { v, month } = readMonth(body);
  const text = v.text('body', { max: 20000 }) ?? '';
  v.finish();
  await inTransaction((db) => repo.savePlan(db, month, text, user.id));
  return plan({ month });
}
