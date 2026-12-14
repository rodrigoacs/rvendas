import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { iniciarApp } from '../test-apoio/app.js';

let ctx;
let admin;
let operador;
before(async () => {
  ctx = await iniciarApp();
  admin = await ctx.entrarComo('admin');
  operador = await ctx.entrarComo('operador');
});
after(() => ctx.encerrar());

const criar = (corpo, quem = operador) => quem.requisitar('/api/clientes', { metodo: 'POST', corpo });
const endereco = { cep: '36415-000', logradouro: 'Rua das Flores', numero: '120', bairro: 'Centro', cidade: 'Congonhas', uf: 'mg' };

describe('cadastro', () => {
  it('operador cadastra PF com máscara, endereço e consentimento datado', async () => {
    const r = await criar({ tipo: 'pf', documento: '529.982.247-25', nome: 'Maria Teste', celular: '(31) 99999-0001', aceita_marketing: true, enderecos: [endereco] });
    assert.equal(r.status, 201);
    assert.equal(r.corpo.documento, '52998224725');
    assert.equal(r.corpo.celular, '31999990001');
    assert.ok(r.corpo.aceita_marketing_em);
    assert.equal(r.corpo.enderecos.length, 1);
    assert.equal(r.corpo.enderecos[0].principal, true);
    assert.equal(r.corpo.enderecos[0].uf, 'MG');
  });

  it('aceita CNPJ alfanumérico e exige documento de PJ', async () => {
    const ok = await criar({ tipo: 'PJ', documento: '12.ABC.345/01DE-35', nome: 'Construtora Exemplo Ltda', inscricao_estadual: '062.307.904/0081' });
    assert.equal(ok.status, 201);
    assert.equal(ok.corpo.documento, '12ABC34501DE35');
    assert.equal(ok.corpo.inscricao_estadual, '0623079040081');
    const semDoc = await criar({ tipo: 'PJ', nome: 'Sem CNPJ' });
    assert.deepEqual(semDoc.corpo.erro.campos, { documento: 'Obrigatório para PJ' });
  });

  it('cliente de balcão só com nome e telefone', async () => {
    const r = await criar({ tipo: 'PF', nome: 'Seu João', telefone: '3137310000' });
    assert.equal(r.status, 201);
    assert.equal(r.corpo.documento, null);
  });

  it('recusa CPF inválido, endereço incompleto e documento repetido', async () => {
    const r = await criar({ tipo: 'PF', documento: '529.982.247-24', nome: 'X', enderecos: [{ cidade: 'Congonhas', uf: 'XX' }] });
    assert.equal(r.status, 422);
    assert.deepEqual(Object.keys(r.corpo.erro.campos).sort(), ['documento']);

    const endRuim = await criar({ tipo: 'PF', nome: 'X', enderecos: [{ cidade: 'Congonhas', uf: 'XX' }] });
    assert.deepEqual(Object.keys(endRuim.corpo.erro.campos).sort(), ['enderecos.0.logradouro', 'enderecos.0.uf']);

    const repetido = await criar({ tipo: 'PF', documento: '52998224725', nome: 'Outra Maria' });
    assert.equal(repetido.status, 409);
    assert.match(repetido.corpo.erro.campos.documento, /Maria Teste/);
  });

  it('desmarcar o consentimento apaga a data', async () => {
    const c = (await criar({ tipo: 'PF', nome: 'Ana', aceita_marketing: true })).corpo;
    const r = await operador.requisitar(`/api/clientes/${c.id}`, { metodo: 'PATCH', corpo: { aceita_marketing: false } });
    assert.equal(r.corpo.aceita_marketing_em, null);
  });
});

describe('endereços', () => {
  it('só um principal; apagar o principal promove outro', async () => {
    const c = (await criar({ tipo: 'PF', nome: 'Carlos', enderecos: [endereco] })).corpo;
    const base = `/api/clientes/${c.id}/enderecos`;
    const obra = await operador.requisitar(base, { metodo: 'POST', corpo: { ...endereco, logradouro: 'Rua da Obra', principal: true } });
    assert.equal(obra.status, 201);
    let lista = (await operador.requisitar(`/api/clientes/${c.id}`)).corpo.enderecos;
    assert.deepEqual(lista.map((e) => [e.logradouro, e.principal]), [['Rua da Obra', true], ['Rua das Flores', false]]);

    assert.equal((await operador.requisitar(`${base}/${obra.corpo.id}`, { metodo: 'DELETE' })).status, 204);
    lista = (await operador.requisitar(`/api/clientes/${c.id}`)).corpo.enderecos;
    assert.deepEqual(lista.map((e) => [e.logradouro, e.principal]), [['Rua das Flores', true]]);
  });
});

describe('busca', () => {
  it('por nome sem acento, por documento e por telefone; CPF sai mascarado', async () => {
    await criar({ tipo: 'PF', documento: '39053344705', nome: 'José Antônio da Silva', celular: '31988887777' });
    const buscar = async (q) => (await operador.requisitar(`/api/clientes?q=${encodeURIComponent(q)}`)).corpo.itens;
    assert.equal((await buscar('jose antonio'))[0].nome, 'José Antônio da Silva');
    assert.equal((await buscar('390.533'))[0].documento, '***.533.447-**');
    assert.equal((await buscar('88887777'))[0].nome, 'José Antônio da Silva');
    assert.equal((await buscar('12ABC'))[0].documento, '12ABC34501DE35');
  });
});

describe('LGPD', () => {
  it('só o admin exporta e anonimiza', async () => {
    const c = (await criar({ tipo: 'PF', nome: 'Pedro' })).corpo;
    assert.equal((await operador.requisitar(`/api/clientes/${c.id}/exportar`)).status, 403);
    assert.equal((await operador.requisitar(`/api/clientes/${c.id}/anonimizar`, { metodo: 'POST' })).status, 403);
  });

  it('exporta tudo, e anonimizar apaga os dados pessoais mas mantém os pedidos', async () => {
    const c = (await criar({ tipo: 'PF', documento: '11144477735', nome: 'Lúcia Privada', email: 'lucia@exemplo.com', enderecos: [endereco] })).corpo;
    await ctx.pool.query('INSERT INTO pedidos (cliente_id, usuario_id) VALUES ($1, $2)', [c.id, admin.id]);

    const exp = await admin.requisitar(`/api/clientes/${c.id}/exportar`);
    assert.match(exp.headers.get('content-disposition'), /attachment; filename="?cliente-\d+\.json"?/);
    assert.equal(exp.corpo.cliente.email, 'lucia@exemplo.com');
    assert.equal(exp.corpo.enderecos.length, 1);
    assert.equal(exp.corpo.pedidos.length, 1);

    const r = await admin.requisitar(`/api/clientes/${c.id}/anonimizar`, { metodo: 'POST' });
    assert.equal(r.corpo.nome, `Cliente anonimizado #${c.id}`);
    for (const campo of ['documento', 'email']) assert.equal(r.corpo[campo], null);
    assert.ok(r.corpo.anonimizado_em);

    const depois = (await admin.requisitar(`/api/clientes/${c.id}`)).corpo;
    assert.equal(depois.enderecos.length, 0);
    assert.equal(depois.ultimos_pedidos.length, 1);
    assert.equal((await admin.requisitar(`/api/clientes/${c.id}`, { metodo: 'PATCH', corpo: { nome: 'Volta' } })).status, 409);
    assert.equal((await admin.requisitar(`/api/clientes/${c.id}/anonimizar`, { metodo: 'POST' })).status, 409);
  });
});
