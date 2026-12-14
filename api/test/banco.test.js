// Garante as regras que o schema impõe sozinho, independente da API.
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { iniciarApp } from '../test-apoio/app.js';

let ctx;
let usuarioId;
let produtoId;

const umValor = async (sql, params) => Object.values((await ctx.pool.query(sql, params)).rows[0])[0];

before(async () => {
  ctx = await iniciarApp();
  usuarioId = await umValor(
    `INSERT INTO usuarios (nome, login, senha_hash, papel) VALUES ('Teste', 'teste', 'x', 'admin')
     RETURNING id`,
  );
  produtoId = await umValor(
    `INSERT INTO produtos (sku, nome, preco, estoque_reserva_balcao) VALUES ('CIM-50', 'Cimento CP-II 50kg', 38.9, 5)
     RETURNING id`,
  );
});
after(() => ctx.encerrar());

const movimentar = (tipo, quantidade, extra = {}) =>
  ctx.pool.query(
    `INSERT INTO movimentacoes_estoque (produto_id, tipo, quantidade, usuario_id, motivo, pedido_id)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
    [produtoId, tipo, quantidade, usuarioId, extra.motivo ?? null, extra.pedidoId ?? null],
  );

describe('migrations', () => {
  it('registram todas as migrations e não reaplicam nada na segunda vez', async () => {
    const { aplicarMigracoes } = await import('../src/db/migracoes.js');
    assert.deepEqual(await aplicarMigracoes(ctx.pool), []);
    const nomes = (await ctx.pool.query('SELECT nome FROM schema_migrations')).rows.map((r) => r.nome);
    assert.deepEqual(nomes, ['001_init.sql', '002_login_usuario.sql']);
  });

  it('cadastram a loja e as formas de pagamento', async () => {
    assert.equal(await umValor('SELECT nome_fantasia FROM loja'), 'Real Material');
    const formas = (await ctx.pool.query('SELECT codigo FROM formas_pagamento ORDER BY codigo')).rows;
    assert.deepEqual(formas.map((f) => f.codigo), ['credito', 'debito', 'dinheiro', 'pix']);
  });
});

describe('estoque', () => {
  it('saldo é a soma das movimentações e o online desconta a reserva, com piso em 0', async () => {
    await movimentar('entrada', 12.5);
    await movimentar('saida', -2);
    let s = (await ctx.pool.query('SELECT * FROM estoque_saldos WHERE produto_id = $1', [produtoId])).rows[0];
    assert.equal(s.saldo, 10.5);
    assert.equal(s.reserva_balcao, 5);
    assert.equal(s.disponivel_online, 5.5);

    await movimentar('saida', -8);
    s = (await ctx.pool.query('SELECT * FROM estoque_saldos WHERE produto_id = $1', [produtoId])).rows[0];
    assert.equal(s.saldo, 2.5);
    assert.equal(s.disponivel_online, 0);
  });

  it('movimentação não pode ser alterada, apagada nem truncada', async () => {
    const id = (await movimentar('entrada', 1)).rows[0].id;
    await assert.rejects(
      ctx.pool.query('UPDATE movimentacoes_estoque SET quantidade = 99 WHERE id = $1', [id]),
      /imutável/,
    );
    await assert.rejects(ctx.pool.query('DELETE FROM movimentacoes_estoque WHERE id = $1', [id]), /imutável/);
    await assert.rejects(ctx.pool.query('TRUNCATE movimentacoes_estoque CASCADE'), /imutável/);
  });

  it('sinal da quantidade tem de bater com o tipo, e ajuste exige motivo', async () => {
    await assert.rejects(movimentar('entrada', -1), { code: '23514' });
    await assert.rejects(movimentar('saida', 1), { code: '23514' });
    await assert.rejects(movimentar('ajuste', 1), { code: '23514' });
    await movimentar('ajuste', 1, { motivo: 'quebra no descarregamento' });
  });
});

describe('produtos', () => {
  it('vender_online exige preço, peso e medidas', async () => {
    await assert.rejects(
      ctx.pool.query('UPDATE produtos SET vender_online = true WHERE id = $1', [produtoId]),
      { constraint: 'produtos_dados_online' },
    );
    await ctx.pool.query(
      `UPDATE produtos SET peso_kg = 50.2, altura_cm = 60, largura_cm = 40, comprimento_cm = 12,
              vender_online = true WHERE id = $1`,
      [produtoId],
    );
  });

  it('busca por nome ignora acento e maiúsculas', async () => {
    const achou = await umValor(
      `SELECT count(*) FROM produtos WHERE normalizar_busca(nome) % normalizar_busca($1)`,
      ['címento cp ii'],
    );
    assert.equal(achou, 1);
  });
});

describe('inventário', () => {
  it('só um inventário aberto por vez', async () => {
    await ctx.pool.query('INSERT INTO inventarios (aberto_por) VALUES ($1)', [usuarioId]);
    await assert.rejects(ctx.pool.query('INSERT INTO inventarios (aberto_por) VALUES ($1)', [usuarioId]), {
      constraint: 'inventarios_um_aberto',
    });
  });
});

describe('pedidos', () => {
  it('itens só mudam com o pedido aberto e pedido finalizado só pode ser cancelado', async () => {
    const pedidoId = await umValor('INSERT INTO pedidos (usuario_id) VALUES ($1) RETURNING id', [usuarioId]);
    const itemId = await umValor(
      `INSERT INTO pedido_itens (pedido_id, produto_id, quantidade, preco_unitario, total)
       VALUES ($1, $2, 2, 38.9, 77.8) RETURNING id`,
      [pedidoId, produtoId],
    );
    await ctx.pool.query(
      `UPDATE pedidos SET subtotal = 77.8, total = 77.8, status = 'finalizado', finalizado_em = now()
       WHERE id = $1`,
      [pedidoId],
    );

    await assert.rejects(
      ctx.pool.query('UPDATE pedido_itens SET quantidade = 3 WHERE id = $1', [itemId]),
      /não está aberto/,
    );
    await assert.rejects(ctx.pool.query('UPDATE pedidos SET total = 1, subtotal = 1 WHERE id = $1', [pedidoId]), /finalizado/);

    await ctx.pool.query(
      `UPDATE pedidos SET status = 'cancelado', cancelado_em = now(), cancelado_por = $2,
              motivo_cancelamento = 'teste' WHERE id = $1`,
      [pedidoId, usuarioId],
    );
    await assert.rejects(
      ctx.pool.query(`UPDATE pedidos SET status = 'aberto' WHERE id = $1`, [pedidoId]),
      /cancelado/,
    );
  });

  it('número do pedido é sequencial', async () => {
    const a = await umValor('INSERT INTO pedidos (usuario_id) VALUES ($1) RETURNING numero', [usuarioId]);
    const b = await umValor('INSERT INTO pedidos (usuario_id) VALUES ($1) RETURNING numero', [usuarioId]);
    assert.equal(b, a + 1);
  });
});

describe('emTransacao', () => {
  it('desfaz tudo quando a função lança erro', async () => {
    const { emTransacao } = await import('../src/db/pool.js');
    await assert.rejects(
      emTransacao(async (db) => {
        await db.query(`INSERT INTO categorias (nome) VALUES ('Hidráulica')`);
        throw new Error('falhou no meio');
      }),
      /falhou no meio/,
    );
    assert.equal(await umValor(`SELECT count(*) FROM categorias WHERE nome = 'Hidráulica'`), 0);
  });
});
