import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from '../test-support/app.js';

let ctx;
let admin;
let seller;
before(async () => {
  ctx = await startApp();
  admin = await ctx.loginAs('admin');
  seller = await ctx.loginAs('operator');
});
after(() => ctx.stop());

const grant = (permissions) => admin.request(`/api/users/${seller.id}`, { method: 'PATCH', body: { permissions } });

describe('permissões por usuário', () => {
  it('lista as permissões e recusa código desconhecido', async () => {
    const list = await admin.request('/api/users/permissions');
    assert.ok(list.body.some((p) => p.code === 'cancel_sale'));
    assert.equal((await grant(['voar'])).status, 422);
    assert.equal((await seller.request('/api/users/permissions')).status, 403);
  });

  it('operador novo começa com alterar preço, vender sem estoque e contar', async () => {
    const me = (await seller.request('/api/auth/me')).body.user;
    assert.deepEqual(me.permissions, ['change_price', 'sell_without_stock', 'count']);
  });

  it('cada permissão libera a sua ação na hora, sem novo login', async () => {
    const product = (await admin.request('/api/products', { method: 'POST', body: { sku: 'P-1', name: 'Areia', price: 10, cost: 6 } })).body;
    const asSeller = () => seller.request(`/api/products/${product.id}`);
    assert.equal((await asSeller()).body.cost, undefined);
    assert.equal((await seller.request('/api/analytics')).status, 403);
    assert.equal((await seller.request('/api/products', { method: 'POST', body: { sku: 'P-2', name: 'Brita' } })).status, 403);

    assert.equal((await grant(['view_cost', 'view_analytics', 'manage_products'])).status, 200);
    assert.equal((await asSeller()).body.cost, 6);
    assert.equal((await seller.request('/api/analytics')).status, 200);
    assert.equal((await seller.request('/api/products', { method: 'POST', body: { sku: 'P-2', name: 'Brita' } })).status, 201);

    // Sem "contar": a contagem do inventário fica bloqueada.
    await grant([]);
    const inv = (await admin.request('/api/inventories', { method: 'POST', body: {} })).body;
    const count = await seller.request(`/api/inventories/${inv.id}/items/${product.id}`, { method: 'PUT', body: { quantity: 1 } });
    assert.equal(count.status, 403);
    // Sem "ver custo", cadastrar produto com custo é recusado.
    await grant(['manage_products']);
    assert.equal((await seller.request('/api/products', { method: 'POST', body: { sku: 'P-3', name: 'Cal', cost: 1 } })).status, 403);
  });

  it('na venda: alterar preço e vender sem estoque dependem da permissão', async () => {
    await grant([]);
    const product = (await admin.request('/api/products', { method: 'POST', body: { sku: 'P-9', name: 'Tijolo', price: 2 } })).body;
    const order = (await seller.request('/api/orders', { method: 'POST', body: {} })).body.id;
    const item = (await seller.request(`/api/orders/${order}/items`, { method: 'POST', body: { product_id: product.id, quantity: 1 } })).body.items[0];
    const price = () => seller.request(`/api/orders/${order}/items/${item.id}`, { method: 'PATCH', body: { unit_price: 1 } });
    assert.equal((await price()).status, 403);
    const force = () => seller.request(`/api/orders/${order}/complete`, { method: 'POST', body: { payments: [{ method: 'cash', amount: 2 }], force: true, reason: 'x' } });
    assert.equal((await force()).status, 403);
    await grant(['change_price', 'sell_without_stock']);
    assert.equal((await price()).status, 200);
    assert.equal((await seller.request(`/api/orders/${order}/complete`, { method: 'POST', body: { payments: [{ method: 'cash', amount: 1 }], force: true, reason: 'x' } })).status, 200);
  });
});
