import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from '../test-support/app.js';

let ctx;
let admin;
let operator;
let other; // operador de outra loja
before(async () => {
  ctx = await startApp();
  admin = await ctx.loginAs('admin');
  operator = await ctx.loginAs('operator');
  const branch2 = (await admin.request('/api/branches', { method: 'POST', body: { name: 'Centro' } })).body.id;
  other = await ctx.loginAs('operator', { branchId: branch2 });
});
after(() => ctx.stop());

let sequence = 0;
/** Venda finalizada de `total` com `note` na nota assinada e o resto em dinheiro. Devolve a nota. */
async function sale(total, note) {
  const product = (await admin.request('/api/products', { method: 'POST', body: { sku: `N-${++sequence}`, name: `Produto ${sequence}`, price: total } })).body;
  await admin.request('/api/stock/movements', { method: 'POST', body: { product_id: product.id, type: 'in', quantity: 1 } });
  const customer = (await operator.request('/api/customers', { method: 'POST', body: { type: 'PF', name: `(TESTE) Cliente ${sequence}` } })).body;
  const order = (await operator.request('/api/orders', { method: 'POST', body: { customer_id: customer.id } })).body.id;
  await operator.request(`/api/orders/${order}/items`, { method: 'POST', body: { product_id: product.id, quantity: 1 } });
  const payments = [{ method: 'signed_note', amount: note }, ...(total > note ? [{ method: 'cash', amount: total - note }] : [])];
  assert.equal((await operator.request(`/api/orders/${order}/complete`, { method: 'POST', body: { payments } })).status, 200);
  const list = (await operator.request(`/api/signed-notes?q=${encodeURIComponent(customer.name)}`)).body;
  return { order, note: list.items[0] };
}
const receive = (who, id, body) => who.request(`/api/signed-notes/${id}/payments`, { method: 'POST', body });

describe('nota assinada', () => {
  it('recebe em partes até quitar, sem passar do que falta', async () => {
    const { note } = await sale(100, 80);
    assert.deepEqual([note.amount, note.paid, note.balance], [80, 0, 80]);
    const first = await receive(operator, note.id, { amount: '30,50', method: 'pix' });
    assert.equal(first.status, 201);
    assert.deepEqual([first.body.paid, first.body.balance, first.body.payments.length], [30.5, 49.5, 1]);
    assert.equal((await receive(operator, note.id, { amount: 49.51, method: 'cash' })).status, 422);
    assert.equal((await receive(operator, note.id, { amount: 10, method: 'signed_note' })).status, 422);
    assert.equal((await receive(operator, note.id, { amount: 49.5, method: 'cash' })).body.balance, 0);
    const open = (await operator.request('/api/signed-notes')).body.items.map((n) => n.id);
    const paid = (await operator.request('/api/signed-notes?status=paid')).body.items.map((n) => n.id);
    assert.ok(!open.includes(note.id) && paid.includes(note.id));
  });

  it('o recebimento entra no fechamento do dia, e o estorno tira', async () => {
    const { note } = await sale(40, 40);
    const done = (await receive(operator, note.id, { amount: 25, method: 'cash' })).body;
    const closing = async () => (await operator.request('/api/orders/cash-closing')).body.note_payments.find((p) => p.code === 'cash')?.total ?? 0;
    const before = await closing();
    assert.ok(before >= 25);
    assert.equal((await operator.request(`/api/signed-notes/${note.id}/payments/${done.payments[0].id}/cancel`, { method: 'POST' })).status, 403);
    const undone = await admin.request(`/api/signed-notes/${note.id}/payments/${done.payments[0].id}/cancel`, { method: 'POST' });
    assert.deepEqual([undone.status, undone.body.balance], [200, 40]);
    assert.equal(await closing(), before - 25);
  });

  it('cada loja vê só as próprias notas', async () => {
    const { note } = await sale(20, 20);
    assert.equal((await other.request(`/api/signed-notes/${note.id}`)).status, 404);
    assert.equal((await receive(other, note.id, { amount: 5, method: 'cash' })).status, 404);
    assert.ok(!(await other.request('/api/signed-notes?status=all')).body.items.some((n) => n.id === note.id));
  });

  it('venda com recebimento não é cancelada antes do estorno', async () => {
    const { order, note } = await sale(30, 30);
    await receive(admin, note.id, { amount: 10, method: 'cash' });
    const r = await admin.request(`/api/orders/${order}/cancel`, { method: 'POST', body: { reason: 'teste' } });
    assert.equal(r.status, 409);
  });
});
