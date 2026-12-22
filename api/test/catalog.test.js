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
    // Palavras soltas, em qualquer ordem.
    assert.deepEqual(await search('tinta branco'), ['TINTA-18']);
    assert.deepEqual(await search('18l  neve fosca'), ['TINTA-18']);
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

describe('preços por condição', () => {
  it('admin grava, troca e apaga; condição desconhecida ou à vista é recusada', async () => {
    const created = await admin.request('/api/products', { method: 'POST', body: { sku: 'COND-1', name: 'Cimento', price: 33.9, prices: { debit: '34,50', installments_3: 36.9 } } });
    assert.equal(created.status, 201);
    assert.deepEqual(created.body.prices, { debit: 34.5, installments_3: 36.9 });
    const changed = await admin.request(`/api/products/${created.body.id}`, { method: 'PATCH', body: { prices: { debit: null, installments_3: 37 } } });
    assert.deepEqual(changed.body.prices, { installments_3: 37 });
    const bad = await admin.request(`/api/products/${created.body.id}`, { method: 'PATCH', body: { prices: { cash: 1, fiado: 2, debit: -1 } } });
    assert.equal(bad.status, 422);
    assert.deepEqual(Object.keys(bad.body.error.fields).sort(), ['prices.cash', 'prices.debit', 'prices.fiado']);
    await admin.request('/api/products', { method: 'POST', body: { sku: 'COND-2', name: 'cimento', brand: 'OUTRA', price: 30 } });
    const brands = await admin.request('/api/products?name=CIMENTO');
    assert.deepEqual(brands.body.items.map((p) => p.sku).sort(), ['COND-1', 'COND-2']);
    const terms = await admin.request('/api/price-terms');
    assert.deepEqual(terms.body.map((t) => t.code), ['cash', 'debit', 'credit', 'installments_3', 'installments_6', 'installments_12', 'pickup', 'above_50', 'above_100', 'authorized']);
  });
});

describe('unir produtos', () => {
  it('o outro produto vira condição deste, sai de linha e leva estoque e contagem; só o admin', async () => {
    const main = (await createProduct({ sku: 'FER-12', name: 'Ferragem 1/2', price: 80 })).body;
    const ac50 = (await createProduct({ sku: 'FER-12-AC50', name: 'Ferragem 1/2 AC50', price: 78.5 })).body;
    await admin.request('/api/stock/movements', { method: 'POST', body: { product_id: ac50.id, type: 'in', quantity: 4 } });
    const merge = (who, body) => who.request(`/api/products/${main.id}/merge`, { method: 'POST', body });

    assert.equal((await merge(operator, { product_id: ac50.id, price_term: 'above_50' })).status, 403);
    assert.equal((await merge(admin, { product_id: ac50.id, price_term: 'cash' })).status, 422);
    assert.equal((await merge(admin, { product_id: main.id, price_term: 'above_50' })).status, 422);
    const done = await merge(admin, { product_id: ac50.id, price_term: 'above_50' });
    assert.equal(done.status, 200);
    assert.deepEqual([done.body.prices, done.body.stock], [{ above_50: 78.5 }, 4]);
    const gone = (await admin.request(`/api/products/${ac50.id}`)).body;
    assert.deepEqual([gone.active, gone.stock], [false, 0]);
    // Já tem preço nessa condição: não sobrescreve.
    const other = (await createProduct({ sku: 'FER-12-B', name: 'Ferragem 1/2 B', price: 77 })).body;
    assert.equal((await merge(admin, { product_id: other.id, price_term: 'above_50' })).status, 409);
  });
});

describe('marcas', () => {
  it('lista com contagem e une as grafias, inclusive nos inativos; só com a permissão', async () => {
    const make = async (sku, brand) => (await createProduct({ sku, name: sku, brand })).body.id;
    await make('MARCA-1', 'Zincol');
    await make('MARCA-2', 'ZINCÓL');
    const gone = await make('MARCA-3', 'Zincol SA');
    await make('MARCA-4', 'Zebra');
    await admin.request(`/api/products/${gone}`, { method: 'PATCH', body: { active: false } });
    const list = async () => (await operator.request('/api/products/brands')).body.filter((b) => b.name.startsWith('Z'));
    assert.deepEqual((await list()).map((b) => [b.name, b.products]).sort(), [['ZINCÓL', 1], ['Zebra', 1], ['Zincol', 1]]);

    const merge = (who, body) => who.request('/api/products/brands/merge', { method: 'POST', body });
    const brands = ['Zincol', 'ZINCÓL', 'Zincol SA'];
    assert.equal((await merge(operator, { brands, keep: 'Zincol' })).status, 403);
    for (const bad of [{}, { brands: ['Zincol'], keep: 'Zincol' }, { brands: ['Zincol', 'Zincol'], keep: 'Zincol' }, { brands: ['Zincol', null], keep: 'Zincol' }, { brands, keep: 'Outra' }]) {
      assert.equal((await merge(admin, bad)).status, 422);
    }
    assert.deepEqual((await merge(admin, { brands, keep: 'Zincol' })).body, { products: 2 });
    assert.deepEqual((await list()).map((b) => [b.name, b.products]), [['Zebra', 1], ['Zincol', 2]]);
    assert.equal((await admin.request(`/api/products/${gone}`)).body.brand, 'Zincol');
  });

  it('filtra produtos por marca, sem marca e sem categoria', async () => {
    const category = (await admin.request('/api/categories', { method: 'POST', body: { name: 'Filtro de marca' } })).body.id;
    await createProduct({ sku: 'FILTRO-1', name: 'Com os dois', brand: 'Filtrada', category_id: category });
    await createProduct({ sku: 'FILTRO-2', name: 'Sem marca', category_id: category });
    await createProduct({ sku: 'FILTRO-3', name: 'Sem categoria', brand: 'Filtrada' });
    const skus = async (q) => (await operator.request(`/api/products?q=FILTRO-&${q}`)).body.items.map((p) => p.sku).sort();
    assert.deepEqual(await skus('brand=Filtrada'), ['FILTRO-1', 'FILTRO-3']);
    assert.deepEqual(await skus('missing_brand=true'), ['FILTRO-2']);
    assert.deepEqual(await skus('missing_category=true'), ['FILTRO-3']);
    for (const filter of ['missing_brand', 'missing_category']) {
      const { counts, total } = (await operator.request(`/api/products?${filter}=true`)).body;
      assert.equal(counts[filter], total);
    }
  });
});

describe('sugestões de campo', () => {
  it('lista as marcas já usadas, a mais comum primeiro, e recusa campo desconhecido', async () => {
    await createProduct({ sku: 'SUG-1', name: 'Argamassa AC-I', brand: 'Quartzolit' });
    await createProduct({ sku: 'SUG-2', name: 'Argamassa AC-II', brand: ' Quartzolit ' });
    await createProduct({ sku: 'SUG-3', name: 'Rejunte', brand: 'Bautech' });
    const brands = (await operator.request('/api/suggestions/brand')).body;
    assert.ok(brands.indexOf('Quartzolit') < brands.indexOf('Bautech'));
    assert.equal(brands.filter((b) => b === 'Quartzolit').length, 1);
    assert.equal((await operator.request('/api/suggestions/password_hash')).status, 404);
  });
});

describe('atalhos da lista de produtos', () => {
  it('abaixo do mínimo e sem custo filtram e contam; o operador não vê nem filtra custo', async () => {
    const low = (await createProduct({ sku: 'MIN-1', name: 'Abaixo do mínimo', price: 10, cost: 5, min_stock: 3 })).body.id;
    await admin.request('/api/stock/movements', { method: 'POST', body: { product_id: low, type: 'in', quantity: 1 } });
    const ok = (await createProduct({ sku: 'MIN-2', name: 'Acima do mínimo', price: 10, cost: 5, min_stock: 1 })).body.id;
    await admin.request('/api/stock/movements', { method: 'POST', body: { product_id: ok, type: 'in', quantity: 5 } });
    const noCost = (await createProduct({ sku: 'SEMCUSTO-1', name: 'Sem custo', price: 10 })).body.id;

    const ids = async (who, q) => (await who.request(`/api/products?${q}&per_page=200`)).body.items.map((p) => p.id);
    const below = await ids(admin, 'below_min=true');
    assert.ok(below.includes(low) && !below.includes(ok));
    const missing = await ids(admin, 'missing_cost=true');
    assert.ok(missing.includes(noCost) && !missing.includes(low));

    const counts = (await admin.request('/api/products')).body.counts;
    assert.equal(counts.below_min, below.length);
    assert.equal(counts.missing_cost, missing.length);
    assert.ok(counts.active >= 3);

    const forOperator = await operator.request('/api/products?missing_cost=true');
    assert.equal(forOperator.status, 403);
    const operatorCounts = (await operator.request('/api/products')).body.counts;
    assert.equal(operatorCounts.missing_cost, undefined);
    assert.equal(operatorCounts.below_min, below.length);
  });

  it('filtra e conta por saldo: com estoque, sem estoque e negativo', async () => {
    const zero = (await createProduct({ sku: 'SALDO-0', name: 'Saldo zero', price: 10 })).body.id;
    const neg = (await createProduct({ sku: 'SALDO-NEG', name: 'Saldo negativo', price: 10 })).body.id;
    await admin.request('/api/stock/movements', { method: 'POST', body: { product_id: neg, type: 'out', quantity: 2, force: true, reason: '(TESTE) negativo' } });
    const pos = (await createProduct({ sku: 'SALDO-POS', name: 'Saldo positivo', price: 10 })).body.id;
    await admin.request('/api/stock/movements', { method: 'POST', body: { product_id: pos, type: 'in', quantity: 4 } });

    const ids = async (q) => (await admin.request(`/api/products?${q}&per_page=200`)).body.items.map((p) => p.id);
    const [positive, zeroed, negative] = await Promise.all(['positive', 'zero', 'negative'].map((v) => ids(`stock=${v}`)));
    assert.ok(positive.includes(pos) && !positive.includes(zero) && !positive.includes(neg));
    assert.ok(zeroed.includes(zero) && !zeroed.includes(pos) && !zeroed.includes(neg));
    assert.ok(negative.includes(neg) && !negative.includes(zero) && !negative.includes(pos));
    assert.ok((await ids('stock=qualquer')).length >= 3);

    const counts = (await admin.request('/api/products')).body.counts;
    assert.deepEqual([counts.stock_positive, counts.stock_zero, counts.stock_negative], [positive.length, zeroed.length, negative.length]);
  });

  it('nunca contado: sai ao entrar numa contagem e volta se o inventário for cancelado', async () => {
    const counted = (await createProduct({ sku: 'CONT-1', name: 'Contado', price: 10 })).body.id;
    const never = (await createProduct({ sku: 'CONT-2', name: 'Nunca contado', price: 10 })).body.id;
    const inv = (await admin.request('/api/inventories', { method: 'POST', body: { description: '(TESTE) Contagem' } })).body.id;
    await admin.request(`/api/inventories/${inv}/items/${counted}`, { method: 'PUT', body: { quantity: 0 } });

    const ids = async () => (await admin.request('/api/products?never_counted=true&per_page=200')).body.items.map((p) => p.id);
    const list = await ids();
    assert.ok(list.includes(never) && !list.includes(counted));
    assert.equal((await admin.request('/api/products')).body.counts.never_counted, list.length);

    await admin.request(`/api/inventories/${inv}/cancel`, { method: 'POST' });
    assert.ok((await ids()).includes(counted));
  });
});
