import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from '../test-support/app.js';

let ctx;
let admin;
let operator;
before(async () => {
  ctx = await startApp();
  admin = await ctx.loginAs('admin');
  operator = await ctx.loginAs('operator');
  const branch = (await admin.request('/api/auth/me')).body.user.branch_id;
  await admin.request(`/api/payment-methods/credit/branches/${branch}`, { method: 'PATCH', body: { active: true, fee_percent: 3 } });
});
after(() => ctx.stop());

let sequence = 0;
async function product({ price, cost, stock = 10 }) {
  const p = await admin.request('/api/products', { method: 'POST', body: { sku: `V-${++sequence}`, name: `Produto ${sequence}`, price, cost } });
  if (stock) await admin.request('/api/stock/movements', { method: 'POST', body: { product_id: p.body.id, type: 'in', quantity: stock } });
  return p.body.id;
}
const stockOf = async (id) => (await admin.request(`/api/products/${id}`)).body.stock;
const open = async (who = operator, body = {}) => (await who.request('/api/orders', { method: 'POST', body })).body.id;
const addItem = (who, order, body) => who.request(`/api/orders/${order}/items`, { method: 'POST', body });
const complete = (who, order, body) => who.request(`/api/orders/${order}/complete`, { method: 'POST', body });

describe('venda no balcão', () => {
  it('venda completa: itens somados, desconto rateado, troco, baixa no estoque e margem', async () => {
    const cement = await product({ price: 38.9, cost: 29.5 });
    const pipe = await product({ price: 12.35, stock: 5 });
    const order = await open();

    await addItem(operator, order, { product_id: cement, quantity: 2 });
    await addItem(operator, order, { product_id: cement, quantity: 1 });
    await addItem(operator, order, { product_id: pipe, quantity: 1, discount: '0,35' });
    const r = await operator.request(`/api/orders/${order}`, { method: 'PATCH', body: { discount: 2 } });
    assert.equal(r.status, 200);
    assert.deepEqual(r.body.items.map((i) => [i.quantity, i.total]), [[3, 116.7], [1, 12]]);
    assert.deepEqual([r.body.subtotal, r.body.discount, r.body.total], [128.7, 2, 126.7]);
    assert.equal(Object.hasOwn(r.body.items[0], 'unit_cost'), false);

    const done = await complete(operator, order, {
      payments: [{ method: 'cash', amount: 50, amount_received: 60 }, { method: 'credit', amount: '76,70' }],
    });
    assert.equal(done.status, 200);
    assert.equal(done.body.status, 'completed');
    assert.equal(done.body.payments[0].change, 10);
    assert.equal(done.body.margin, undefined);
    assert.deepEqual([await stockOf(cement), await stockOf(pipe)], [7, 4]);
    const movements = (await admin.request(`/api/stock/movements?order_id=${order}`)).body.items;
    assert.deepEqual(movements.map((m) => m.type), ['sale', 'sale']);

    // Rateio dos R$ 2,00: cimento 200 × 11670/12870 = 181,3 → 181 (+1 centavo de sobra) = 1,82;
    // tubo 200 × 1200/12870 = 18,6 → 0,18. Receita: 114,88 e 11,82.
    // Taxa média: (50 × 0% + 76,70 × 3%) / 126,70 = 1,8161%. Taxa: 2,09 e 0,21.
    // Margem: 114,88 − 88,50 − 2,09 = 24,29; tubo sem custo: 11,82 − 0,21 = 11,61. Total 35,90.
    const { margin } = (await admin.request(`/api/orders/${order}`)).body;
    assert.deepEqual(margin.items.map((i) => [i.revenue, i.cost, i.fee, i.margin, i.missing_cost]), [
      [114.88, 88.5, 2.09, 24.29, false],
      [11.82, 0, 0.21, 11.61, true],
    ]);
    assert.deepEqual(
      [margin.revenue, margin.cost, margin.fee, margin.margin, margin.margin_percent, margin.missing_cost],
      [126.7, 88.5, 2.3, 35.9, 28.3, true],
    );
  });

  it('o operador tem limite de desconto; o admin não', async () => {
    const p = await product({ price: 100 });
    const order = await open();
    await addItem(operator, order, { product_id: p, quantity: 1 });
    const above = await operator.request(`/api/orders/${order}`, { method: 'PATCH', body: { discount: 5.01 } });
    assert.equal(above.status, 403);
    assert.equal((await operator.request(`/api/orders/${order}`, { method: 'PATCH', body: { discount: 5 } })).status, 200);
    assert.equal((await admin.request(`/api/orders/${order}`, { method: 'PATCH', body: { discount: 30 } })).status, 200);
    assert.equal((await admin.request(`/api/orders/${order}`, { method: 'PATCH', body: { discount: 101 } })).status, 422);
  });

  it('o operador altera o preço do item para cima ou para baixo; a venda guarda o preço da tabela', async () => {
    const p = await product({ price: 100 });
    const order = await open();
    const item = (await addItem(operator, order, { product_id: p, quantity: 2 })).body.items[0];
    const patch = (unit_price) => operator.request(`/api/orders/${order}/items/${item.id}`, { method: 'PATCH', body: { quantity: 2, unit_price } });
    const down = await patch('80,50');
    assert.equal(down.status, 200);
    assert.deepEqual([down.body.items[0].unit_price, down.body.items[0].list_price, down.body.total], [80.5, 100, 161]);
    assert.equal((await patch(120)).body.total, 240);
    assert.equal((await patch(-1)).status, 422);
  });

  it('pagamentos têm de fechar o total', async () => {
    const p = await product({ price: 10 });
    const order = await open();
    await addItem(operator, order, { product_id: p, quantity: 1 });
    const cases = [
      [{ method: 'pix', amount: 9.99 }],
      [{ method: 'pix', amount: 10, amount_received: 20 }],
      [{ method: 'cash', amount: 10, amount_received: 5 }],
      [{ method: 'cheque', amount: 10 }],
    ];
    for (const payments of cases) assert.equal((await complete(operator, order, { payments })).status, 422, JSON.stringify(payments));
    assert.equal((await complete(operator, order, { payments: [{ method: 'pix', amount: 10 }] })).status, 200);
  });

  it('sem estoque dá 409 listando os itens; o operador força com motivo', async () => {
    const p = await product({ price: 10, stock: 1 });
    const order = await open();
    await addItem(operator, order, { product_id: p, quantity: 2 });
    const payments = [{ method: 'pix', amount: 20 }];
    const r = await complete(operator, order, { payments });
    assert.equal(r.status, 409);
    assert.deepEqual(Object.keys(r.body.error.fields), [`V-${sequence}`]);
    assert.equal((await complete(operator, order, { payments, force: true })).status, 422);
    const forced = await complete(operator, order, { payments, force: true, reason: 'chegou mercadoria, falta lançar a nota' });
    assert.equal(forced.status, 200);
    assert.equal(forced.body.forced, true);
    assert.equal(await stockOf(p), -1);
  });

  it('duas vendas simultâneas do último item: só uma finaliza', async () => {
    const p = await product({ price: 10, stock: 1 });
    const orders = [await open(), await open(admin)];
    await addItem(operator, orders[0], { product_id: p, quantity: 1 });
    await addItem(admin, orders[1], { product_id: p, quantity: 1 });
    const responses = await Promise.all([
      complete(operator, orders[0], { payments: [{ method: 'pix', amount: 10 }] }),
      complete(admin, orders[1], { payments: [{ method: 'pix', amount: 10 }] }),
    ]);
    assert.deepEqual(responses.map((r) => r.status).sort(), [200, 409]);
    assert.equal(await stockOf(p), 0);
  });

  it('duas vendas com os mesmos produtos em ordem inversa não travam uma à outra', async () => {
    const a = await product({ price: 1, stock: 100 });
    const b = await product({ price: 1, stock: 100 });
    for (let round = 0; round < 5; round++) {
      const o1 = await open();
      await addItem(operator, o1, { product_id: a, quantity: 1 });
      await addItem(operator, o1, { product_id: b, quantity: 1 });
      const o2 = await open();
      await addItem(operator, o2, { product_id: b, quantity: 1 });
      await addItem(operator, o2, { product_id: a, quantity: 1 });
      const payments = [{ method: 'cash', amount: 2 }];
      const responses = await Promise.all([complete(operator, o1, { payments }), complete(operator, o2, { payments })]);
      assert.deepEqual(responses.map((r) => r.status), [200, 200]);
    }
    assert.deepEqual([await stockOf(a), await stockOf(b)], [90, 90]);
  });

  it('pedido finalizado não muda; só o admin cancela, com motivo, e o estoque volta', async () => {
    const p = await product({ price: 10, stock: 3 });
    const order = await open();
    await addItem(operator, order, { product_id: p, quantity: 2 });
    await complete(operator, order, { payments: [{ method: 'pix', amount: 20 }] });

    assert.equal((await addItem(operator, order, { product_id: p, quantity: 1 })).status, 409);
    const cancel = (who, body) => who.request(`/api/orders/${order}/cancel`, { method: 'POST', body });
    assert.equal((await cancel(operator, { reason: 'x' })).status, 403);
    assert.equal((await cancel(admin, {})).status, 422);
    const r = await cancel(admin, { reason: 'cliente desistiu' });
    assert.equal(r.body.status, 'canceled');
    assert.equal(r.body.canceled_by_name, 'admin 1');
    assert.equal(await stockOf(p), 3);
    assert.equal((await cancel(admin, { reason: 'de novo' })).status, 409);
  });

  it('pedido aberto (orçamento) o operador cancela sem mexer no estoque', async () => {
    const p = await product({ price: 10, stock: 3 });
    const order = await open();
    await addItem(operator, order, { product_id: p, quantity: 2 });
    const r = await operator.request(`/api/orders/${order}/cancel`, { method: 'POST', body: {} });
    assert.equal(r.body.status, 'canceled');
    assert.equal(await stockOf(p), 3);
  });

  it('não vende produto sem preço, nem com cliente inexistente', async () => {
    const noPrice = await product({});
    const order = await open();
    const r = await addItem(operator, order, { product_id: noPrice, quantity: 1 });
    assert.equal(r.status, 422);
    assert.match(r.body.error.fields.product_id, /sem preço/);
    assert.equal((await operator.request('/api/orders', { method: 'POST', body: { customer_id: 999999 } })).status, 422);
  });

  it('começar venda reaproveita a venda vazia do vendedor em vez de abrir outra', async () => {
    const empty = await open();
    assert.equal(await open(), empty);
    assert.notEqual(await open(admin), empty);
    await addItem(operator, empty, { product_id: await product({ price: 1, stock: 5 }), quantity: 1 });
    assert.notEqual(await open(), empty);
  });

  it('a venda leva o cliente com o endereço principal, para a notinha', async () => {
    const customer = await operator.request('/api/customers', {
      method: 'POST',
      body: { type: 'PF', name: 'Cliente da Notinha', addresses: [{ street: 'Rua A', number: '10', city: 'Congonhas', state: 'MG' }] },
    });
    const order = await open(operator, { customer_id: customer.body.id });
    const r = await operator.request(`/api/orders/${order}`);
    assert.equal(r.body.customer.name, 'Cliente da Notinha');
    assert.equal(r.body.customer.address.street, 'Rua A');
  });
});

describe('relatório de margem', () => {
  it('lista os pedidos finalizados do período com o total; só para o admin', async () => {
    assert.equal((await operator.request('/api/reports/margin')).status, 403);
    const r = await admin.request('/api/reports/margin');
    assert.equal(r.status, 200);
    assert.ok(r.body.orders.length >= 1);
    const sum = r.body.orders.reduce((t, o) => t + Math.round(o.revenue * 100), 0) / 100;
    assert.equal(r.body.total.revenue, sum);
    assert.equal(r.body.total.orders, r.body.orders.length);
    assert.equal((await admin.request('/api/reports/margin?from=2026-02-30')).status, 422);
  });
});

describe('loja e formas de pagamento', () => {
  it('só o admin altera; o CNPJ é validado', async () => {
    assert.equal((await operator.request('/api/store', { method: 'PATCH', body: { phone: '1' } })).status, 403);
    assert.equal((await admin.request('/api/store', { method: 'PATCH', body: { cnpj: '11.222.333/0001-82' } })).status, 422);
    const r = await admin.request('/api/store', { method: 'PATCH', body: { cnpj: '11.222.333/0001-81', receipt_format: 'a4' } });
    assert.deepEqual([r.body.cnpj, r.body.receipt_format], ['11222333000181', 'a4']);
    assert.equal((await operator.request('/api/store')).body.cnpj, '11222333000181');

    // Logo: imagem em data URL; outra coisa é recusada; null tira.
    const logo = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAwS2OUAAAAABJRU5ErkJggg==';
    assert.equal((await admin.request('/api/store', { method: 'PATCH', body: { logo } })).body.logo, logo);
    assert.equal((await admin.request('/api/store', { method: 'PATCH', body: { logo: 'javascript:alert(1)' } })).status, 422);
    assert.equal((await admin.request('/api/store', { method: 'PATCH', body: { logo: `data:image/png;base64,${'A'.repeat(400_001)}` } })).status, 422);
    assert.equal((await admin.request('/api/store', { method: 'PATCH', body: { logo: null } })).body.logo, null);

    const branch = (await admin.request('/api/auth/me')).body.user.branch_id;
    const fee = (who, code, body) => who.request(`/api/payment-methods/${code}/branches/${branch}`, { method: 'PATCH', body });
    assert.equal((await fee(operator, 'pix', { active: true, fee_percent: 1 })).status, 403);
    assert.equal((await fee(admin, 'pix', { active: true, fee_percent: 101 })).status, 422);
    assert.equal((await fee(admin, 'boleto', { active: false, fee_percent: 0 })).status, 404);
  });
});

describe('condições de preço', () => {
  async function cement() {
    const id = await product({ price: 33.9, cost: 25 });
    const r = await admin.request(`/api/products/${id}`, { method: 'PATCH', body: { prices: { installments_12: 41.9, authorized: 31 } } });
    assert.deepEqual(r.body.prices, { installments_12: 41.9, authorized: 31 });
    return id;
  }

  it('o preço sai da condição do item e a mesma venda mistura condições', async () => {
    const id = await cement();
    const sand = await product({ price: 10 });
    const order = await open();
    await addItem(operator, order, { product_id: id, quantity: 2, price_term: 'installments_12' });
    await addItem(operator, order, { product_id: id, quantity: 1 });
    // Sem preço próprio no 12x, a areia vai pelo preço à vista.
    const r = await addItem(operator, order, { product_id: sand, quantity: 1, price_term: 'installments_12' });
    assert.deepEqual(
      r.body.items.map((i) => [i.price_term, i.price_term_name, i.unit_price, i.total]),
      [['installments_12', 'Cartão 12x', 41.9, 83.8], ['cash', 'À vista', 33.9, 33.9], ['installments_12', 'Cartão 12x', 10, 10]],
    );
    assert.equal(r.body.total, 127.7);
    const again = await addItem(operator, order, { product_id: id, quantity: 1, price_term: 'installments_12' });
    assert.equal(again.body.items[0].quantity, 3);
  });

  it('o item troca de condição e de marca na venda, repreçado e com a mesma quantidade', async () => {
    const id = await cement();
    const other = await product({ price: 30 });
    const order = await open();
    const item = (await addItem(operator, order, { product_id: id, quantity: 2 })).body.items[0];
    const patch = (itemId, body) => operator.request(`/api/orders/${order}/items/${itemId}`, { method: 'PATCH', body });
    await patch(item.id, { discount: 1 });

    const term = await patch(item.id, { price_term: 'installments_12' });
    assert.deepEqual(term.body.items.map((i) => [i.product_id, i.price_term, i.unit_price, i.quantity, i.discount]), [[id, 'installments_12', 41.9, 2, 1]]);

    const brand = await patch(term.body.items[0].id, { product_id: other });
    assert.deepEqual(brand.body.items.map((i) => [i.product_id, i.price_term, i.unit_price, i.quantity]), [[other, 'installments_12', 30, 2]]);
    assert.equal(brand.body.total, 59);

    // Trocar para uma linha que já existe soma nela.
    await addItem(operator, order, { product_id: other, quantity: 1 });
    const merged = await patch(brand.body.items[0].id, { price_term: 'cash' });
    assert.deepEqual(merged.body.items.map((i) => [i.product_id, i.price_term, i.quantity]), [[other, 'cash', 3]]);

    const denied = await patch(merged.body.items[0].id, { price_term: 'authorized' });
    assert.equal(denied.status, 403);
  });

  it('valor autorizado só o admin libera', async () => {
    const id = await cement();
    const order = await open();
    const denied = await addItem(operator, order, { product_id: id, quantity: 1, price_term: 'authorized' });
    assert.equal(denied.status, 403);
    const ok = await addItem(admin, order, { product_id: id, quantity: 1, price_term: 'authorized' });
    assert.equal(ok.body.items[0].unit_price, 31);
    const unknown = await addItem(operator, order, { product_id: id, quantity: 1, price_term: 'fiado' });
    assert.equal(unknown.status, 422);
    assert.match(unknown.body.error.fields.price_term, /Crédito à vista/);
  });
});

describe('nota assinada, filtro por pagamento e fechamento de caixa', () => {
  it('nota assinada exige cliente', async () => {
    const id = await product({ price: 15 });
    const order = await open();
    await addItem(operator, order, { product_id: id, quantity: 1 });
    const denied = await complete(operator, order, { payments: [{ method: 'signed_note', amount: 15 }] });
    assert.equal(denied.status, 422);
    assert.equal(denied.body.error.fields.customer_id, 'Venda com nota assinada precisa de cliente');
  });

  it('filtra a lista por forma de pagamento e mostra as formas de cada venda', async () => {
    const id = await product({ price: 30 });
    const order = await open();
    await addItem(operator, order, { product_id: id, quantity: 1 });
    await complete(operator, order, { payments: [{ method: 'pix', amount: 10 }, { method: 'debit', amount: 20 }] });
    const pix = (await operator.request('/api/orders?payment=pix&status=completed')).body.items;
    assert.ok(pix.some((o) => o.id === order));
    assert.equal(pix.find((o) => o.id === order).payments, 'Débito, Pix');
    const credit = (await operator.request('/api/orders?payment=credit')).body.items;
    assert.ok(!credit.some((o) => o.id === order));
  });

  it('fecha o caixa do dia por forma de pagamento, com o troco e as canceladas', async () => {
    const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
    const before = (await admin.request(`/api/orders/cash-closing?date=${today}`)).body;
    const id = await product({ price: 40 });
    const sold = await open();
    await addItem(operator, sold, { product_id: id, quantity: 1 });
    await complete(operator, sold, { payments: [{ method: 'cash', amount: 40, amount_received: 50 }] });
    const canceled = await open();
    await operator.request(`/api/orders/${canceled}/cancel`, { method: 'POST', body: {} });

    const { status, body } = await admin.request(`/api/orders/cash-closing?date=${today}`);
    assert.equal(status, 200);
    assert.equal(body.date, today);
    assert.equal(body.totals.orders, before.totals.orders + 1);
    assert.equal(body.totals.total, before.totals.total + 40);
    const cash = body.payments.find((p) => p.code === 'cash');
    const cashBefore = before.payments.find((p) => p.code === 'cash');
    assert.equal(cash.total, (cashBefore?.total ?? 0) + 40);
    assert.equal(cash.change, (cashBefore?.change ?? 0) + 10);
    assert.equal(body.canceled.orders, before.canceled.orders + 1);
    assert.deepEqual(body.orders.find((o) => o.id === sold).payments, [{ name: 'Dinheiro', amount: 40 }]);
    assert.equal((await admin.request('/api/orders/cash-closing?date=2001-01-01')).body.totals.orders, 0);
    assert.equal((await admin.request('/api/orders/cash-closing?date=ontem')).status, 422);
  });
});

describe('taxa de entrega', () => {
  it('soma no total, fica fora da margem e não conta como desconto', async () => {
    const id = await product({ price: 100, cost: 60 });
    const order = await open();
    await addItem(operator, order, { product_id: id, quantity: 1 });
    const r = await operator.request(`/api/orders/${order}`, { method: 'PATCH', body: { discount: 5, delivery_fee: '15,50' } });
    assert.equal(r.status, 200);
    assert.deepEqual([r.body.subtotal, r.body.discount, r.body.delivery_fee, r.body.total], [100, 5, 15.5, 110.5]);
    // Mudar o item recalcula e mantém a taxa.
    const more = await addItem(operator, order, { product_id: id, quantity: 1 });
    assert.deepEqual([more.body.delivery_fee, more.body.total], [15.5, 210.5]);
    assert.equal((await operator.request(`/api/orders/${order}`, { method: 'PATCH', body: { delivery_fee: -1 } })).status, 422);
    assert.equal((await complete(operator, order, { payments: [{ method: 'cash', amount: 195 }] })).status, 422);
    const done = await complete(operator, order, { payments: [{ method: 'cash', amount: 210.5 }] });
    assert.equal(done.status, 200);
    assert.equal((await admin.request(`/api/orders/${order}`)).body.margin.revenue, 195);
  });
});

describe('excluir venda', () => {
  it('só o admin exclui; a finalizada devolve o estoque e some das listas', async () => {
    const id = await product({ price: 10, stock: 5 });
    const order = await open();
    await addItem(operator, order, { product_id: id, quantity: 2 });
    assert.equal((await complete(operator, order, { payments: [{ method: 'cash', amount: 20 }] })).status, 200);
    assert.equal(await stockOf(id), 3);
    assert.equal((await operator.request(`/api/orders/${order}`, { method: 'DELETE', body: { reason: 'teste' } })).status, 403);
    assert.equal((await admin.request(`/api/orders/${order}`, { method: 'DELETE', body: {} })).status, 422);
    assert.equal((await admin.request(`/api/orders/${order}`, { method: 'DELETE', body: { reason: 'lançada errado' } })).status, 204);
    assert.equal(await stockOf(id), 5);
    assert.equal((await admin.request(`/api/orders/${order}`)).status, 404);
    assert.ok(!(await admin.request('/api/orders?per_page=200')).body.items.some((o) => o.id === order));
    assert.ok(!(await admin.request('/api/orders/cash-closing')).body.orders.some((o) => o.id === order));

    // Aberta e cancelada também saem; a cancelada não mexe no estoque de novo.
    const open2 = await open();
    assert.equal((await admin.request(`/api/orders/${open2}`, { method: 'DELETE', body: { reason: 'sobrou' } })).status, 204);
    const canceled = await open();
    await addItem(operator, canceled, { product_id: id, quantity: 1 });
    await complete(operator, canceled, { payments: [{ method: 'cash', amount: 10 }] });
    await admin.request(`/api/orders/${canceled}/cancel`, { method: 'POST', body: { reason: 'desistiu' } });
    assert.equal((await admin.request(`/api/orders/${canceled}`, { method: 'DELETE', body: { reason: 'limpeza' } })).status, 204);
    assert.equal(await stockOf(id), 5);
  });
});

describe('busca na lista de vendas', () => {
  it('acha pelo número, pelo nome do cliente, pelo CPF e pelo valor; o resumo soma só as finalizadas', async () => {
    const item = await product({ price: 123.45 });
    const customer = await operator.request('/api/customers', { method: 'POST', body: { type: 'PF', name: 'Jéssica Buscável', document: '529.982.247-25' } });
    const order = await open(operator, { customer_id: customer.body.id });
    await addItem(operator, order, { product_id: item, quantity: 1 });
    await complete(operator, order, { payments: [{ method: 'pix', amount: 123.45 }] });
    const { number } = (await operator.request(`/api/orders/${order}`)).body;
    const found = async (q) => (await operator.request(`/api/orders?q=${encodeURIComponent(q)}`)).body.items.map((o) => o.id);

    assert.deepEqual(await found(String(number)), [order]);
    assert.ok((await found('jessica busc')).includes(order), 'nome sem acento e pela metade');
    assert.ok((await found('52998224725')).includes(order), 'CPF só com dígitos');
    assert.ok((await found('529.982.247-25')).includes(order), 'CPF com pontuação');
    assert.ok((await found('123,45')).includes(order), 'valor com vírgula');
    assert.ok((await found('R$ 123.45')).includes(order), 'valor com R$ e ponto');
    assert.deepEqual(await found('ninguém com esse nome'), []);

    const open2 = await open(operator, { customer_id: customer.body.id });
    await addItem(operator, open2, { product_id: item, quantity: 1 });
    const r = (await operator.request('/api/orders?q=jessica%20buscavel')).body;
    assert.equal(r.total, 2);
    assert.deepEqual(r.summary, { completed: 1, amount: 123.45 });
  });
});
