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
});
after(() => ctx.stop());

let sequence = 0;
async function productWithStock(quantity) {
  const p = await admin.request('/api/products', { method: 'POST', body: { sku: `INV-${++sequence}`, name: `Item ${sequence}` } });
  if (quantity) {
    await admin.request('/api/stock/movements', { method: 'POST', body: { product_id: p.body.id, type: 'in', quantity } });
  }
  return p.body.id;
}
const stock = async (id) => (await admin.request(`/api/products/${id}`)).body.stock;
const count = (who, inv, product, body) => who.request(`/api/inventories/${inv}/items/${product}`, { method: 'PUT', body });
const open = () => admin.request('/api/inventories', { method: 'POST', body: { description: 'Contagem geral' } });

describe('inventário', () => {
  it('só o admin abre, e só um aberto por vez', async () => {
    assert.equal((await operator.request('/api/inventories', { method: 'POST', body: {} })).status, 403);
    const inv = await open();
    assert.equal(inv.status, 201);
    const other = await open();
    assert.equal(other.status, 409);
    assert.match(other.body.error.message, new RegExp(`nº ${inv.body.id}`));
    await admin.request(`/api/inventories/${inv.body.id}/cancel`, { method: 'POST' });
  });

  it('conta, reconta, mostra a prévia e fecha ajustando só quem tem diferença', async () => {
    const surplus = await productWithStock(10);
    const exact = await productWithStock(5);
    const short = await productWithStock('7,5');
    const notCounted = await productWithStock(3);
    const inv = (await open()).body.id;

    await count(operator, inv, surplus, { quantity: 11, section: 'Corredor 1' });
    await count(operator, inv, surplus, { quantity: 12, section: 'Corredor 2' });
    await count(operator, inv, exact, { quantity: 5 });
    await count(operator, inv, short, { quantity: '7,25' });

    const preview = (await operator.request(`/api/inventories/${inv}`)).body;
    assert.equal(preview.items.length, 3);
    assert.equal(preview.with_difference, 2);
    const item = preview.items.find((i) => i.product_id === surplus);
    assert.deepEqual([item.counted, item.current_stock, item.difference, item.section], [12, 10, 2, 'Corredor 2']);
    assert.equal(preview.items.find((i) => i.product_id === short).difference, -0.25);

    assert.equal((await operator.request(`/api/inventories/${inv}/close`, { method: 'POST' })).status, 403);
    const closed = await admin.request(`/api/inventories/${inv}/close`, { method: 'POST' });
    assert.equal(closed.body.status, 'closed');
    assert.equal(closed.body.adjustments, 2);

    assert.deepEqual([await stock(surplus), await stock(exact), await stock(short), await stock(notCounted)], [12, 5, 7.25, 3]);
    const movements = (await admin.request(`/api/stock/movements?product_id=${exact}`)).body.items;
    assert.deepEqual(movements.map((m) => m.type), ['in']);

    assert.equal((await count(operator, inv, surplus, { quantity: 1 })).status, 409);
    assert.equal((await admin.request(`/api/inventories/${inv}/close`, { method: 'POST' })).status, 409);
  });

  it('cancelar não mexe no estoque', async () => {
    const p = await productWithStock(4);
    const inv = (await open()).body.id;
    await count(operator, inv, p, { quantity: 0 });
    const r = await admin.request(`/api/inventories/${inv}/cancel`, { method: 'POST' });
    assert.equal(r.body.status, 'canceled');
    assert.equal(await stock(p), 4);
  });

  it('valida a contagem e o produto', async () => {
    const inv = (await open()).body.id;
    assert.equal((await count(operator, inv, 999999, { quantity: 1 })).status, 404);
    assert.equal((await count(operator, inv, await productWithStock(0), { quantity: -1 })).status, 422);
    assert.equal((await count(operator, 999999, 1, { quantity: 1 })).status, 404);
    const list = await operator.request('/api/inventories?status=open');
    assert.deepEqual(list.body.items.map((i) => i.id), [inv]);
  });
});
