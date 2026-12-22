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
async function newProduct(reserve = 0) {
  const r = await admin.request('/api/products', {
    method: 'POST',
    body: { sku: `P-${++sequence}`, name: `Produto ${sequence}`, counter_reserve: reserve },
  });
  return r.body.id;
}
const post = (who, body) => who.request('/api/stock/movements', { method: 'POST', body });
const product = async (id) => (await admin.request(`/api/products/${id}`)).body;

describe('movimentações', () => {
  it('entrada soma, saída subtrai e o online desconta a reserva', async () => {
    const id = await newProduct(3);
    assert.equal((await post(operator, { product_id: id, type: 'in', quantity: '10,5' })).status, 201);
    const r = await post(operator, { product_id: id, type: 'out', quantity: 2.5 });
    assert.equal(r.body.stock, 8);
    assert.equal(r.body.movement.quantity, -2.5);
    const p = await product(id);
    assert.equal(p.stock, 8);
    assert.equal(p.available_online, 5);
  });

  it('recusa saída maior que o estoque', async () => {
    const id = await newProduct();
    await post(operator, { product_id: id, type: 'in', quantity: 1 });
    const r = await post(operator, { product_id: id, type: 'out', quantity: 2 });
    assert.equal(r.status, 409);
    assert.match(r.body.error.message, /há 1, saída de 2/);
  });

  it('só o admin força estoque negativo, e com motivo', async () => {
    const id = await newProduct();
    assert.equal((await post(operator, { product_id: id, type: 'out', quantity: 1, force: true, reason: 'x' })).status, 403);
    assert.equal((await post(admin, { product_id: id, type: 'out', quantity: 1, force: true })).status, 422);
    const r = await post(admin, { product_id: id, type: 'out', quantity: 1, force: true, reason: 'venda sem nota de entrada' });
    assert.equal(r.status, 201);
    assert.equal(r.body.movement.forced, true);
    assert.equal(r.body.stock, -1);
  });

  it('ajuste é só do admin, com motivo, e aceita valor negativo', async () => {
    const id = await newProduct();
    assert.equal((await post(operator, { product_id: id, type: 'adjustment', quantity: 5, reason: 'x' })).status, 403);
    assert.equal((await post(admin, { product_id: id, type: 'adjustment', quantity: 5 })).status, 422);
    await post(admin, { product_id: id, type: 'adjustment', quantity: 5, reason: 'estoque inicial' });
    const r = await post(admin, { product_id: id, type: 'adjustment', quantity: -2, reason: 'quebra' });
    assert.equal(r.body.stock, 3);
  });

  it('valida a entrada', async () => {
    const r = await post(operator, { product_id: 'x', type: 'doacao', quantity: -1 });
    assert.equal(r.status, 422);
    assert.deepEqual(Object.keys(r.body.error.fields).sort(), ['product_id', 'quantity', 'type']);
    const negative = await post(operator, { product_id: 1, type: 'in', quantity: -1 });
    assert.deepEqual(Object.keys(negative.body.error.fields), ['quantity']);
    assert.equal((await post(operator, { product_id: 999999, type: 'in', quantity: 1 })).status, 404);
  });

  it('duas saídas simultâneas do último item: só uma passa', async () => {
    const id = await newProduct();
    await post(operator, { product_id: id, type: 'in', quantity: 1 });
    const responses = await Promise.all([
      post(operator, { product_id: id, type: 'out', quantity: 1 }),
      post(admin, { product_id: id, type: 'out', quantity: 1 }),
    ]);
    assert.deepEqual(responses.map((r) => r.status).sort(), [201, 409]);
    assert.equal((await product(id)).stock, 0);
  });

  it('saída que esperou a trava usa o saldo de depois da espera', async () => {
    const id = await newProduct();
    await post(operator, { product_id: id, type: 'in', quantity: 1 });
    const other = await ctx.pool.connect();
    try {
      await other.query('BEGIN');
      await other.query('SELECT 1 FROM products WHERE id = $1 FOR UPDATE', [id]);
      const waiting = post(operator, { product_id: id, type: 'out', quantity: 1 });
      const blocked = `SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`;
      const limit = Date.now() + 5000;
      while (!(await ctx.pool.query(blocked)).rowCount) assert.ok(Date.now() < limit, 'a saída não chegou a esperar a trava');
      await other.query("INSERT INTO stock_movements (product_id, type, quantity, user_id) VALUES ($1, 'out', -1, $2)", [id, admin.id]);
      await other.query('COMMIT');
      assert.equal((await waiting).status, 409);
    } finally {
      other.release(true);
    }
    assert.equal((await product(id)).stock, 0);
  });

  it('histórico por produto, do mais novo para o mais antigo, com quem lançou', async () => {
    const id = await newProduct();
    await post(operator, { product_id: id, type: 'in', quantity: 4 });
    await post(operator, { product_id: id, type: 'out', quantity: 1 });
    const r = await operator.request(`/api/stock/movements?product_id=${id}`);
    assert.equal(r.body.total, 2);
    assert.deepEqual(r.body.items.map((m) => m.type), ['out', 'in']);
    assert.equal(r.body.items[0].user, 'operator 2');
  });

  it('auditoria: saldo depois de cada lançamento e filtros por tipo, usuário, produto e dia', async () => {
    const id = await newProduct();
    const sku = `P-${sequence}`;
    const first = await post(operator, { product_id: id, type: 'in', quantity: 10 });
    await post(admin, { product_id: id, type: 'out', quantity: 3 });
    const list = async (query) => (await admin.request(`/api/stock/movements?${new URLSearchParams(query)}`)).body;
    assert.deepEqual((await list({ product_id: id })).items.map((m) => m.balance), [7, 10]);
    const byType = await list({ q: sku, type: 'out' });
    assert.deepEqual(byType.items.map((m) => [m.quantity, m.balance]), [[-3, 7]]);
    assert.equal((await list({ q: sku, user_id: first.body.movement.user_id })).total, 1);
    const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
    assert.equal((await list({ q: sku, from: today, to: today })).total, 2);
    assert.equal((await list({ q: sku, to: '2000-01-01' })).total, 0);
  });

  it('filtro below na lista de produtos', async () => {
    const id = await newProduct();
    await post(operator, { product_id: id, type: 'in', quantity: 2 });
    const low = (await operator.request('/api/products?below=3&per_page=200')).body.items;
    assert.ok(low.some((p) => p.id === id));
    assert.ok(low.every((p) => p.stock < 3));
  });
});
