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

  it('trocar o cliente de venda finalizada depende da permissão, negada por padrão', async () => {
    await grant([]);
    const product = (await admin.request('/api/products', { method: 'POST', body: { sku: 'P-C1', name: 'Cimento', price: 10 } })).body;
    await admin.request('/api/stock/movements', { method: 'POST', body: { product_id: product.id, type: 'in', quantity: 5 } });
    const customer = async (name) => (await seller.request('/api/customers', { method: 'POST', body: { type: 'PF', name } })).body.id;
    const [ana, bia] = [await customer('(TESTE) Ana'), await customer('(TESTE) Bia')];
    const sale = async (customer_id, method) => {
      const id = (await seller.request('/api/orders', { method: 'POST', body: { customer_id } })).body.id;
      await seller.request(`/api/orders/${id}/items`, { method: 'POST', body: { product_id: product.id, quantity: 1 } });
      assert.equal((await seller.request(`/api/orders/${id}/complete`, { method: 'POST', body: { payments: [{ method, amount: 10 }] } })).status, 200);
      return id;
    };
    const change = (id, customer_id) => seller.request(`/api/orders/${id}/customer`, { method: 'PATCH', body: { customer_id } });

    const paid = await sale(ana, 'pix');
    assert.equal((await change(paid, bia)).status, 403);

    await grant(['change_sale_customer']);
    const r = await change(paid, bia);
    assert.equal(r.status, 200);
    assert.equal(r.body.customer.id, bia);
    assert.equal(r.body.customer_changed_by, seller.id);
    assert.equal((await change(paid, null)).body.customer, null);

    // Nota assinada fica com cliente; venda em aberto troca pela própria venda.
    const note = await sale(ana, 'signed_note');
    assert.equal((await change(note, null)).body.error.fields.customer_id, 'Venda com nota assinada precisa de cliente');
    assert.equal((await change(note, bia)).status, 200);
    const open = (await seller.request('/api/orders', { method: 'POST', body: { customer_id: ana } })).body.id;
    assert.equal((await change(open, bia)).status, 409);
    // No banco, a finalizada continua travada para o resto (total, vendedor, observações).
    await assert.rejects(ctx.pool.query("UPDATE orders SET notes = 'x' WHERE id = $1", [paid]), /finalizado/);
    await assert.rejects(ctx.pool.query('UPDATE orders SET customer_id = $2 WHERE id = $1', [paid, ana]), /finalizado/);
  });
});
