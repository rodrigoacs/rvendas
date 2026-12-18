import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from '../test-support/app.js';

let ctx;
let admin;
const ids = {};
before(async () => {
  ctx = await startApp();
  admin = await ctx.loginAs('admin');
  const product = async (sku, name, brand) =>
    (await ctx.pool.query('INSERT INTO products (sku, name, brand, unit, price) VALUES ($1, $2, $3, $4, 10) RETURNING id', [sku, name, brand, 'UN'])).rows[0].id;
  ids.cement = await product('P1', 'CIMENTO', 'CSN');
  ids.sand = await product('P2', 'AREIA', null);
  ids.customer = (await ctx.pool.query("INSERT INTO customers (type, name) VALUES ('PF', 'Maria') RETURNING id")).rows[0].id;
  // Período atual (março) e anterior (fevereiro), mais 3 compras antigas da Maria para ela aparecer como sumida.
  const sales = [
    [1, '2026-03-02', 'Ana', ids.customer, [[ids.cement, 2, 100], [ids.sand, 1, 20]]],
    [2, '2026-03-09', 'Bia', null, [[ids.sand, 3, 60]]],
    [3, '2026-02-10', 'Ana', null, [[ids.cement, 1, 50]]],
    [4, '2025-10-01', 'Ana', ids.customer, [[ids.sand, 1, 10]]],
    [5, '2025-10-02', 'Ana', ids.customer, [[ids.sand, 1, 10]]],
  ];
  for (const [id, day, seller, customer, items] of sales) {
    await ctx.pool.query('INSERT INTO legacy_sales (id, sold_on, sold_at_time, seller, customer_id) VALUES ($1, $2, $3, $4, $5)', [id, day, `${8 + id}:30`, seller, customer]);
    for (const [k, [product, quantity, total]] of items.entries()) {
      await ctx.pool.query('INSERT INTO legacy_sale_items (id, sale_id, product_id, quantity, total) VALUES ($1, $2, $3, $4, $5)', [id * 10 + k, id, product, quantity, total]);
    }
  }
});
after(() => ctx.stop());

const board = (query = '') => admin.request(`/api/analytics?from=2026-03-01&to=2026-03-31${query}`);

describe('painel de desempenho', () => {
  it('soma o período e compara com o anterior de mesmo tamanho', async () => {
    const { status, body } = await board();
    assert.equal(status, 200);
    assert.deepEqual(body.totals, { revenue: 180, sales: 2, items: 3, customers: 1 });
    // Só vendas do sistema antigo, sem custo: nada entra na margem.
    assert.deepEqual(body.margin, { revenue: 0, cost: 0, missing_cost: 0 });
    assert.equal(body.previous.from, '2026-01-29');
    assert.equal(body.previous.to, '2026-02-28');
    assert.equal(body.previous.revenue, 50);
    assert.equal(body.granularity, 'day');
    assert.equal(body.series.length, 31);
    assert.deepEqual(body.series.find((p) => p.period === '2026-03-09'), { period: '2026-03-09', revenue: 60, sales: 1 });
    assert.deepEqual(body.products.map((p) => [p.name, p.revenue]), [['CIMENTO', 100], ['AREIA', 80]]);
    assert.deepEqual(body.brands.map((b) => b.name), ['CSN']);
    assert.deepEqual(body.sellers.map((s) => [s.name, s.revenue]), [['Ana', 120], ['Bia', 60]]);
    assert.deepEqual(body.hours.map((h) => [h.hour, h.revenue, h.sales]), [[9, 120, 1], [10, 60, 1]]);
    assert.deepEqual(body.abc, { products_sold: 2, products_80: 2 });
    assert.deepEqual(body.range, { first: '2025-10-01', last: '2026-03-09' });
  });

  it('filtra por marca, vendedor, produto e cliente, com o nome do filtro', async () => {
    assert.equal((await board('&brand=CSN')).body.totals.revenue, 100);
    assert.equal((await board('&seller=Bia')).body.totals.revenue, 60);
    const all = (await admin.request('/api/analytics?from=all&to=2026-03-31')).body;
    assert.equal(all.filters.from, '2025-10-01');
    assert.equal(all.totals.revenue, 250);
    const byProduct = (await board(`&product_id=${ids.sand}`)).body;
    assert.equal(byProduct.totals.revenue, 80);
    assert.equal(byProduct.filters.product_name, 'AREIA');
    const byCustomer = (await board(`&customer_id=${ids.customer}`)).body;
    assert.equal(byCustomer.totals.revenue, 120);
    assert.equal(byCustomer.filters.customer_name, 'Maria');
  });

  it('conta clientes novos, produtos em alta e em queda', async () => {
    const { body } = await board();
    // Maria comprou antes de março: não é nova.
    assert.equal(body.new_customers, 0);
    assert.deepEqual(body.movers.up.map((m) => [m.name, m.before, m.now]), [['AREIA', 0, 80], ['CIMENTO', 50, 100]]);
    assert.deepEqual(body.movers.down, []);
    assert.deepEqual(body.payments, []);
  });

  it('lista as vendas de um cliente e de um produto', async () => {
    const byCustomer = (await admin.request(`/api/analytics/sales?from=2025-01-01&to=2026-12-31&customer_id=${ids.customer}`)).body;
    assert.equal(byCustomer.total, 3);
    assert.deepEqual(byCustomer.items[0], {
      sale_key: 'sic-1', sold_on: '2026-03-02', seller: 'Ana', customer_id: ids.customer, revenue: 120, items: 2,
      products: '2 UN CIMENTO · 1 UN AREIA', customer: 'Maria', order_id: null, number: null,
    });
    const byProduct = (await admin.request(`/api/analytics/sales?from=2026-03-01&to=2026-03-31&product_id=${ids.sand}`)).body;
    assert.deepEqual(byProduct.items.map((s) => [s.sale_key, s.revenue, s.products]), [['sic-2', 60, '3 UN AREIA'], ['sic-1', 20, '1 UN AREIA']]);
  });

  it('a aba Sistema antigo de Vendas lista só o SIC, para qualquer usuário logado', async () => {
    const operator = await ctx.loginAs('operator');
    const all = (await operator.request('/api/orders/legacy')).body;
    assert.deepEqual(all.items.map((s) => s.sale_key), ['sic-2', 'sic-1', 'sic-3', 'sic-5', 'sic-4']);
    assert.deepEqual((await operator.request('/api/orders/legacy?customer=MARIA')).body.items.map((s) => s.sale_key), ['sic-1', 'sic-5', 'sic-4']);
    assert.deepEqual((await operator.request('/api/orders/legacy?number=3')).body.items.map((s) => s.revenue), [50]);
    assert.equal((await operator.request('/api/orders/legacy?from=2026-03-01&to=2026-03-05')).body.total, 1);
    assert.equal((await operator.request('/api/orders/legacy?from=amanha')).status, 422);
  });

  it('lista quem comprou 3 vezes ou mais e sumiu há mais de 3 meses', async () => {
    const { body } = await admin.request('/api/analytics?from=2026-06-01&to=2026-07-15');
    assert.deepEqual(body.dormant.map((c) => [c.name, c.sales, c.last_sale]), [['Maria', 3, '2026-03-02']]);
    assert.deepEqual(body.totals, { revenue: 0, sales: 0, items: 0, customers: 0 });
  });

  it('valida o período e é só do admin', async () => {
    const wrong = await admin.request('/api/analytics?from=2026-04-01&to=2026-03-01');
    assert.equal(wrong.status, 422);
    assert.ok(wrong.body.error.fields.from);
    const operator = await ctx.loginAs('operator');
    assert.equal((await operator.request('/api/analytics')).status, 403);
  });
});
