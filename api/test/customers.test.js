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

const create = (body, who = operator) => who.request('/api/customers', { method: 'POST', body });
const address = { postal_code: '36415-000', street: 'Rua das Flores', number: '120', district: 'Centro', city: 'Congonhas', state: 'mg' };

describe('cadastro', () => {
  it('operador cadastra PF com máscara, endereço e consentimento datado', async () => {
    const r = await create({ type: 'pf', document: '529.982.247-25', name: 'Maria Teste', mobile: '(31) 99999-0001', marketing_opt_in: true, addresses: [address] });
    assert.equal(r.status, 201);
    assert.equal(r.body.document, '52998224725');
    assert.equal(r.body.mobile, '31999990001');
    assert.ok(r.body.marketing_opt_in_at);
    assert.equal(r.body.addresses.length, 1);
    assert.equal(r.body.addresses[0].is_primary, true);
    assert.equal(r.body.addresses[0].state, 'MG');
  });

  it('aceita CNPJ alfanumérico e exige documento de PJ', async () => {
    const ok = await create({ type: 'PJ', document: '12.ABC.345/01DE-35', name: 'Construtora Exemplo Ltda', state_registration: '062.307.904/0081' });
    assert.equal(ok.status, 201);
    assert.equal(ok.body.document, '12ABC34501DE35');
    assert.equal(ok.body.state_registration, '0623079040081');
    const noDoc = await create({ type: 'PJ', name: 'Sem CNPJ' });
    assert.deepEqual(noDoc.body.error.fields, { document: 'Obrigatório para PJ' });
  });

  it('cliente de balcão só com nome e telefone', async () => {
    const r = await create({ type: 'PF', name: 'Seu João', phone: '3137310000' });
    assert.equal(r.status, 201);
    assert.equal(r.body.document, null);
  });

  it('recusa CPF inválido, endereço incompleto e documento repetido', async () => {
    const r = await create({ type: 'PF', document: '529.982.247-24', name: 'X', addresses: [{ city: 'Congonhas', state: 'XX' }] });
    assert.equal(r.status, 422);
    assert.deepEqual(Object.keys(r.body.error.fields).sort(), ['document']);

    const badAddress = await create({ type: 'PF', name: 'X', addresses: [{ city: 'Congonhas', state: 'XX' }] });
    assert.deepEqual(Object.keys(badAddress.body.error.fields).sort(), ['addresses.0.state', 'addresses.0.street']);

    const repeated = await create({ type: 'PF', document: '52998224725', name: 'Outra Maria' });
    assert.equal(repeated.status, 409);
    assert.match(repeated.body.error.fields.document, /Maria Teste/);
  });

  it('desmarcar o consentimento apaga a data', async () => {
    const c = (await create({ type: 'PF', name: 'Ana', marketing_opt_in: true })).body;
    const r = await operator.request(`/api/customers/${c.id}`, { method: 'PATCH', body: { marketing_opt_in: false } });
    assert.equal(r.body.marketing_opt_in_at, null);
  });
});

describe('endereços', () => {
  it('só um principal; apagar o principal promove outro', async () => {
    const c = (await create({ type: 'PF', name: 'Carlos', addresses: [address] })).body;
    const base = `/api/customers/${c.id}/addresses`;
    const site = await operator.request(base, { method: 'POST', body: { ...address, street: 'Rua da Obra', is_primary: true } });
    assert.equal(site.status, 201);
    let list = (await operator.request(`/api/customers/${c.id}`)).body.addresses;
    assert.deepEqual(list.map((a) => [a.street, a.is_primary]), [['Rua da Obra', true], ['Rua das Flores', false]]);

    assert.equal((await operator.request(`${base}/${site.body.id}`, { method: 'DELETE' })).status, 204);
    list = (await operator.request(`/api/customers/${c.id}`)).body.addresses;
    assert.deepEqual(list.map((a) => [a.street, a.is_primary]), [['Rua das Flores', true]]);
  });
});

describe('busca', () => {
  it('por nome sem acento, por documento e por telefone; CPF sai mascarado', async () => {
    await create({ type: 'PF', document: '39053344705', name: 'José Antônio da Silva', mobile: '31988887777' });
    const search = async (q) => (await operator.request(`/api/customers?q=${encodeURIComponent(q)}`)).body.items;
    assert.equal((await search('jose antonio'))[0].name, 'José Antônio da Silva');
    assert.equal((await search('390.533'))[0].document, '***.533.447-**');
    assert.equal((await search('88887777'))[0].name, 'José Antônio da Silva');
    assert.equal((await search('12ABC'))[0].document, '12ABC34501DE35');
  });

  it('a lista traz o endereço principal de cada cliente', async () => {
    await create({ type: 'PF', name: 'Odete Endereçada', addresses: [address] });
    await create({ type: 'PF', name: 'Odete Sem Casa' });
    const items = (await operator.request('/api/customers?q=odete')).body.items;
    const byName = Object.fromEntries(items.map((c) => [c.name, c.address]));
    assert.equal(byName['Odete Endereçada'].street, 'Rua das Flores');
    assert.equal(byName['Odete Endereçada'].customer_id, undefined);
    assert.equal(byName['Odete Sem Casa'], null);
  });
});

describe('LGPD', () => {
  it('só o admin exporta e anonimiza', async () => {
    const c = (await create({ type: 'PF', name: 'Pedro' })).body;
    assert.equal((await operator.request(`/api/customers/${c.id}/export`)).status, 403);
    assert.equal((await operator.request(`/api/customers/${c.id}/anonymize`, { method: 'POST' })).status, 403);
  });

  it('exporta tudo, e anonimizar apaga os dados pessoais mas mantém os pedidos', async () => {
    const c = (await create({ type: 'PF', document: '11144477735', name: 'Lúcia Privada', email: 'lucia@exemplo.com', addresses: [address] })).body;
    await ctx.pool.query('INSERT INTO orders (customer_id, user_id) VALUES ($1, $2)', [c.id, admin.id]);

    const exp = await admin.request(`/api/customers/${c.id}/export`);
    assert.match(exp.headers.get('content-disposition'), /attachment; filename="?cliente-\d+\.json"?/);
    assert.equal(exp.body.customer.email, 'lucia@exemplo.com');
    assert.equal(exp.body.addresses.length, 1);
    assert.equal(exp.body.orders.length, 1);

    const r = await admin.request(`/api/customers/${c.id}/anonymize`, { method: 'POST' });
    assert.equal(r.body.name, `Cliente anonimizado #${c.id}`);
    for (const field of ['document', 'email']) assert.equal(r.body[field], null);
    assert.ok(r.body.anonymized_at);

    const after = (await admin.request(`/api/customers/${c.id}`)).body;
    assert.equal(after.addresses.length, 0);
    assert.equal(after.recent_orders.length, 1);
    assert.equal((await admin.request(`/api/customers/${c.id}`, { method: 'PATCH', body: { name: 'Volta' } })).status, 409);
    assert.equal((await admin.request(`/api/customers/${c.id}/anonymize`, { method: 'POST' })).status, 409);
  });
});
