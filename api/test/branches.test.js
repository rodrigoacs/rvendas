import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from '../test-support/app.js';

let ctx;
let admin;
let centro;
let taquaral;
let main;
let other;
before(async () => {
  ctx = await startApp();
  admin = await ctx.loginAs('admin');
  main = (await admin.request('/api/branches')).body[0];
  other = (await admin.request('/api/branches', { method: 'POST', body: { name: 'Taquaral', address: 'Av. Heitor Penteado, 820', phone: '1932346789' } })).body;
  centro = await ctx.loginAs('operator');
  taquaral = await ctx.loginAs('operator', { branchId: other.id });
});
after(() => ctx.stop());

const open = async (who) => (await who.request('/api/orders', { method: 'POST', body: { notes: 'teste' } })).body;

describe('lojas', () => {
  it('só o admin cadastra e edita loja; nome repetido é recusado', async () => {
    assert.equal((await centro.request('/api/branches', { method: 'POST', body: { name: 'X' } })).status, 403);
    assert.equal((await admin.request('/api/branches', { method: 'POST', body: { name: 'Taquaral' } })).status, 409);
    assert.equal((await admin.request('/api/branches', { method: 'POST', body: {} })).status, 422);
    const r = await admin.request(`/api/branches/${other.id}`, { method: 'PATCH', body: { whatsapp: '19999990000' } });
    assert.equal(r.body.whatsapp, '19999990000');
    assert.equal((await centro.request('/api/branches')).body.length, 2);
  });

  it('o login e a sessão trazem a loja do usuário', async () => {
    const me = (await taquaral.request('/api/auth/me')).body.user;
    assert.deepEqual([me.branch_id, me.branch_name], [other.id, 'Taquaral']);
  });

  it('a venda fica na loja de quem abriu, com endereço da loja para a notinha', async () => {
    const order = await open(taquaral);
    assert.equal(order.branch_id, other.id);
    assert.equal(order.branch.address, 'Av. Heitor Penteado, 820');
  });

  it('o operador não vê nem mexe em venda de outra loja; o admin vê todas e filtra', async () => {
    const a = await open(centro);
    const b = await open(taquaral);
    assert.equal((await taquaral.request(`/api/orders/${a.id}`)).status, 404);
    assert.equal((await taquaral.request(`/api/orders/${a.id}`, { method: 'PATCH', body: { notes: 'x' } })).status, 404);
    assert.equal((await taquaral.request(`/api/orders/${a.id}/cancel`, { method: 'POST', body: {} })).status, 404);
    const ids = async (who, q = '') => (await who.request(`/api/orders?per_page=100${q}`)).body.items.map((o) => o.id);
    assert.ok((await ids(taquaral)).includes(b.id) && !(await ids(taquaral)).includes(a.id));
    assert.ok((await ids(taquaral, `&branch_id=${main.id}`)).every((id) => id !== a.id), 'operador não escapa pelo filtro');
    assert.ok((await ids(admin)).includes(a.id) && (await ids(admin)).includes(b.id));
    assert.deepEqual(await ids(admin, `&branch_id=${other.id}`), (await ids(taquaral)));
  });

  it('usuário muda de loja; loja inexistente é recusada', async () => {
    const u = (await admin.request('/api/users', { method: 'POST', body: { name: 'Novo', login: 'novo', role: 'operator', password: 'senha-longa', branch_id: other.id } })).body;
    assert.equal(u.branch_id, other.id);
    const bad = await admin.request(`/api/users/${u.id}`, { method: 'PATCH', body: { branch_id: 999999 } });
    assert.equal(bad.status, 422);
    assert.ok(bad.body.error.fields.branch_id);
    const list = (await admin.request('/api/users?q=novo')).body.items;
    assert.equal(list[0].branch_name, 'Taquaral');
  });

  it('relatório de margem filtra por loja', async () => {
    const p = (await admin.request('/api/products', { method: 'POST', body: { sku: 'L-1', name: 'Areia', price: 10, cost: 6 } })).body.id;
    await admin.request('/api/stock/movements', { method: 'POST', body: { product_id: p, type: 'in', quantity: 10 } });
    for (const who of [centro, taquaral]) {
      const o = (await who.request('/api/orders', { method: 'POST', body: { notes: 'margem' } })).body.id;
      await who.request(`/api/orders/${o}/items`, { method: 'POST', body: { product_id: p, quantity: 1 } });
      assert.equal((await who.request(`/api/orders/${o}/complete`, { method: 'POST', body: { payments: [{ method: 'pix', amount: 10 }] } })).status, 200);
    }
    const report = async (q = '') => (await admin.request(`/api/reports/margin${q}`)).body;
    assert.deepEqual((await report(`?branch_id=${other.id}`)).orders.map((o) => o.branch), ['Taquaral']);
    assert.deepEqual((await report(`?branch_id=${main.id}`)).orders.map((o) => o.branch), [main.name]);
    assert.equal((await report()).total.orders, 2);
    assert.equal((await report(`?branch_id=${other.id}`)).total.margin, 4);
  });
});
