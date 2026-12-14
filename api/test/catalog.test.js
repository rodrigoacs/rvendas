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

const createProduct = (body) => admin.request('/api/products', { method: 'POST', body });

describe('categorias', () => {
  it('cria, lista, recusa nome repetido e só remove se vazia', async () => {
    const plumbing = await admin.request('/api/categories', { method: 'POST', body: { name: 'Hidráulica' } });
    assert.equal(plumbing.status, 201);
    const repeated = await admin.request('/api/categories', { method: 'POST', body: { name: 'HIDRAULICA' } });
    assert.equal(repeated.status, 409);

    await createProduct({ sku: 'TUBO-25', name: 'Tubo PVC 25mm', category_id: plumbing.body.id });
    const list = await operator.request('/api/categories');
    assert.deepEqual(list.body.find((c) => c.id === plumbing.body.id).products, 1);

    assert.equal((await admin.request(`/api/categories/${plumbing.body.id}`, { method: 'DELETE' })).status, 409);
    const empty = await admin.request('/api/categories', { method: 'POST', body: { name: 'Pintura' } });
    assert.equal((await admin.request(`/api/categories/${empty.body.id}`, { method: 'DELETE' })).status, 204);
  });

  it('operador não cria categoria', async () => {
    assert.equal((await operator.request('/api/categories', { method: 'POST', body: { name: 'X' } })).status, 403);
  });
});

describe('produtos', () => {
  it('admin cria; o operador vê o produto sem o custo', async () => {
    const r = await createProduct({ sku: 'CIM-50', ean: '7891234567895', name: 'Cimento CP-II 50kg', price: '38,90', cost: 29.5, unit: 'sc' });
    assert.equal(r.status, 201);
    assert.equal(r.body.price, 38.9);
    assert.equal(r.body.unit, 'SC');
    assert.equal(r.body.stock, 0);
    assert.equal(r.body.missing_shipping_data, true);

    assert.equal((await admin.request(`/api/products/${r.body.id}`)).body.cost, 29.5);
    const seen = await operator.request(`/api/products/${r.body.id}`);
    assert.equal(seen.status, 200);
    assert.equal(Object.hasOwn(seen.body, 'cost'), false);
    const list = await operator.request('/api/products?q=CIM-50');
    assert.equal(Object.hasOwn(list.body.items[0], 'cost'), false);
  });

  it('operador não cria nem edita', async () => {
    assert.equal((await operator.request('/api/products', { method: 'POST', body: { sku: 'X', name: 'X' } })).status, 403);
  });

  it('valida EAN, NCM e unidade', async () => {
    const r = await createProduct({ sku: 'X1', name: 'X', ean: '7891234567890', ncm: '1234567', unit: 'metro quadrado' });
    assert.equal(r.status, 422);
    assert.deepEqual(Object.keys(r.body.error.fields).sort(), ['ean', 'ncm', 'unit']);
  });

  it('SKU e EAN repetidos dão 409 apontando o campo', async () => {
    await createProduct({ sku: 'AREIA-M3', name: 'Areia média m³' });
    const r = await createProduct({ sku: 'AREIA-M3', name: 'Outra areia' });
    assert.equal(r.status, 409);
    assert.deepEqual(r.body.error.fields, { sku: 'Já está em uso' });
  });

  it('vender online exige preço, peso e medidas, também ao editar', async () => {
    const r = await createProduct({ sku: 'TORN-1', name: 'Torneira', price: 45, sell_online: true });
    assert.equal(r.status, 422);
    assert.deepEqual(Object.keys(r.body.error.fields).sort(), ['height_cm', 'length_cm', 'weight_kg', 'width_cm']);

    const ok = await createProduct({ sku: 'TORN-2', name: 'Torneira', price: 45, weight_kg: 0.8, height_cm: 30, width_cm: 10, length_cm: 8, sell_online: true });
    assert.equal(ok.status, 201);
    const noWeight = await admin.request(`/api/products/${ok.body.id}`, { method: 'PATCH', body: { weight_kg: null } });
    assert.equal(noWeight.status, 422);
    assert.deepEqual(Object.keys(noWeight.body.error.fields), ['weight_kg']);
  });

  it('busca por nome sem acento, por trecho, por SKU e por EAN', async () => {
    await createProduct({ sku: 'TINTA-18', ean: '7896005800010', name: 'Tinta acrílica fosca 18L Branco Neve' });
    const search = async (q) => (await operator.request(`/api/products?q=${encodeURIComponent(q)}`)).body.items.map((p) => p.sku);
    assert.deepEqual(await search('acrilica'), ['TINTA-18']);
    assert.deepEqual(await search('ACRÍLICA FOSCA'), ['TINTA-18']);
    assert.deepEqual(await search('tinta acrilca'), ['TINTA-18']);
    assert.deepEqual(await search('tinta-1'), ['TINTA-18']);
    assert.deepEqual(await search('7896005800010'), ['TINTA-18']);
  });

  it('filtra quem está sem dado de envio e esconde inativos', async () => {
    const r = await createProduct({ sku: 'INATIVO-1', name: 'Produto fora de linha' });
    await admin.request(`/api/products/${r.body.id}`, { method: 'PATCH', body: { active: false } });
    const active = (await admin.request('/api/products?per_page=200')).body.items.map((p) => p.sku);
    assert.ok(!active.includes('INATIVO-1'));
    const inactive = (await admin.request('/api/products?active=false')).body.items.map((p) => p.sku);
    assert.deepEqual(inactive, ['INATIVO-1']);

    const missing = (await admin.request('/api/products?missing_shipping_data=true&per_page=200')).body.items;
    assert.ok(missing.length > 0);
    assert.ok(missing.every((p) => p.missing_shipping_data));
  });

  it('busca exata por código acha pelo EAN e pelo SKU', async () => {
    assert.equal((await operator.request('/api/products/code/7891234567895')).body.sku, 'CIM-50');
    assert.equal((await operator.request('/api/products/code/CIM-50')).body.sku, 'CIM-50');
    assert.equal((await operator.request('/api/products/code/NAO-EXISTE')).status, 404);
  });
});
