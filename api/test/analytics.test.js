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

  it('conta as entradas de estoque por quem lançou, no período e com os filtros', async () => {
    const op = await ctx.loginAs('operator');
    const names = Object.fromEntries((await ctx.pool.query('SELECT id, name FROM users')).rows.map((u) => [u.id, u.name]));
    const product = async (sku, brand) =>
      (await ctx.pool.query('INSERT INTO products (sku, name, brand) VALUES ($1, $1, $2) RETURNING id', [sku, brand])).rows[0].id;
    const screw = await product('ENT-1', 'Parafix');
    const nail = await product('ENT-2', null);
    const add = (user, product, type, quantity, at) =>
      ctx.pool.query('INSERT INTO stock_movements (product_id, type, quantity, reason, user_id, created_at) VALUES ($1, $2, $3, $4, $5, $6)', [product, type, quantity, 'teste', user.id, at]);
    await add(op, screw, 'in', 5, '2026-03-10T12:00:00Z');
    await add(op, screw, 'in', 2, '2026-04-01T01:00:00Z'); // ainda 31/03 na loja
    await add(op, nail, 'in', 1, '2026-04-01T12:00:00Z'); // fora do período
    await add(op, nail, 'adjustment', 9, '2026-03-10T12:00:00Z');
    await add(admin, nail, 'in', 1, '2026-03-11T12:00:00Z');
    const entries = async (q) => (await board(q)).body.stock_entries;
    const ofOp = { name: names[op.id], entries: 2, products: 1 };
    const ofAdmin = { name: names[admin.id], entries: 1, products: 1 };
    assert.deepEqual(await entries(), [ofOp, ofAdmin]);
    assert.deepEqual(await entries('&brand=Parafix'), [ofOp]);
    assert.deepEqual(await entries(`&product_id=${nail}`), [ofAdmin]);
    assert.deepEqual(await entries(`&seller=${encodeURIComponent(names[admin.id])}`), [ofAdmin]);
    assert.deepEqual(await entries('&branch_id=999999'), []);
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

describe('painel: abas novas', () => {
  it('traz meses, matriz dia × hora, vendedores do período anterior e situação dos clientes', async () => {
    const { body } = await board();
    assert.deepEqual(body.months.map((m) => [m.month, m.revenue, m.sales]), [['2026-03', 180, 2]]);
    // 02/03/2026 é segunda (1), às 9h; 09/03 também segunda, às 10h.
    assert.deepEqual(body.matrix.map((m) => [m.day, m.hour, m.revenue]).sort(), [[1, 10, 60], [1, 9, 120]]);
    assert.deepEqual(body.previous.sellers.map((s) => [s.name, s.revenue]), [['Ana', 50]]);
    // Maria comprou em 02/03, a 29 dias do fim do período.
    assert.deepEqual(body.customer_status, { active: 1, attention: 0, inactive: 0 });
  });

  it('sugere compra pela venda por dia do período', async () => {
    const { status, body } = await admin.request('/api/analytics/purchase?from=2026-03-01&to=2026-03-31&days=60');
    assert.equal(status, 200);
    const sand = body.items.find((p) => p.id === ids.sand);
    // 4 areias em 31 dias, sem estoque: 4 / 31 × 60 = 7,7 → 8.
    assert.deepEqual([sand.sold, sand.stock, sand.buy], [4, 0, 8]);
    assert.equal((await admin.request('/api/analytics/purchase?days=45')).status, 422);
  });

  it('metas por vendedor e plano de ação por mês; só o admin muda', async () => {
    const saved = await admin.request('/api/analytics/goals', { method: 'PUT', body: { month: '2026-03', seller: 'Ana', amount: '1000' } });
    assert.equal(saved.status, 200);
    assert.deepEqual(saved.body.sellers.map((s) => [s.seller, s.goal, s.revenue]), [['Ana', 1000, 120], ['Bia', null, 60]]);
    assert.equal(saved.body.days, 31);
    const cleared = await admin.request('/api/analytics/goals', { method: 'PUT', body: { month: '2026-03', seller: 'Ana', amount: '' } });
    assert.equal(cleared.body.sellers.find((s) => s.seller === 'Ana').goal, null);
    assert.equal((await admin.request('/api/analytics/goals?month=2026-13')).status, 422);

    const plan = await admin.request('/api/analytics/plan', { method: 'PUT', body: { month: '2026-03', body: 'Ligar para os clientes sumidos' } });
    assert.deepEqual([plan.status, plan.body.body], [200, 'Ligar para os clientes sumidos']);
    const operator = await ctx.loginAs('operator');
    await ctx.pool.query("UPDATE users SET permissions = '{view_analytics}' WHERE role = 'operator'");
    assert.equal((await operator.request('/api/analytics/plan?month=2026-03')).body.body, 'Ligar para os clientes sumidos');
    assert.equal((await operator.request('/api/analytics/plan', { method: 'PUT', body: { month: '2026-03', body: 'x' } })).status, 403);
  });

  it('o sistema antigo é da primeira loja; o operador vê só a loja dele', async () => {
    const first = await ctx.loginAs('operator');
    const branch2 = (await admin.request('/api/branches', { method: 'POST', body: { name: 'Outra' } })).body.id;
    const other = await ctx.loginAs('operator', { branchId: branch2 });
    await ctx.pool.query("UPDATE users SET permissions = '{view_analytics}' WHERE role = 'operator'");
    assert.equal((await first.request('/api/analytics?from=2026-03-01&to=2026-03-31')).body.totals.revenue, 180);
    const { body } = await other.request(`/api/analytics?from=2026-03-01&to=2026-03-31&branch_id=`);
    assert.deepEqual([body.totals.revenue, body.filters.branch_id], [0, branch2]);
  });

  it('filtra por origem: sistema antigo ou RVendas', async () => {
    assert.equal((await board('&source=sic')).body.totals.revenue, 180);
    assert.equal((await board('&source=rv')).body.totals.revenue, 0);
    assert.equal((await board('&source=x')).status, 422);
  });

  it('vendedor do sistema antigo ligado a um usuário aparece com o nome dele', async () => {
    const userId = (await ctx.pool.query("SELECT id FROM users WHERE role = 'admin' LIMIT 1")).rows[0].id;
    const name = (await ctx.pool.query('SELECT name FROM users WHERE id = $1', [userId])).rows[0].name;
    await ctx.pool.query("INSERT INTO legacy_seller_links (seller, user_id) VALUES ('Bia', $1)", [userId]);
    const { body } = await board();
    assert.deepEqual(body.sellers.map((s) => [s.name, s.revenue]), [['Ana', 120], [name, 60]]);
    assert.equal((await board(`&seller=${encodeURIComponent(name)}`)).body.totals.revenue, 60);
    await ctx.pool.query('DELETE FROM legacy_seller_links');
  });
});
