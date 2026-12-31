import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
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

const send = async (method, path, body, who = admin, headers = {}) => {
  const r = await who.request(`/api${path}`, { method, body, headers });
  assert.ok(r.status < 300, `${method} ${path}: ${r.status} ${JSON.stringify(r.body)}`);
  return r.body;
};
const audit = async (filters = {}) => (await send('GET', `/audit?${new URLSearchParams(filters)}`)).items;
const change = (item, field) => {
  const { before: b, after: a } = item.changes.find((c) => c.field === field) ?? {};
  return [b, a];
};
let sequence = 0;
const newProduct = (data = {}) => send('POST', '/products', { sku: `A-${++sequence}`, name: `Produto ${sequence}`, price: 10, ...data });

describe('auditoria', () => {
  it('guarda quem, quando, de onde e o antes e depois de cada campo', async () => {
    const { id } = await newProduct();
    const headers = { 'x-forwarded-for': '203.0.113.7, 192.168.16.22', 'user-agent': 'Teste/1' };
    await send('PATCH', `/products/${id}`, { price: 12.5, name: 'Nome novo', prices: { debit: 11 } }, admin, headers);
    const [price, product, created] = await audit({ entity: 'product', entity_id: id });
    assert.equal(product.user, 'admin 1');
    assert.equal(product.ip, '203.0.113.7');
    assert.equal(product.user_agent, 'Teste/1');
    assert.equal(product.request, `PATCH /api/products/${id}`);
    assert.ok(Date.now() - new Date(product.at) < 60_000);
    assert.deepEqual(change(product, 'price'), [10, 12.5]);
    assert.equal(product.changes.length, 2);
    assert.equal(product.label, `Nome novo · A-${sequence}`);
    assert.equal(price.table_name, 'product_prices');
    assert.equal(price.context[0].field, 'price_term');
    assert.deepEqual(change(price, 'price'), [null, 11]);
    assert.equal(price.operation, product.operation);
    assert.equal(created.action, 'insert');
    assert.equal((await audit({ operation: product.operation })).length, 2);
  });

  it('salvar sem mudar nada não gera registro', async () => {
    const { id } = await newProduct();
    await send('PATCH', `/products/${id}`, { price: 10 });
    assert.equal((await audit({ entity: 'product', entity_id: id })).length, 1);
  });

  it('toda gravação da API sai com o usuário', async () => {
    const category = await send('POST', '/categories', { name: 'Tintas' });
    const p = await newProduct({ category_id: category.id, brand: 'Suvinil' });
    await newProduct({ brand: 'SUVINIL' });
    await send('POST', '/products/brands/merge', { brands: ['Suvinil', 'SUVINIL'], keep: 'Suvinil' });
    const photo = await sharp({ create: { width: 20, height: 20, channels: 3, background: 'red' } }).png().toBuffer();
    const upload = await fetch(`${ctx.base}/api/products/${p.id}/images`, { method: 'POST', body: photo, headers: { cookie: admin.cookie, 'content-type': 'image/png' } });
    const [image] = await upload.json();
    await send('DELETE', `/products/${p.id}/images/${image.id}`);
    await send('PATCH', `/categories/${category.id}`, { name: 'Tintas e vernizes' });
    const empty = await send('POST', '/categories', { name: 'Vazia' });
    await send('DELETE', `/categories/${empty.id}`);
    await send('PATCH', '/store', { trade_name: 'Loja (TESTE)' });
    const [branch] = await send('GET', '/branches');
    await send('PATCH', `/branches/${branch.id}`, { phone: '3133334444' });
    await send('POST', '/users', { name: 'Fulana', login: 'fulana', password: 'senha-secreta', role: 'operator', branch_id: branch.id });
    const inventory = await send('POST', '/inventories', { description: 'Geral' });
    await send('PUT', `/inventories/${inventory.id}/items/${p.id}`, { quantity: 3 }, operator);
    await send('POST', '/stock/movements', { product_id: p.id, type: 'in', quantity: 5 }, operator);
    const order = await send('POST', '/orders', {}, operator);
    await send('POST', `/orders/${order.id}/items`, { product_id: p.id, quantity: 2 }, operator);
    await send('POST', `/orders/${order.id}/complete`, { payments: [{ method: 'pix', amount: 20 }] }, operator);

    const items = await audit({ per_page: 200 });
    const seen = new Set(items.filter((i) => i.user_id).map((i) => `${i.action} ${i.table_name}`));
    for (const key of ['insert categories', 'update categories', 'delete categories', 'update products', 'insert product_images',
      'delete product_images', 'update store', 'update branches', 'insert users', 'insert inventories', 'insert inventory_items',
      'insert stock_movements', 'insert orders', 'update orders', 'insert order_items', 'insert order_payments']) {
      assert.ok(seen.has(key), `faltou: ${key}`);
    }
    assert.equal(items.find((i) => i.action === 'delete' && i.table_name === 'categories').label, 'Vazia');
    assert.equal(change(items.find((i) => i.label.startsWith('Produto') && i.changes.some((c) => c.field === 'category_id')), 'category_id')[1], 'Tintas e vernizes');
    // A ficha do produto mostra também a venda e a contagem em que ele entrou.
    const tables = (await audit({ product_id: p.id })).map((i) => i.table_name);
    for (const t of ['products', 'order_items', 'inventory_items', 'stock_movements']) assert.ok(tables.includes(t), t);
  });

  it('nenhuma tabela nova fica sem auditoria por esquecimento', async () => {
    // Fora: sessões, controle interno e a importação do sistema antigo (só por script).
    const ignored = ['audit_log', 'schema_migrations', 'sessions', 'imports', 'import_rows', 'legacy_sales', 'legacy_sale_items', 'legacy_seller_links'];
    const { rows } = await ctx.pool.query(
      `SELECT c.relname AS name FROM pg_class c
        WHERE c.relkind = 'r' AND c.relnamespace = 'public'::regnamespace AND c.relname <> ALL ($1)
          AND NOT EXISTS (SELECT 1 FROM pg_trigger t WHERE t.tgrelid = c.oid AND t.tgname = 'audit')`, [ignored]);
    assert.deepEqual(rows.map((r) => r.name), []);
  });

  it('não guarda a senha, só que ela mudou', async () => {
    const user = await ctx.createUser();
    await send('PATCH', `/users/${user.id}`, { password: 'outra-senha-boa' });
    const [item] = await audit({ entity: 'user', entity_id: user.id });
    assert.deepEqual(change(item, 'password_hash'), ['(conteúdo não guardado)', '(conteúdo não guardado)']);
    const { rows } = await ctx.pool.query("SELECT 1 FROM audit_log WHERE changes::text LIKE '%scrypt%' OR changes::text LIKE '%' || (SELECT password_hash FROM users WHERE id = $1) || '%'", [user.id]);
    assert.equal(rows.length, 0);
  });

  it('filtra por texto, valor, campo, ação, pessoa e período', async () => {
    const { id } = await newProduct({ name: 'Cimento especial', price: 1234.5 });
    await send('POST', '/stock/movements', { product_id: id, type: 'in', quantity: 1 }, operator);
    const only = async (f) => (await audit({ entity: 'product', entity_id: id, ...f })).map((i) => i.table_name).sort();
    const both = ['products', 'stock_movements'];
    assert.deepEqual(await only({ q: 'CIMENTO' }), both);
    assert.deepEqual(await only({ q: '1.234,50' }), ['products']);
    assert.deepEqual(await only({ field: 'price' }), ['products']);
    assert.deepEqual(await only({ action: 'update' }), []);
    assert.deepEqual(await only({ user_id: operator.id }), ['stock_movements']);
    assert.deepEqual(await only({ user_id: 'system' }), []);
    const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
    assert.deepEqual(await only({ from: today, to: today }), both);
    assert.deepEqual(await only({ to: '2020-01-01' }), []);
    assert.equal((await admin.request('/api/audit?from=ontem')).status, 422);
    assert.equal((await admin.request('/api/audit?operation=x')).status, 422);
  });

  it('só o admin vê, e ninguém altera nem apaga', async () => {
    assert.equal((await operator.request('/api/audit')).status, 403);
    assert.equal((await ctx.request('/api/audit')).status, 401);
    await assert.rejects(ctx.pool.query("UPDATE audit_log SET label = 'x'"), /imutável/);
    await assert.rejects(ctx.pool.query('DELETE FROM audit_log'), /imutável/);
    await assert.rejects(ctx.pool.query('TRUNCATE audit_log'), /imutável/);
  });

  it('anonimizar o cliente apaga os dados pessoais também daqui (LGPD)', async () => {
    const c = await send('POST', '/customers', { type: 'PF', name: 'Maria Sigilosa', mobile: '31988887777' });
    await send('POST', `/customers/${c.id}/anonymize`, {});
    const { rows } = await ctx.pool.query("SELECT label, changes FROM audit_log WHERE entity = 'customer' AND entity_id = $1", [String(c.id)]);
    assert.ok(rows.length >= 2);
    assert.doesNotMatch(JSON.stringify(rows), /Sigilosa|31988887777/);
    await assert.rejects(ctx.pool.query('DELETE FROM audit_log'), /imutável/);
  });
});
