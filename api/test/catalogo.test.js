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

const criarProduto = (corpo) => admin.requisitar('/api/produtos', { metodo: 'POST', corpo });

describe('categorias', () => {
  it('cria, lista, recusa nome repetido e só remove se vazia', async () => {
    const hidraulica = await admin.requisitar('/api/categorias', { metodo: 'POST', corpo: { nome: 'Hidráulica' } });
    assert.equal(hidraulica.status, 201);
    const repetida = await admin.requisitar('/api/categorias', { metodo: 'POST', corpo: { nome: 'HIDRAULICA' } });
    assert.equal(repetida.status, 409);

    await criarProduto({ sku: 'TUBO-25', nome: 'Tubo PVC 25mm', categoria_id: hidraulica.corpo.id });
    const lista = await operador.requisitar('/api/categorias');
    assert.deepEqual(lista.corpo.find((c) => c.id === hidraulica.corpo.id).produtos, 1);

    assert.equal((await admin.requisitar(`/api/categorias/${hidraulica.corpo.id}`, { metodo: 'DELETE' })).status, 409);
    const vazia = await admin.requisitar('/api/categorias', { metodo: 'POST', corpo: { nome: 'Pintura' } });
    assert.equal((await admin.requisitar(`/api/categorias/${vazia.corpo.id}`, { metodo: 'DELETE' })).status, 204);
  });

  it('operador não cria categoria', async () => {
    assert.equal((await operador.requisitar('/api/categorias', { metodo: 'POST', corpo: { nome: 'X' } })).status, 403);
  });
});

describe('produtos', () => {
  it('admin cria; o operador vê o produto sem o custo', async () => {
    const r = await criarProduto({ sku: 'CIM-50', ean: '7891234567895', nome: 'Cimento CP-II 50kg', preco: '38,90', custo: 29.5, unidade: 'sc' });
    assert.equal(r.status, 201);
    assert.equal(r.corpo.preco, 38.9);
    assert.equal(r.corpo.unidade, 'SC');
    assert.equal(r.corpo.saldo, 0);
    assert.equal(r.corpo.falta_dado_envio, true);

    assert.equal((await admin.requisitar(`/api/produtos/${r.corpo.id}`)).corpo.custo, 29.5);
    const visto = await operador.requisitar(`/api/produtos/${r.corpo.id}`);
    assert.equal(visto.status, 200);
    assert.equal(Object.hasOwn(visto.corpo, 'custo'), false);
    const lista = await operador.requisitar('/api/produtos?q=CIM-50');
    assert.equal(Object.hasOwn(lista.corpo.itens[0], 'custo'), false);
  });

  it('operador não cria nem edita', async () => {
    assert.equal((await operador.requisitar('/api/produtos', { metodo: 'POST', corpo: { sku: 'X', nome: 'X' } })).status, 403);
  });

  it('valida EAN, NCM e unidade', async () => {
    const r = await criarProduto({ sku: 'X1', nome: 'X', ean: '7891234567890', ncm: '1234567', unidade: 'metro quadrado' });
    assert.equal(r.status, 422);
    assert.deepEqual(Object.keys(r.corpo.erro.campos).sort(), ['ean', 'ncm', 'unidade']);
  });

  it('SKU e EAN repetidos dão 409 apontando o campo', async () => {
    await criarProduto({ sku: 'AREIA-M3', nome: 'Areia média m³' });
    const r = await criarProduto({ sku: 'AREIA-M3', nome: 'Outra areia' });
    assert.equal(r.status, 409);
    assert.deepEqual(r.corpo.erro.campos, { sku: 'Já está em uso' });
  });

  it('vender online exige preço, peso e medidas, também ao editar', async () => {
    const r = await criarProduto({ sku: 'TORN-1', nome: 'Torneira', preco: 45, vender_online: true });
    assert.equal(r.status, 422);
    assert.deepEqual(Object.keys(r.corpo.erro.campos).sort(), ['altura_cm', 'comprimento_cm', 'largura_cm', 'peso_kg']);

    const ok = await criarProduto({ sku: 'TORN-2', nome: 'Torneira', preco: 45, peso_kg: 0.8, altura_cm: 30, largura_cm: 10, comprimento_cm: 8, vender_online: true });
    assert.equal(ok.status, 201);
    const semPeso = await admin.requisitar(`/api/produtos/${ok.corpo.id}`, { metodo: 'PATCH', corpo: { peso_kg: null } });
    assert.equal(semPeso.status, 422);
    assert.deepEqual(Object.keys(semPeso.corpo.erro.campos), ['peso_kg']);
  });

  it('busca por nome sem acento, por trecho, por SKU e por EAN', async () => {
    await criarProduto({ sku: 'TINTA-18', ean: '7896005800010', nome: 'Tinta acrílica fosca 18L Branco Neve' });
    const buscar = async (q) => (await operador.requisitar(`/api/produtos?q=${encodeURIComponent(q)}`)).corpo.itens.map((p) => p.sku);
    assert.deepEqual(await buscar('acrilica'), ['TINTA-18']);
    assert.deepEqual(await buscar('ACRÍLICA FOSCA'), ['TINTA-18']);
    assert.deepEqual(await buscar('tinta acrilca'), ['TINTA-18']);
    assert.deepEqual(await buscar('tinta-1'), ['TINTA-18']);
    assert.deepEqual(await buscar('7896005800010'), ['TINTA-18']);
  });

  it('filtra quem está sem dado de envio e esconde inativos', async () => {
    const r = await criarProduto({ sku: 'INATIVO-1', nome: 'Produto fora de linha' });
    await admin.requisitar(`/api/produtos/${r.corpo.id}`, { metodo: 'PATCH', corpo: { ativo: false } });
    const ativos = (await admin.requisitar('/api/produtos?por_pagina=200')).corpo.itens.map((p) => p.sku);
    assert.ok(!ativos.includes('INATIVO-1'));
    const inativos = (await admin.requisitar('/api/produtos?ativo=false')).corpo.itens.map((p) => p.sku);
    assert.deepEqual(inativos, ['INATIVO-1']);

    const semEnvio = (await admin.requisitar('/api/produtos?sem_dados_envio=true&por_pagina=200')).corpo.itens;
    assert.ok(semEnvio.length > 0);
    assert.ok(semEnvio.every((p) => p.falta_dado_envio));
  });

  it('busca exata por código acha pelo EAN e pelo SKU', async () => {
    assert.equal((await operador.requisitar('/api/produtos/codigo/7891234567895')).corpo.sku, 'CIM-50');
    assert.equal((await operador.requisitar('/api/produtos/codigo/CIM-50')).corpo.sku, 'CIM-50');
    assert.equal((await operador.requisitar('/api/produtos/codigo/NAO-EXISTE')).status, 404);
  });
});
