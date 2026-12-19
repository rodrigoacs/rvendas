import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from '../test-support/app.js';

let ctx;
let admin;
let first; // operador da primeira loja
let second; // operador da loja nova
let branch2;
before(async () => {
  ctx = await startApp();
  admin = await ctx.loginAs('admin');
  branch2 = (await admin.request('/api/branches', { method: 'POST', body: { name: 'Centro' } })).body.id;
  first = await ctx.loginAs('operator');
  second = await ctx.loginAs('operator', { branchId: branch2 });
});
after(() => ctx.stop());

const setBranch = (path, branch, body) => admin.request(`/api/${path}/branches/${branch}`, { method: 'PATCH', body });
const activeCodes = async (who, path, query = '') => (await who.request(`/api/${path}${query}`)).body.filter((x) => x.active).map((x) => x.code);

describe('configurações por loja', () => {
  it('cada loja liga as próprias formas de pagamento e condições; o operador só vê a dele', async () => {
    assert.equal((await setBranch('payment-methods/pix', branch2, { active: false, fee_percent: 0 })).status, 200);
    assert.equal((await setBranch('price-terms/installments_3', branch2, { active: false })).status, 200);
    assert.ok((await activeCodes(first, 'payment-methods')).includes('pix'));
    assert.ok(!(await activeCodes(second, 'payment-methods')).includes('pix'));
    // O operador não escolhe outra loja pelo parâmetro.
    const firstBranch = (await first.request('/api/auth/me')).body.user.branch_id;
    assert.ok(!(await activeCodes(second, 'payment-methods', `?branch_id=${firstBranch}`)).includes('pix'));
    assert.ok(!(await activeCodes(admin, 'price-terms', `?branch_id=${branch2}`)).includes('installments_3'));
    assert.equal((await setBranch('price-terms/cash', branch2, { active: false })).status, 422);
  });

  it('a venda só aceita forma e condição ligadas na loja dela', async () => {
    const product = (await admin.request('/api/products', { method: 'POST', body: { sku: 'C-1', name: 'Cal', price: 10 } })).body;
    await admin.request('/api/stock/movements', { method: 'POST', body: { product_id: product.id, type: 'in', quantity: 5 } });
    const order = (await second.request('/api/orders', { method: 'POST', body: {} })).body.id;
    const add = (price_term) => second.request(`/api/orders/${order}/items`, { method: 'POST', body: { product_id: product.id, quantity: 1, price_term } });
    assert.equal((await add('installments_3')).status, 422);
    assert.equal((await add('cash')).status, 201);
    const pay = (method) => second.request(`/api/orders/${order}/complete`, { method: 'POST', body: { payments: [{ method, amount: 10 }] } });
    assert.equal((await pay('pix')).status, 422);
    assert.equal((await pay('cash')).status, 200);
  });

  it('forma de pagamento nova entra em todas as lojas e pode exigir cliente', async () => {
    const boleto = await admin.request('/api/payment-methods', { method: 'POST', body: { name: 'Boleto 30 dias', requires_customer: true, fee_percent: 2 } });
    assert.equal(boleto.status, 201);
    assert.deepEqual([boleto.body.code, boleto.body.active, boleto.body.fee_percent], ['boleto_30_dias', true, 2]);
    assert.ok((await activeCodes(second, 'payment-methods')).includes('boleto_30_dias'));
    const again = await admin.request('/api/payment-methods', { method: 'POST', body: { name: 'Boleto 30 dias' } });
    assert.equal(again.body.code, 'boleto_30_dias_2');

    const product = (await admin.request('/api/products', { method: 'POST', body: { sku: 'C-2', name: 'Brita', price: 5 } })).body;
    await admin.request('/api/stock/movements', { method: 'POST', body: { product_id: product.id, type: 'in', quantity: 5 } });
    const order = (await first.request('/api/orders', { method: 'POST', body: {} })).body.id;
    await first.request(`/api/orders/${order}/items`, { method: 'POST', body: { product_id: product.id, quantity: 1 } });
    const done = await first.request(`/api/orders/${order}/complete`, { method: 'POST', body: { payments: [{ method: 'boleto_30_dias', amount: 5 }] } });
    assert.equal(done.status, 422);
    assert.ok(done.body.error.fields.customer_id);

    const term = await admin.request('/api/price-terms', { method: 'POST', body: { name: 'Cartão 18x' } });
    assert.deepEqual([term.status, term.body.code, term.body.active], [201, 'cartao_18x', true]);
    assert.equal((await admin.request('/api/price-terms/cartao_18x', { method: 'PATCH', body: { name: 'Cartão 18 vezes' } })).body.name, 'Cartão 18 vezes');
    assert.equal((await first.request('/api/price-terms', { method: 'POST', body: { name: 'X' } })).status, 403);
  });

  it('a loja tem os próprios dados da notinha', async () => {
    assert.equal((await admin.request(`/api/branches/${branch2}`, { method: 'PATCH', body: { cnpj: '11.222.333/0001-82' } })).status, 422);
    const r = await admin.request(`/api/branches/${branch2}`, { method: 'PATCH', body: { cnpj: '11.222.333/0001-81', receipt_footer: 'Trocas em 7 dias' } });
    assert.deepEqual([r.body.cnpj, r.body.receipt_footer], ['11222333000181', 'Trocas em 7 dias']);
  });
});

describe('excluir forma de pagamento e condição', () => {
  it('exclui a que nunca foi usada, com os preços dos produtos; a usada em venda só desliga', async () => {
    const method = (await admin.request('/api/payment-methods', { method: 'POST', body: { name: 'Boleto' } })).body.code;
    assert.equal((await first.request(`/api/payment-methods/${method}`, { method: 'DELETE' })).status, 403);
    assert.equal((await admin.request(`/api/payment-methods/${method}`, { method: 'DELETE' })).status, 204);
    assert.ok(!(await admin.request('/api/payment-methods')).body.some((m) => m.code === method));
    assert.equal((await admin.request('/api/payment-methods/cash', { method: 'DELETE' })).status, 409);
    assert.equal((await admin.request('/api/payment-methods/nao_existe', { method: 'DELETE' })).status, 404);

    const term = (await admin.request('/api/price-terms', { method: 'POST', body: { name: 'Atacado' } })).body.code;
    const product = (await admin.request('/api/products', { method: 'POST', body: { sku: 'X-1', name: 'Areia', price: 10, prices: { [term]: 8 } } })).body;
    assert.equal((await admin.request(`/api/products/${product.id}`)).body.prices[term], 8);
    assert.equal((await admin.request(`/api/price-terms/${term}`, { method: 'DELETE' })).status, 204);
    assert.equal((await admin.request(`/api/products/${product.id}`)).body.prices[term], undefined);

    // Usada em venda: não sai.
    await admin.request('/api/stock/movements', { method: 'POST', body: { product_id: product.id, type: 'in', quantity: 1 } });
    const order = (await first.request('/api/orders', { method: 'POST', body: {} })).body.id;
    await first.request(`/api/orders/${order}/items`, { method: 'POST', body: { product_id: product.id, quantity: 1, price_term: 'pickup' } });
    const used = await admin.request('/api/price-terms/pickup', { method: 'DELETE' });
    assert.equal(used.status, 409);
    assert.match(used.body.error.message, /desligue/);
  });

  it('ordem fixa das formas de pagamento, mudada só pelo admin', async () => {
    const codes = async (who = first) => (await who.request('/api/payment-methods')).body.map((m) => m.code);
    const before = await codes();
    assert.deepEqual(before.slice(0, 5), ['pix', 'cash', 'debit', 'credit', 'signed_note']);
    const reversed = [...before].reverse();
    assert.equal((await first.request('/api/payment-methods/order', { method: 'PUT', body: { codes: reversed } })).status, 403);
    assert.equal((await admin.request('/api/payment-methods/order', { method: 'PUT', body: { codes: reversed.slice(1) } })).status, 422);
    assert.equal((await admin.request('/api/payment-methods/order', { method: 'PUT', body: { codes: [...reversed.slice(1), reversed[1]] } })).status, 422);
    assert.equal((await admin.request('/api/payment-methods/order', { method: 'PUT', body: { codes: reversed } })).status, 200);
    assert.deepEqual(await codes(second), reversed);
    // Forma nova entra no fim.
    await admin.request('/api/payment-methods', { method: 'POST', body: { name: 'Vale troca' } });
    assert.equal((await codes()).at(-1), 'vale_troca');
  });

  it('cores da marca: só passam as que dão para ler, e vazio volta ao padrão', async () => {
    const save = (body) => admin.request('/api/store', { method: 'PATCH', body });
    const ok = await save({ brand_color: '#174398', accent_color: '#F7CE23' });
    assert.equal(ok.status, 200);
    assert.deepEqual([ok.body.brand_color, ok.body.accent_color], ['#174398', '#f7ce23']);
    const yellowButton = await save({ brand_color: '#f7ce23' });
    assert.equal(yellowButton.status, 422);
    assert.match(yellowButton.body.error.fields.brand_color, /mais próximo que passa é #[0-9a-f]{6}/);
    assert.equal((await save({ accent_color: '#174398' })).status, 422); // azul escuro some no painel escuro
    assert.equal((await save({ brand_color: 'azul' })).status, 422);
    assert.equal((await save({ brand_color: '' })).body.brand_color, null);
    assert.equal((await first.request('/api/store', { method: 'PATCH', body: { brand_color: '#174398' } })).status, 403);
  });

  it('impressão automática da notinha começa desligada e o admin liga', async () => {
    assert.equal((await admin.request('/api/store')).body.auto_print, false);
    assert.equal((await admin.request('/api/store', { method: 'PATCH', body: { auto_print: true } })).body.auto_print, true);
    assert.equal((await admin.request('/api/store', { method: 'PATCH', body: { auto_print: 'talvez' } })).status, 422);
  });
});
