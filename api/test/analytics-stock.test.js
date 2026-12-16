import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from '../test-support/app.js';

let ctx;
let admin;
const ids = {};
before(async () => {
  ctx = await startApp();
  admin = await ctx.loginAs('admin');
  const product = async (sku, cost, minStock = null) =>
    (await ctx.pool.query(
      "INSERT INTO products (sku, name, unit, price, cost, min_stock) VALUES ($1, $1, 'UN', 10, $2, $3) RETURNING id",
      [sku, cost, minStock],
    )).rows[0].id;
  const stockIn = (id, quantity) =>
    ctx.pool.query("INSERT INTO stock_movements (product_id, type, quantity, user_id) VALUES ($1, 'in', $2, $3)", [id, quantity, admin.id]);
  const sale = async (id, day, items) => {
    await ctx.pool.query('INSERT INTO legacy_sales (id, sold_on) VALUES ($1, $2)', [id, day]);
    for (const [k, [productId, quantity, total]] of items.entries()) {
      await ctx.pool.query('INSERT INTO legacy_sale_items (id, sale_id, product_id, quantity, total) VALUES ($1, $2, $3, $4, $5)',
        [id * 10 + k, id, productId, quantity, total]);
    }
  };

  // Curva ABC em março: 50 + 30 + 15 + 5 = 100.
  for (const [sku, revenue] of [['A1', 50], ['A2', 30], ['B1', 15], ['C1', 5]]) ids[sku] = await product(sku, null);
  await sale(1, '2026-03-02', [[ids.A1, 1, 50], [ids.A2, 1, 30], [ids.B1, 1, 15], [ids.C1, 1, 5]]);

  // Estoque: abaixo do mínimo (2 de 5), parado (10 a R$ 3, nunca vendido), cobertura baixa (3 em
  // estoque, 30 vendidos ontem: 1 por dia, 3 dias).
  ids.low = await product('BAIXO', 1, 5);
  await stockIn(ids.low, 2);
  ids.idle = await product('PARADO', 3);
  await stockIn(ids.idle, 10);
  ids.fast = await product('GIRA', 2);
  await stockIn(ids.fast, 3);
  const yesterday = (await ctx.pool.query("SELECT ((now() AT TIME ZONE 'America/Sao_Paulo')::date - 1)::text AS d")).rows[0].d;
  await sale(2, yesterday, [[ids.fast, 30, 300]]);
});
after(() => ctx.stop());

describe('curva ABC', () => {
  it('classifica pelo faturamento acumulado: quem cruza os 80% fica em A', async () => {
    const { status, body } = await admin.request('/api/analytics/abc?from=2026-03-01&to=2026-03-31');
    assert.equal(status, 200);
    assert.deepEqual(body.items.map((p) => [p.name, p.class]), [['A1', 'A'], ['A2', 'A'], ['B1', 'B'], ['C1', 'C']]);
    assert.deepEqual(body.classes.map((c) => [c.class, c.products, c.revenue]), [['A', 2, 80], ['B', 1, 15], ['C', 1, 5]]);
    const onlyB = await admin.request('/api/analytics/abc?from=2026-03-01&to=2026-03-31&class=b');
    assert.deepEqual(onlyB.body.items.map((p) => p.name), ['B1']);
    assert.equal((await admin.request('/api/analytics/abc?class=X')).status, 422);
  });

  it('exporta o CSV para o Excel, com os mesmos números', async () => {
    const r = await fetch(`${ctx.base}/api/analytics/abc.csv?from=2026-03-01&to=2026-03-31`, { headers: { cookie: admin.cookie } });
    assert.equal(r.status, 200);
    assert.match(r.headers.get('content-disposition'), /curva-abc-2026-03-01-a-2026-03-31\.csv/);
    const bytes = new Uint8Array(await r.arrayBuffer());
    assert.deepEqual([...bytes.slice(0, 3)], [0xef, 0xbb, 0xbf]); // BOM: o Excel lê os acentos
    const lines = new TextDecoder().decode(bytes).split('\r\n');
    assert.equal(lines[0], 'Posição;Classe;Produto;Marca;Unidade;Quantidade;Faturamento (R$);Participação (%);Acumulado (%)');
    assert.equal(lines[1], '1;A;A1;;UN;1;50;50;50');
    assert.equal(lines[3], '3;B;B1;;UN;1;15;15;95');
  });
});

describe('estoque', () => {
  it('lista abaixo do mínimo, parados e cobertura baixa, com o estoque a custo', async () => {
    const { status, body } = await admin.request('/api/analytics/stock');
    assert.equal(status, 200);
    const names = (list) => body.lists[list].map((p) => p.name);
    assert.deepEqual(names('below_min'), ['BAIXO']);
    assert.deepEqual(names('idle'), ['PARADO', 'BAIXO']);
    assert.deepEqual(names('coverage'), ['GIRA']);
    assert.equal(Number(body.lists.coverage[0].coverage_days), 3);
    assert.equal(Number(body.summary.value), 2 + 30 + 6);
    assert.equal(Number(body.summary.idle_value), 32);
    assert.equal(body.summary.below_min, 1);
    assert.equal(body.idle_days, 90);
  });

  it('exporta cada lista e recusa lista desconhecida', async () => {
    const r = await fetch(`${ctx.base}/api/analytics/stock.csv?list=idle`, { headers: { cookie: admin.cookie } });
    assert.equal(r.status, 200);
    assert.match(await r.text(), /PARADO;;UN;10;;;;;3;30/);
    assert.equal((await admin.request('/api/analytics/stock.csv?list=tudo')).status, 422);
    assert.equal((await admin.request('/api/analytics/stock.csv')).status, 422);
  });
});

describe('contagem', () => {
  it('mostra a divergência do último inventário fechado, a custo', async () => {
    assert.equal((await admin.request('/api/analytics/count')).body, null);
    const inv = (await admin.request('/api/inventories', { method: 'POST', body: { description: '(TESTE) Contagem' } })).body.id;
    await admin.request(`/api/inventories/${inv}/items/${ids.idle}`, { method: 'PUT', body: { quantity: 8 } });
    await admin.request(`/api/inventories/${inv}/items/${ids.fast}`, { method: 'PUT', body: { quantity: 3 } });
    assert.equal((await admin.request(`/api/inventories/${inv}/close`, { method: 'POST' })).status, 200);

    const { body } = await admin.request('/api/analytics/count');
    assert.equal(body.counted_items, 2);
    assert.equal(body.divergent_items, 1);
    assert.equal(Number(body.losses), -6);
    assert.deepEqual(body.items.map((i) => [i.name, Number(i.expected), Number(i.counted), Number(i.difference)]), [['PARADO', 10, 8, -2]]);
  });

  it('é só do admin', async () => {
    const operator = await ctx.loginAs('operator');
    assert.equal((await operator.request('/api/analytics/stock')).status, 403);
  });
});
