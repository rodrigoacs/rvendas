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
  await admin.requisitar('/api/formas-pagamento/credito', { metodo: 'PATCH', corpo: { taxa_percentual: 3 } });
});
after(() => ctx.encerrar());

let sequencia = 0;
async function produto({ preco, custo, saldo = 10 }) {
  const p = await admin.requisitar('/api/produtos', { metodo: 'POST', corpo: { sku: `V-${++sequencia}`, nome: `Produto ${sequencia}`, preco, custo } });
  if (saldo) await admin.requisitar('/api/estoque/movimentacoes', { metodo: 'POST', corpo: { produto_id: p.corpo.id, tipo: 'entrada', quantidade: saldo } });
  return p.corpo.id;
}
const saldo = async (id) => (await admin.requisitar(`/api/produtos/${id}`)).corpo.saldo;
const abrir = async (quem = operador, corpo = {}) => (await quem.requisitar('/api/pedidos', { metodo: 'POST', corpo })).corpo.id;
const item = (quem, pedido, corpo) => quem.requisitar(`/api/pedidos/${pedido}/itens`, { metodo: 'POST', corpo });
const finalizar = (quem, pedido, corpo) => quem.requisitar(`/api/pedidos/${pedido}/finalizar`, { metodo: 'POST', corpo });

describe('venda no balcão', () => {
  it('venda completa: itens somados, desconto rateado, troco, baixa no estoque e margem', async () => {
    const cimento = await produto({ preco: 38.9, custo: 29.5 });
    const tubo = await produto({ preco: 12.35, saldo: 5 });
    const pedido = await abrir();

    await item(operador, pedido, { produto_id: cimento, quantidade: 2 });
    await item(operador, pedido, { produto_id: cimento, quantidade: 1 });
    await item(operador, pedido, { produto_id: tubo, quantidade: 1, desconto: '0,35' });
    const r = await operador.requisitar(`/api/pedidos/${pedido}`, { metodo: 'PATCH', corpo: { desconto: 2 } });
    assert.equal(r.status, 200);
    assert.deepEqual(r.corpo.itens.map((i) => [i.quantidade, i.total]), [[3, 116.7], [1, 12]]);
    assert.deepEqual([r.corpo.subtotal, r.corpo.desconto, r.corpo.total], [128.7, 2, 126.7]);
    assert.equal(Object.hasOwn(r.corpo.itens[0], 'custo_unitario'), false);

    const fim = await finalizar(operador, pedido, {
      pagamentos: [{ forma: 'dinheiro', valor: 50, valor_recebido: 60 }, { forma: 'credito', valor: '76,70' }],
    });
    assert.equal(fim.status, 200);
    assert.equal(fim.corpo.status, 'finalizado');
    assert.equal(fim.corpo.pagamentos[0].troco, 10);
    assert.equal(fim.corpo.margem, undefined);
    assert.deepEqual([await saldo(cimento), await saldo(tubo)], [7, 4]);
    const movs = (await admin.requisitar(`/api/estoque/movimentacoes?pedido_id=${pedido}`)).corpo.itens;
    assert.deepEqual(movs.map((m) => m.tipo), ['venda', 'venda']);

    // Rateio dos R$ 2,00: cimento 200 × 11670/12870 = 181,3 → 181 (+1 centavo de sobra) = 1,82;
    // tubo 200 × 1200/12870 = 18,6 → 0,18. Receita: 114,88 e 11,82.
    // Taxa média: (50 × 0% + 76,70 × 3%) / 126,70 = 1,8161%. Taxa: 2,09 e 0,21.
    // Margem: 114,88 − 88,50 − 2,09 = 24,29; tubo sem custo: 11,82 − 0,21 = 11,61. Total 35,90.
    const { margem } = (await admin.requisitar(`/api/pedidos/${pedido}`)).corpo;
    assert.deepEqual(margem.itens.map((i) => [i.receita, i.custo, i.taxa, i.margem, i.sem_custo]), [
      [114.88, 88.5, 2.09, 24.29, false],
      [11.82, 0, 0.21, 11.61, true],
    ]);
    assert.deepEqual(
      [margem.receita, margem.custo, margem.taxa, margem.margem, margem.margem_percentual, margem.sem_custo],
      [126.7, 88.5, 2.3, 35.9, 28.3, true],
    );
  });

  it('o operador tem limite de desconto; o admin não', async () => {
    const p = await produto({ preco: 100 });
    const pedido = await abrir();
    await item(operador, pedido, { produto_id: p, quantidade: 1 });
    const acima = await operador.requisitar(`/api/pedidos/${pedido}`, { metodo: 'PATCH', corpo: { desconto: 5.01 } });
    assert.equal(acima.status, 403);
    assert.equal((await operador.requisitar(`/api/pedidos/${pedido}`, { metodo: 'PATCH', corpo: { desconto: 5 } })).status, 200);
    assert.equal((await admin.requisitar(`/api/pedidos/${pedido}`, { metodo: 'PATCH', corpo: { desconto: 30 } })).status, 200);
    assert.equal((await admin.requisitar(`/api/pedidos/${pedido}`, { metodo: 'PATCH', corpo: { desconto: 101 } })).status, 422);
  });

  it('pagamentos têm de fechar o total', async () => {
    const p = await produto({ preco: 10 });
    const pedido = await abrir();
    await item(operador, pedido, { produto_id: p, quantidade: 1 });
    const casos = [
      [{ forma: 'pix', valor: 9.99 }],
      [{ forma: 'pix', valor: 10, valor_recebido: 20 }],
      [{ forma: 'dinheiro', valor: 10, valor_recebido: 5 }],
      [{ forma: 'cheque', valor: 10 }],
    ];
    for (const pagamentos of casos) assert.equal((await finalizar(operador, pedido, { pagamentos })).status, 422, JSON.stringify(pagamentos));
    assert.equal((await finalizar(operador, pedido, { pagamentos: [{ forma: 'pix', valor: 10 }] })).status, 200);
  });

  it('sem saldo dá 409 listando os itens; o admin força com motivo', async () => {
    const p = await produto({ preco: 10, saldo: 1 });
    const pedido = await abrir();
    await item(operador, pedido, { produto_id: p, quantidade: 2 });
    const pagamentos = [{ forma: 'pix', valor: 20 }];
    const r = await finalizar(operador, pedido, { pagamentos });
    assert.equal(r.status, 409);
    assert.deepEqual(Object.keys(r.corpo.erro.campos), [`V-${sequencia}`]);
    assert.equal((await finalizar(operador, pedido, { pagamentos, forcar: true, motivo: 'x' })).status, 403);
    const forcado = await finalizar(admin, pedido, { pagamentos, forcar: true, motivo: 'chegou mercadoria, falta lançar a nota' });
    assert.equal(forcado.status, 200);
    assert.equal(forcado.corpo.forcado, true);
    assert.equal(await saldo(p), -1);
  });

  it('duas vendas simultâneas do último item: só uma finaliza', async () => {
    const p = await produto({ preco: 10, saldo: 1 });
    const pedidos = [await abrir(), await abrir(admin)];
    await item(operador, pedidos[0], { produto_id: p, quantidade: 1 });
    await item(admin, pedidos[1], { produto_id: p, quantidade: 1 });
    const respostas = await Promise.all([
      finalizar(operador, pedidos[0], { pagamentos: [{ forma: 'pix', valor: 10 }] }),
      finalizar(admin, pedidos[1], { pagamentos: [{ forma: 'pix', valor: 10 }] }),
    ]);
    assert.deepEqual(respostas.map((r) => r.status).sort(), [200, 409]);
    assert.equal(await saldo(p), 0);
  });

  it('duas vendas com os mesmos produtos em ordem inversa não travam uma à outra', async () => {
    const a = await produto({ preco: 1, saldo: 100 });
    const b = await produto({ preco: 1, saldo: 100 });
    for (let rodada = 0; rodada < 5; rodada++) {
      const [p1, p2] = [await abrir(), await abrir()];
      await item(operador, p1, { produto_id: a, quantidade: 1 });
      await item(operador, p1, { produto_id: b, quantidade: 1 });
      await item(operador, p2, { produto_id: b, quantidade: 1 });
      await item(operador, p2, { produto_id: a, quantidade: 1 });
      const pagamentos = [{ forma: 'dinheiro', valor: 2 }];
      const respostas = await Promise.all([finalizar(operador, p1, { pagamentos }), finalizar(operador, p2, { pagamentos })]);
      assert.deepEqual(respostas.map((r) => r.status), [200, 200]);
    }
    assert.deepEqual([await saldo(a), await saldo(b)], [90, 90]);
  });

  it('pedido finalizado não muda; só o admin cancela, com motivo, e o estoque volta', async () => {
    const p = await produto({ preco: 10, saldo: 3 });
    const pedido = await abrir();
    await item(operador, pedido, { produto_id: p, quantidade: 2 });
    await finalizar(operador, pedido, { pagamentos: [{ forma: 'pix', valor: 20 }] });

    assert.equal((await item(operador, pedido, { produto_id: p, quantidade: 1 })).status, 409);
    const cancelar = (quem, corpo) => quem.requisitar(`/api/pedidos/${pedido}/cancelar`, { metodo: 'POST', corpo });
    assert.equal((await cancelar(operador, { motivo: 'x' })).status, 403);
    assert.equal((await cancelar(admin, {})).status, 422);
    const r = await cancelar(admin, { motivo: 'cliente desistiu' });
    assert.equal(r.corpo.status, 'cancelado');
    assert.equal(r.corpo.cancelado_por_nome, 'admin 1');
    assert.equal(await saldo(p), 3);
    assert.equal((await cancelar(admin, { motivo: 'de novo' })).status, 409);
  });

  it('pedido aberto (orçamento) o operador cancela sem mexer no estoque', async () => {
    const p = await produto({ preco: 10, saldo: 3 });
    const pedido = await abrir();
    await item(operador, pedido, { produto_id: p, quantidade: 2 });
    const r = await operador.requisitar(`/api/pedidos/${pedido}/cancelar`, { metodo: 'POST', corpo: {} });
    assert.equal(r.corpo.status, 'cancelado');
    assert.equal(await saldo(p), 3);
  });

  it('não vende produto sem preço, nem com cliente inexistente', async () => {
    const semPreco = await produto({});
    const pedido = await abrir();
    const r = await item(operador, pedido, { produto_id: semPreco, quantidade: 1 });
    assert.equal(r.status, 422);
    assert.match(r.corpo.erro.campos.produto_id, /sem preço/);
    assert.equal((await operador.requisitar('/api/pedidos', { metodo: 'POST', corpo: { cliente_id: 999999 } })).status, 422);
  });

  it('a venda leva o cliente com o endereço principal, para a notinha', async () => {
    const cliente = await operador.requisitar('/api/clientes', {
      metodo: 'POST',
      corpo: { tipo: 'PF', nome: 'Cliente da Notinha', enderecos: [{ logradouro: 'Rua A', numero: '10', cidade: 'Congonhas', uf: 'MG' }] },
    });
    const pedido = await abrir(operador, { cliente_id: cliente.corpo.id });
    const r = await operador.requisitar(`/api/pedidos/${pedido}`);
    assert.equal(r.corpo.cliente.nome, 'Cliente da Notinha');
    assert.equal(r.corpo.cliente.endereco.logradouro, 'Rua A');
  });
});

describe('relatório de margem', () => {
  it('lista os pedidos finalizados do período com o total; só para o admin', async () => {
    assert.equal((await operador.requisitar('/api/relatorios/margem')).status, 403);
    const r = await admin.requisitar('/api/relatorios/margem');
    assert.equal(r.status, 200);
    assert.ok(r.corpo.pedidos.length >= 1);
    const soma = r.corpo.pedidos.reduce((t, p) => t + Math.round(p.receita * 100), 0) / 100;
    assert.equal(r.corpo.total.receita, soma);
    assert.equal(r.corpo.total.pedidos, r.corpo.pedidos.length);
    assert.equal((await admin.requisitar('/api/relatorios/margem?de=2026-02-30')).status, 422);
  });
});

describe('loja e formas de pagamento', () => {
  it('só o admin altera; o CNPJ é validado', async () => {
    assert.equal((await operador.requisitar('/api/loja', { metodo: 'PATCH', corpo: { telefone: '1' } })).status, 403);
    assert.equal((await admin.requisitar('/api/loja', { metodo: 'PATCH', corpo: { cnpj: '11.222.333/0001-82' } })).status, 422);
    const r = await admin.requisitar('/api/loja', { metodo: 'PATCH', corpo: { cnpj: '11.222.333/0001-81', formato_notinha: 'a4' } });
    assert.deepEqual([r.corpo.cnpj, r.corpo.formato_notinha], ['11222333000181', 'a4']);
    assert.equal((await operador.requisitar('/api/loja')).corpo.cnpj, '11222333000181');

    assert.equal((await operador.requisitar('/api/formas-pagamento/pix', { metodo: 'PATCH', corpo: { taxa_percentual: 1 } })).status, 403);
    assert.equal((await admin.requisitar('/api/formas-pagamento/pix', { metodo: 'PATCH', corpo: { taxa_percentual: 101 } })).status, 422);
    assert.equal((await admin.requisitar('/api/formas-pagamento/boleto', { metodo: 'PATCH', corpo: { ativo: false } })).status, 404);
  });
});
