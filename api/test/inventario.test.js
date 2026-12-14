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
async function produtoComSaldo(quantidade) {
  const p = await admin.requisitar('/api/produtos', { metodo: 'POST', corpo: { sku: `INV-${++sequencia}`, nome: `Item ${sequencia}` } });
  if (quantidade) {
    await admin.requisitar('/api/estoque/movimentacoes', { metodo: 'POST', corpo: { produto_id: p.corpo.id, tipo: 'entrada', quantidade } });
  }
  return p.corpo.id;
}
const saldo = async (id) => (await admin.requisitar(`/api/produtos/${id}`)).corpo.saldo;
const contar = (quem, inv, produto, corpo) => quem.requisitar(`/api/inventarios/${inv}/itens/${produto}`, { metodo: 'PUT', corpo });
const abrir = () => admin.requisitar('/api/inventarios', { metodo: 'POST', corpo: { descricao: 'Contagem geral' } });

describe('inventário', () => {
  it('só o admin abre, e só um aberto por vez', async () => {
    assert.equal((await operador.requisitar('/api/inventarios', { metodo: 'POST', corpo: {} })).status, 403);
    const inv = await abrir();
    assert.equal(inv.status, 201);
    const outro = await abrir();
    assert.equal(outro.status, 409);
    assert.match(outro.corpo.erro.mensagem, new RegExp(`nº ${inv.corpo.id}`));
    await admin.requisitar(`/api/inventarios/${inv.corpo.id}/cancelar`, { metodo: 'POST' });
  });

  it('conta, reconta, mostra a prévia e fecha ajustando só quem tem diferença', async () => {
    const sobra = await produtoComSaldo(10);
    const certo = await produtoComSaldo(5);
    const falta = await produtoComSaldo('7,5');
    const naoContado = await produtoComSaldo(3);
    const inv = (await abrir()).corpo.id;

    await contar(operador, inv, sobra, { quantidade: 11, setor: 'Corredor 1' });
    await contar(operador, inv, sobra, { quantidade: 12, setor: 'Corredor 2' });
    await contar(operador, inv, certo, { quantidade: 5 });
    await contar(operador, inv, falta, { quantidade: '7,25' });

    const previa = (await operador.requisitar(`/api/inventarios/${inv}`)).corpo;
    assert.equal(previa.itens.length, 3);
    assert.equal(previa.com_diferenca, 2);
    const itemSobra = previa.itens.find((i) => i.produto_id === sobra);
    assert.deepEqual([itemSobra.contado, itemSobra.saldo_atual, itemSobra.diferenca, itemSobra.setor], [12, 10, 2, 'Corredor 2']);
    assert.equal(previa.itens.find((i) => i.produto_id === falta).diferenca, -0.25);

    assert.equal((await operador.requisitar(`/api/inventarios/${inv}/fechar`, { metodo: 'POST' })).status, 403);
    const fechado = await admin.requisitar(`/api/inventarios/${inv}/fechar`, { metodo: 'POST' });
    assert.equal(fechado.corpo.status, 'fechado');
    assert.equal(fechado.corpo.ajustes, 2);

    assert.deepEqual([await saldo(sobra), await saldo(certo), await saldo(falta), await saldo(naoContado)], [12, 5, 7.25, 3]);
    const movs = (await admin.requisitar(`/api/estoque/movimentacoes?produto_id=${certo}`)).corpo.itens;
    assert.deepEqual(movs.map((m) => m.tipo), ['entrada']);

    assert.equal((await contar(operador, inv, sobra, { quantidade: 1 })).status, 409);
    assert.equal((await admin.requisitar(`/api/inventarios/${inv}/fechar`, { metodo: 'POST' })).status, 409);
  });

  it('cancelar não mexe no estoque', async () => {
    const p = await produtoComSaldo(4);
    const inv = (await abrir()).corpo.id;
    await contar(operador, inv, p, { quantidade: 0 });
    const r = await admin.requisitar(`/api/inventarios/${inv}/cancelar`, { metodo: 'POST' });
    assert.equal(r.corpo.status, 'cancelado');
    assert.equal(await saldo(p), 4);
  });

  it('valida a contagem e o produto', async () => {
    const inv = (await abrir()).corpo.id;
    assert.equal((await contar(operador, inv, 999999, { quantidade: 1 })).status, 404);
    assert.equal((await contar(operador, inv, await produtoComSaldo(0), { quantidade: -1 })).status, 422);
    assert.equal((await contar(operador, 999999, 1, { quantidade: 1 })).status, 404);
    const lista = await operador.requisitar('/api/inventarios?status=aberto');
    assert.deepEqual(lista.corpo.itens.map((i) => i.id), [inv]);
  });
});
