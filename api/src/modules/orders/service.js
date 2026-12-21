import { config } from '../../config.js';
import { inTransaction, pool } from '../../db/pool.js';
import { conflict, forbidden, invalidData, notFound } from '../../lib/errors.js';
import { fromCents, toCents } from '../../lib/numbers.js';
import { pagedResponse, parsePagination } from '../../lib/pagination.js';
import { createValidator, validateList } from '../../lib/validation.js';
import { sales as historySales } from '../analytics/repository.js';
import { find as findCustomer } from '../customers/repository.js';
import { findById as findProduct } from '../products/repository.js';
import { insertMovement, lockWithStock } from '../stock/repository.js';
import { listMethods, listTerms } from '../store/repository.js';
import { can, canSeeBranch, visibleBranch } from '../../lib/permissions.js';
import { orderHasPayments } from '../signed-notes/repository.js';
import * as repo from './repository.js';

const STATUS_LABELS = { open: 'aberto', completed: 'finalizado', canceled: 'cancelado' };

/** Soma receita, custo, taxa e margem de várias linhas (itens ou pedidos) em centavos. */
function summarizeMargin(rows) {
  const sum = (field) => fromCents(rows.reduce((t, r) => t + toCents(r[field]), 0));
  const revenue = sum('revenue');
  const margin = sum('margin');
  return {
    revenue,
    cost: sum('cost'),
    fee: sum('fee'),
    margin,
    margin_percent: revenue ? Math.round((margin / revenue) * 1000) / 10 : null,
    missing_cost: rows.some((r) => r.missing_cost),
  };
}

/** O operador só enxerga os pedidos da loja dele; o admin, os de todas. */
async function findVisible(db, id, user, options) {
  const order = await repo.find(db, id, options);
  if (!order || order.status === 'deleted' || !canSeeBranch(user, order.branch_id)) throw notFound('Pedido não encontrado');
  return order;
}

/** Pedido completo. Sem a permissão de ver custo, vai sem custo e sem margem. */
async function detail(db, id, user) {
  const order = await findVisible(db, id, user);
  const items = await repo.items(db, id);
  const full = {
    ...order,
    customer: await repo.orderCustomer(db, order.customer_id),
    items,
    payments: await repo.payments(db, id),
  };
  if (!can(user, 'view_cost')) {
    return { ...full, items: items.map(({ unit_cost, allocated_discount, ...item }) => item) };
  }
  const itemMargins = await repo.itemMargins(db, id);
  return { ...full, margin: { ...summarizeMargin(itemMargins), items: itemMargins } };
}

/** Trava o pedido e garante que ainda dá para mexer nele. */
async function lockOpen(db, id, user) {
  const order = await findVisible(db, id, user, { lock: true });
  if (order.status !== 'open') throw conflict(`O pedido nº ${order.number} está ${STATUS_LABELS[order.status]} e não pode mudar`);
  return order;
}

/**
 * Recalcula totais e o rateio do desconto do pedido, tudo em centavos, e confere o limite de
 * desconto do operador. Chamar depois de qualquer mudança em itens ou no desconto.
 */
async function recalculate(db, orderId, user, { discount: newDiscount, delivery_fee: newFee } = {}) {
  const order = await repo.find(db, orderId);
  const items = (await repo.items(db, orderId)).map((i) => {
    const gross = Math.round((Math.round(i.quantity * 1000) * toCents(i.unit_price)) / 1000);
    return { id: i.id, sku: i.sku, gross, total: gross - toCents(i.discount) };
  });

  const errors = {};
  for (const i of items) if (i.total < 0) errors[`items.${i.id}.discount`] = `Desconto maior que o valor de ${i.sku}`;
  const subtotal = items.reduce((t, i) => t + i.total, 0);
  const orderDiscount = toCents(newDiscount ?? order.discount);
  if (orderDiscount > subtotal) errors.discount = 'Desconto maior que o subtotal';
  if (Object.keys(errors).length) throw invalidData(errors);

  const gross = items.reduce((t, i) => t + i.gross, 0);
  const totalDiscount = gross - subtotal + orderDiscount;
  if (!can(user, 'discount_over_limit') && totalDiscount * 100 > gross * config.operatorMaxDiscount) {
    throw forbidden(`O desconto passa de ${config.operatorMaxDiscount}% do valor: você não tem permissão para dar.`);
  }

  // Rateio proporcional ao total de cada item; os centavos que sobram do arredondamento vão
  // para o maior item, para a soma bater exatamente com o desconto do pedido.
  const allocation = items.map((i) => (subtotal ? Math.floor((orderDiscount * i.total) / subtotal) : 0));
  if (items.length) {
    const largest = items.reduce((m, i, k) => (i.total > items[m].total ? k : m), 0);
    allocation[largest] += orderDiscount - allocation.reduce((t, a) => t + a, 0);
  }
  for (const [k, i] of items.entries()) {
    await repo.updateItem(db, i.id, { total: fromCents(i.total), allocated_discount: fromCents(allocation[k]) });
  }
  const fee = toCents(newFee ?? order.delivery_fee);
  await repo.saveTotals(db, orderId, {
    subtotal: fromCents(subtotal), discount: fromCents(orderDiscount), delivery_fee: fromCents(fee), total: fromCents(subtotal - orderDiscount + fee),
  });
}

/**
 * Roda `fn` com o pedido travado e aberto, recalcula e devolve o pedido atualizado.
 * Desconto e taxa de entrega não são gravados por `fn`: o CHECK total = subtotal − desconto + taxa
 * exige que todos mudem juntos, no recálculo.
 */
function change(id, user, fn, totals) {
  return inTransaction(async (db) => {
    const order = await lockOpen(db, id, user);
    await fn(db, order);
    await recalculate(db, id, user, totals);
    return detail(db, id, user);
  });
}

async function requireValidCustomer(db, customerId) {
  if (!customerId) return;
  const customer = await findCustomer(db, customerId);
  if (!customer || !customer.active) throw invalidData({ customer_id: 'Cliente não encontrado ou inativo' });
}

function validateHeader(body) {
  const v = createValidator(body, { partial: true });
  v.id('customer_id');
  v.decimal('discount', { min: 0, places: 2, max: 9_999_999_999 });
  v.decimal('delivery_fee', { min: 0, places: 2, max: 9_999_999_999 });
  v.text('notes', { max: 1000 });
  return v.finish();
}

function validateItem(body, { partial, terms = [] }) {
  const v = createValidator(body, { partial });
  // Na edição, trocar produto (outra marca) ou condição repreça a linha.
  v.id('product_id', { required: !partial });
  v.option('price_term', terms.map((t) => t.code), { ...(!partial && { fallback: 'cash' }), labels: terms.map((t) => t.name) });
  v.decimal('quantity', { required: true, greaterThan: 0, places: 3, max: 999_999 });
  v.decimal('discount', { min: 0, places: 2, max: 9_999_999_999 });
  // Preço cobrado diferente da tabela, para cima ou para baixo. Liberado ao operador a pedido do dono.
  if (partial) v.decimal('unit_price', { min: 0, places: 2, max: 9_999_999_999 });
  return v.finish();
}


export async function list(query, user) {
  const page = parsePagination(query);
  const filters = { ...query, branch_id: visibleBranch(query, user) };
  const [rows, summary] = await Promise.all([repo.list(pool, filters, page), repo.listSummary(pool, filters)]);
  return { ...pagedResponse(rows, page), summary };
}

/**
 * Fechamento de caixa de um dia (padrão: hoje) e de uma loja: vendas finalizadas no dia somadas
 * por forma de pagamento e por vendedor, troco do dinheiro, canceladas no dia e vendas ainda abertas.
 */
export async function cashClosing(query, user) {
  const v = createValidator(query);
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
  const date = v.date('date', { fallback: today });
  v.id('branch_id');
  v.finish();
  const branchId = visibleBranch(query, user) ?? null;
  return { date, ...(await repo.cashClosing(pool, date, branchId)) };
}

export const find = (id, user) => detail(pool, id, user);

export async function open(body, user) {
  const data = validateHeader(body);
  return inTransaction(async (db) => {
    await requireValidCustomer(db, data.customer_id);
    const blank = data.customer_id == null && data.notes == null;
    const id =
      (blank ? await repo.findBlankOpen(db, user.id) : undefined) ??
      (await repo.create(db, { userId: user.id, customerId: data.customer_id ?? null, notes: data.notes ?? null }));
    return detail(db, id, user);
  });
}

export function update(id, body, user) {
  const data = validateHeader(body);
  const { discount, delivery_fee, ...header } = data;
  return change(
    id,
    user,
    async (db) => {
      await requireValidCustomer(db, header.customer_id);
      await repo.updateHeader(db, id, header);
    },
    { discount: discount === null ? 0 : discount, delivery_fee: delivery_fee === null ? 0 : delivery_fee },
  );
}

/**
 * Troca o cliente de uma venda finalizada (cliente errado na notinha), só com a permissão. Paga numa
 * forma que exige cliente (nota assinada), a venda não volta a consumidor final. A venda em aberto
 * troca de cliente pelo PATCH do pedido, como sempre.
 */
export async function changeCustomer(id, body, user) {
  if (!can(user, 'change_sale_customer')) throw forbidden('Você não tem permissão para trocar o cliente de venda finalizada');
  const v = createValidator(body);
  const customerId = v.id('customer_id');
  v.finish();
  return inTransaction(async (db) => {
    const order = await findVisible(db, id, user, { lock: true });
    if (order.status !== 'completed') throw conflict(`O pedido nº ${order.number} não está finalizado: troque o cliente na própria venda`);
    await requireValidCustomer(db, customerId);
    if (!customerId) {
      const methods = await listMethods(db, order.branch_id);
      const later = (await repo.payments(db, id)).map((p) => methods.find((m) => m.code === p.method)).find((m) => m?.requires_customer);
      if (later) throw invalidData({ customer_id: `Venda com ${later.name.toLowerCase()} precisa de cliente` });
    }
    await repo.changeCustomer(db, id, { customerId: customerId ?? null, userId: user.id });
    return detail(db, id, user);
  });
}

/**
 * Põe um produto na venda. O preço sai da condição do item; sem preço próprio naquela condição, vale
 * o à vista. O mesmo produto na mesma condição soma na linha que já existe.
 */
async function putItem(db, order, { productId, term, quantity, discount }) {
  // A condição precisa estar ligada na loja do pedido.
  const inBranch = (await listTerms(db, order.branch_id)).find((t) => t.code === term.code);
  if (!inBranch?.active) throw invalidData({ price_term: `A condição "${term.name}" não é usada nesta loja` });
  const existing = (await repo.items(db, order.id)).find((i) => Number(i.product_id) === productId && i.price_term === term.code);
  if (existing) {
    const merged = discount == null ? undefined : fromCents(toCents(existing.discount) + toCents(discount));
    return repo.updateItem(db, existing.id, { quantity: Number(existing.quantity) + quantity, discount: merged });
  }
  const product = await findProduct(db, productId);
  if (!product || !product.active) throw invalidData({ product_id: 'Produto não encontrado ou inativo' });
  const price = product.prices[term.code] ?? product.price;
  if (price === null) throw invalidData({ product_id: `${product.sku} está sem preço ${term.name.toLowerCase()}` });
  await repo.insertItem(db, { orderId: order.id, product, priceTerm: term.code, price, quantity, discount: discount ?? 0 });
}

function allowedTerm(terms, code, user) {
  const term = terms.find((t) => t.code === code);
  if (term.admin_only && !can(user, 'discount_over_limit')) throw forbidden(`Você não tem permissão para o preço "${term.name}"`);
  return term;
}

export async function addItem(id, body, user) {
  const terms = await listTerms(pool);
  const data = validateItem(body, { partial: false, terms });
  const term = allowedTerm(terms, data.price_term, user);
  return change(id, user, (db, order) => putItem(db, order, { productId: data.product_id, term, quantity: data.quantity, discount: data.discount }));
}

async function requireItem(db, orderId, itemId) {
  const item = (await repo.items(db, orderId)).find((i) => String(i.id) === String(itemId));
  if (!item) throw notFound('Item não encontrado neste pedido');
  return item;
}

export async function updateItem(id, itemId, body, user) {
  const terms = await listTerms(pool);
  const { product_id, price_term, ...data } = validateItem(body, { partial: true, terms });
  if (data.unit_price !== undefined && !can(user, 'change_price')) throw forbidden('Você não tem permissão para alterar o preço');
  const term = price_term == null ? null : allowedTerm(terms, price_term, user);
  return change(id, user, async (db, order) => {
    const item = await requireItem(db, id, itemId);
    const productId = product_id ?? Number(item.product_id);
    const code = term?.code ?? item.price_term;
    if (productId === Number(item.product_id) && code === item.price_term) {
      return repo.updateItem(db, itemId, { ...data, ...(data.discount === null && { discount: 0 }) });
    }
    // Outra marca ou condição: a linha sai e o produto entra de novo pelo preço da tabela,
    // com a mesma quantidade e desconto (somando numa linha igual, se já houver).
    await repo.removeItem(db, itemId);
    await putItem(db, order, {
      productId,
      term: term ?? terms.find((t) => t.code === code),
      quantity: data.quantity ?? Number(item.quantity),
      discount: data.discount === undefined ? item.discount : data.discount ?? 0,
    });
  });
}

export function removeItem(id, itemId, user) {
  return change(id, user, async (db) => {
    await requireItem(db, id, itemId);
    await repo.removeItem(db, itemId);
  });
}

function validateCompletion(body, user, methods) {
  const v = createValidator(body);
  v.boolean('force', { fallback: false });
  v.text('reason', { max: 500 });
  const { force, reason } = v.finish();
  if (force && !can(user, 'sell_without_stock')) throw forbidden('Você não tem permissão para vender sem estoque');
  if (force && !reason) throw invalidData({ reason: 'Obrigatório para vender sem estoque' });

  const active = new Map(methods.filter((m) => m.active).map((m) => [m.code, m]));
  const payments = validateList(body?.payments, 'payments', (p) => {
    const pv = createValidator(p);
    pv.option('method', [...active.keys()], { required: true, labels: [...active.values()].map((m) => m.name) });
    pv.decimal('amount', { required: true, greaterThan: 0, places: 2, max: 9_999_999_999 });
    pv.decimal('amount_received', { min: 0, places: 2, max: 9_999_999_999 });
    const data = pv.finish();
    if (data.amount_received != null) {
      if (data.method !== 'cash') pv.error('amount_received', 'Só vale para dinheiro');
      else if (toCents(data.amount_received) < toCents(data.amount)) pv.error('amount_received', 'Menor que o valor pago');
      pv.finish();
    }
    return { ...data, fee_percent: active.get(data.method).fee_percent };
  });
  return { force, reason, payments };
}

export async function complete(id, body, user) {
  return inTransaction(async (db) => {
    const order = await lockOpen(db, id, user);
    // Formas de pagamento e taxas da loja do pedido.
    const methods = await listMethods(db, order.branch_id);
    const { force, reason, payments } = validateCompletion(body, user, methods);
    const items = await repo.items(db, id);
    if (!items.length) throw invalidData({ items: 'O pedido não tem itens' });

    // Forma em que o cliente paga depois (crediário, nota assinada): a venda precisa dizer quem é.
    const later = payments.find((p) => methods.find((m) => m.code === p.method).requires_customer);
    if (!order.customer_id && later) {
      const name = methods.find((m) => m.code === later.method).name;
      throw invalidData({ customer_id: `Venda com ${name.toLowerCase()} precisa de cliente` });
    }
    const paid = payments.reduce((t, p) => t + toCents(p.amount), 0);
    if (paid !== toCents(order.total)) {
      throw invalidData({ payments: `Os pagamentos somam ${fromCents(paid).toFixed(2)} e o total é ${order.total.toFixed(2)}` });
    }

    const products = await lockWithStock(db, items.map((i) => Number(i.product_id)));
    const short = items.filter((i) => products.get(Number(i.product_id)).stock < i.quantity);
    if (short.length && !force) {
      throw conflict(
        'Estoque insuficiente para finalizar',
        Object.fromEntries(short.map((i) => [i.sku, `Há ${products.get(Number(i.product_id)).stock}, o pedido tem ${i.quantity}`])),
      );
    }

    for (const p of payments) {
      const changeDue = p.amount_received != null ? fromCents(toCents(p.amount_received) - toCents(p.amount)) : null;
      await repo.insertPayment(db, id, { ...p, change: changeDue });
    }
    for (const i of items) {
      const forced = short.includes(i);
      await insertMovement(db, {
        product_id: i.product_id, type: 'sale', quantity: -i.quantity, order_id: id,
        user_id: user.id, forced, reason: forced ? reason : null,
      });
    }
    await repo.complete(db, id, { forced: short.length > 0, reason: short.length ? reason : null });
    return detail(db, id, user);
  });
}

/** Pedido aberto: qualquer vendedor cancela. Finalizado: só com permissão, com motivo, e o estoque volta. */
export async function cancel(id, body, user) {
  const v = createValidator(body);
  const reason = v.text('reason', { max: 500 });
  v.finish();
  return inTransaction(async (db) => {
    const order = await findVisible(db, id, user, { lock: true });
    if (order.status === 'canceled') throw conflict(`O pedido nº ${order.number} já está cancelado`);
    if (order.status === 'completed') {
      if (!can(user, 'cancel_sale')) throw forbidden('Você não tem permissão para cancelar venda finalizada');
      if (!reason) throw invalidData({ reason: 'Obrigatório para cancelar venda finalizada' });
      await returnStock(db, order, user, reason);
    }
    await repo.cancel(db, id, { userId: user.id, reason: reason ?? null });
    return detail(db, id, user);
  });
}

/** Venda finalizada desfeita (cancelada ou excluída): os produtos voltam para o estoque. */
async function returnStock(db, order, user, reason) {
  if (await orderHasPayments(db, order.id)) throw conflict('A nota assinada desta venda já tem recebimento: estorne os recebimentos antes');
  const items = await repo.items(db, order.id);
  await lockWithStock(db, items.map((i) => Number(i.product_id)));
  for (const i of items) {
    await insertMovement(db, {
      product_id: i.product_id, type: 'sale_cancel', quantity: i.quantity, order_id: order.id, user_id: user.id, reason,
    });
  }
}

/**
 * Exclui a venda (só o admin): some das listas, do caixa e do painel. A finalizada devolve o estoque;
 * as movimentações já lançadas ficam, porque o histórico do estoque não se apaga.
 */
export async function remove(id, body, user) {
  const v = createValidator(body);
  const reason = v.text('reason', { required: true, max: 500 });
  v.finish();
  await inTransaction(async (db) => {
    const order = await findVisible(db, id, user, { lock: true });
    if (order.status === 'completed') await returnStock(db, order, user, `Venda excluída: ${reason}`);
    await repo.markDeleted(db, order.id, { userId: user.id, reason });
  });
}

/** Pedidos finalizados no período, cada um com a sua margem, e o total. Padrão: mês corrente. */
export async function marginReport(query) {
  const v = createValidator(query);
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
  const from = v.date('from', { fallback: `${today.slice(0, 8)}01` });
  const to = v.date('to', { fallback: today });
  const branchId = v.id('branch_id') ?? null;
  v.finish();
  const orders = (await repo.marginByOrder(pool, from, to, branchId)).map((o) => ({ ...o, ...summarizeMargin([o]) }));
  return { from, to, branch_id: branchId, total: { ...summarizeMargin(orders), orders: orders.length }, orders };
}

/**
 * Vendas do sistema antigo (SIC), só para consulta: não têm pagamento, loja nem baixa de estoque.
 * Filtros: number (nº no SIC), customer (nome), from, to.
 */
export async function legacyList(query) {
  const v = createValidator(query);
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
  const filters = {
    legacyOnly: true,
    saleNumber: v.id('number') ?? null,
    customer: v.text('customer', { max: 120 }) ?? null,
    from: v.date('from') ?? null,
    to: v.date('to', { fallback: today }),
  };
  v.finish();
  const page = parsePagination(query);
  return pagedResponse(await historySales(pool, filters, page), page);
}
