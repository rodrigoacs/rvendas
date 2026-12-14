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

let sequencia = 0;
async function novoProduto(reserva = 0) {
  const r = await admin.requisitar('/api/produtos', {
    metodo: 'POST',
    corpo: { sku: `P-${++sequencia}`, nome: `Produto ${sequencia}`, estoque_reserva_balcao: reserva },
  });
  return r.corpo.id;
}
const lancar = (quem, corpo) => quem.requisitar('/api/estoque/movimentacoes', { metodo: 'POST', corpo });
const saldo = async (id) => (await admin.requisitar(`/api/produtos/${id}`)).corpo;

describe('movimentações', () => {
  it('entrada soma, saída subtrai e o online desconta a reserva', async () => {
    const id = await novoProduto(3);
    assert.equal((await lancar(operador, { produto_id: id, tipo: 'entrada', quantidade: '10,5' })).status, 201);
    const r = await lancar(operador, { produto_id: id, tipo: 'saida', quantidade: 2.5 });
    assert.equal(r.corpo.saldo, 8);
    assert.equal(r.corpo.movimentacao.quantidade, -2.5);
    const p = await saldo(id);
    assert.equal(p.saldo, 8);
    assert.equal(p.disponivel_online, 5);
  });

  it('recusa saída maior que o saldo', async () => {
    const id = await novoProduto();
    await lancar(operador, { produto_id: id, tipo: 'entrada', quantidade: 1 });
    const r = await lancar(operador, { produto_id: id, tipo: 'saida', quantidade: 2 });
    assert.equal(r.status, 409);
    assert.match(r.corpo.erro.mensagem, /há 1, saída de 2/);
  });

  it('só o admin força saldo negativo, e com motivo', async () => {
    const id = await novoProduto();
    assert.equal((await lancar(operador, { produto_id: id, tipo: 'saida', quantidade: 1, forcar: true, motivo: 'x' })).status, 403);
    assert.equal((await lancar(admin, { produto_id: id, tipo: 'saida', quantidade: 1, forcar: true })).status, 422);
    const r = await lancar(admin, { produto_id: id, tipo: 'saida', quantidade: 1, forcar: true, motivo: 'venda sem nota de entrada' });
    assert.equal(r.status, 201);
    assert.equal(r.corpo.movimentacao.forcado, true);
    assert.equal(r.corpo.saldo, -1);
  });

  it('ajuste é só do admin, com motivo, e aceita valor negativo', async () => {
    const id = await novoProduto();
    assert.equal((await lancar(operador, { produto_id: id, tipo: 'ajuste', quantidade: 5, motivo: 'x' })).status, 403);
    assert.equal((await lancar(admin, { produto_id: id, tipo: 'ajuste', quantidade: 5 })).status, 422);
    await lancar(admin, { produto_id: id, tipo: 'ajuste', quantidade: 5, motivo: 'estoque inicial' });
    const r = await lancar(admin, { produto_id: id, tipo: 'ajuste', quantidade: -2, motivo: 'quebra' });
    assert.equal(r.corpo.saldo, 3);
  });

  it('valida a entrada', async () => {
    const r = await lancar(operador, { produto_id: 'x', tipo: 'doacao', quantidade: -1 });
    assert.equal(r.status, 422);
    assert.deepEqual(Object.keys(r.corpo.erro.campos).sort(), ['produto_id', 'quantidade', 'tipo']);
    const negativa = await lancar(operador, { produto_id: 1, tipo: 'entrada', quantidade: -1 });
    assert.deepEqual(Object.keys(negativa.corpo.erro.campos), ['quantidade']);
    assert.equal((await lancar(operador, { produto_id: 999999, tipo: 'entrada', quantidade: 1 })).status, 404);
  });

  it('duas saídas simultâneas do último item: só uma passa', async () => {
    const id = await novoProduto();
    await lancar(operador, { produto_id: id, tipo: 'entrada', quantidade: 1 });
    const respostas = await Promise.all([
      lancar(operador, { produto_id: id, tipo: 'saida', quantidade: 1 }),
      lancar(admin, { produto_id: id, tipo: 'saida', quantidade: 1 }),
    ]);
    assert.deepEqual(respostas.map((r) => r.status).sort(), [201, 409]);
    assert.equal((await saldo(id)).saldo, 0);
  });

  it('histórico por produto, do mais novo para o mais antigo, com quem lançou', async () => {
    const id = await novoProduto();
    await lancar(operador, { produto_id: id, tipo: 'entrada', quantidade: 4 });
    await lancar(operador, { produto_id: id, tipo: 'saida', quantidade: 1 });
    const r = await operador.requisitar(`/api/estoque/movimentacoes?produto_id=${id}`);
    assert.equal(r.corpo.total, 2);
    assert.deepEqual(r.corpo.itens.map((m) => m.tipo), ['saida', 'entrada']);
    assert.equal(r.corpo.itens[0].usuario, 'operador 2');
  });

  it('filtro abaixo_de na lista de produtos', async () => {
    const id = await novoProduto();
    await lancar(operador, { produto_id: id, tipo: 'entrada', quantidade: 2 });
    const baixos = (await operador.requisitar('/api/produtos?abaixo_de=3&por_pagina=200')).corpo.itens;
    assert.ok(baixos.some((p) => p.id === id));
    assert.ok(baixos.every((p) => p.saldo < 3));
  });
});
