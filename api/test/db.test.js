// Garante as regras que o schema impõe sozinho, independente da API.
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from '../test-support/app.js';

let ctx;
let userId;
let productId;

const oneValue = async (sql, params) => Object.values((await ctx.pool.query(sql, params)).rows[0])[0];

before(async () => {
  ctx = await startApp();
  userId = await oneValue(
    `INSERT INTO users (name, login, password_hash, role) VALUES ('Teste', 'teste', 'x', 'admin')
     RETURNING id`,
  );
  productId = await oneValue(
    `INSERT INTO products (sku, name, price, counter_reserve) VALUES ('CIM-50', 'Cimento CP-II 50kg', 38.9, 5)
     RETURNING id`,
  );
});
after(() => ctx.stop());

const move = (type, quantity, extra = {}) =>
  ctx.pool.query(
    `INSERT INTO stock_movements (product_id, type, quantity, user_id, reason, order_id)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
    [productId, type, quantity, userId, extra.reason ?? null, extra.orderId ?? null],
  );

describe('migrations', () => {
  it('registram todas as migrations e não reaplicam nada na segunda vez', async () => {
    const { applyMigrations } = await import('../src/db/migrations.js');
    assert.deepEqual(await applyMigrations(ctx.pool), []);
    const names = (await ctx.pool.query('SELECT name FROM schema_migrations')).rows.map((r) => r.name);
    assert.deepEqual(names, ['001_init.sql', '002_branches.sql', '003_price_terms.sql', '004_sales_history.sql', '005_signed_note.sql', '006_credit_price_term.sql', '007_min_stock.sql', '008_volume_price_terms.sql', '009_sale_hour.sql', '010_item_price_change.sql', '011_user_permissions.sql', '012_settings_by_branch.sql', '013_receipt_a5.sql', '014_signed_note_payments.sql', '015_drop_store_credit.sql', '016_dashboard.sql', '017_delete_order.sql', '018_legacy_sales_branch.sql', '019_legacy_seller_links.sql', '020_delivery_fee.sql', '021_receipt_a4.sql', '022_store_logo.sql', '023_brand_and_payment_order.sql', '024_auto_print.sql', '025_drop_store_colors.sql', '026_short_payment_names.sql', '027_change_sale_customer.sql', '028_product_images.sql', '029_audit_log.sql']);
  });

  it('cadastram a loja e as formas de pagamento', async () => {
    assert.equal(await oneValue('SELECT trade_name FROM store'), 'Minha loja');
    const methods = (await ctx.pool.query('SELECT code FROM payment_methods ORDER BY code')).rows;
    assert.deepEqual(methods.map((m) => m.code), ['cash', 'credit', 'debit', 'pix', 'signed_note']);
  });
});

describe('estoque', () => {
  it('estoque é a soma das movimentações e o online desconta a reserva, com piso em 0', async () => {
    await move('in', 12.5);
    await move('out', -2);
    let s = (await ctx.pool.query('SELECT * FROM stock_levels WHERE product_id = $1', [productId])).rows[0];
    assert.equal(s.stock, 10.5);
    assert.equal(s.counter_reserve, 5);
    assert.equal(s.available_online, 5.5);

    await move('out', -8);
    s = (await ctx.pool.query('SELECT * FROM stock_levels WHERE product_id = $1', [productId])).rows[0];
    assert.equal(s.stock, 2.5);
    assert.equal(s.available_online, 0);
  });

  it('movimentação não pode ser alterada, apagada nem truncada', async () => {
    const id = (await move('in', 1)).rows[0].id;
    await assert.rejects(
      ctx.pool.query('UPDATE stock_movements SET quantity = 99 WHERE id = $1', [id]),
      /imutável/,
    );
    await assert.rejects(ctx.pool.query('DELETE FROM stock_movements WHERE id = $1', [id]), /imutável/);
    await assert.rejects(ctx.pool.query('TRUNCATE stock_movements CASCADE'), /imutável/);
  });

  it('sinal da quantidade tem de bater com o tipo, e ajuste exige motivo', async () => {
    await assert.rejects(move('in', -1), { code: '23514' });
    await assert.rejects(move('out', 1), { code: '23514' });
    await assert.rejects(move('adjustment', 1), { code: '23514' });
    await move('adjustment', 1, { reason: 'quebra no descarregamento' });
  });
});

describe('produtos', () => {
  it('sell_online exige preço, peso e medidas', async () => {
    await assert.rejects(
      ctx.pool.query('UPDATE products SET sell_online = true WHERE id = $1', [productId]),
      { constraint: 'products_online_data' },
    );
    await ctx.pool.query(
      `UPDATE products SET weight_kg = 50.2, height_cm = 60, width_cm = 40, length_cm = 12,
              sell_online = true WHERE id = $1`,
      [productId],
    );
  });

  it('busca por nome ignora acento e maiúsculas', async () => {
    const found = await oneValue(
      `SELECT count(*) FROM products WHERE normalize_search(name) % normalize_search($1)`,
      ['címento cp ii'],
    );
    assert.equal(found, 1);
  });
});

describe('inventário', () => {
  it('só um inventário aberto por vez', async () => {
    await ctx.pool.query('INSERT INTO inventories (opened_by) VALUES ($1)', [userId]);
    await assert.rejects(ctx.pool.query('INSERT INTO inventories (opened_by) VALUES ($1)', [userId]), {
      constraint: 'inventories_one_open',
    });
  });
});

describe('pedidos', () => {
  it('itens só mudam com o pedido aberto e pedido finalizado só pode ser cancelado', async () => {
    const orderId = await oneValue('INSERT INTO orders (user_id) VALUES ($1) RETURNING id', [userId]);
    const itemId = await oneValue(
      `INSERT INTO order_items (order_id, product_id, quantity, unit_price, total)
       VALUES ($1, $2, 2, 38.9, 77.8) RETURNING id`,
      [orderId, productId],
    );
    await ctx.pool.query(
      `UPDATE orders SET subtotal = 77.8, total = 77.8, status = 'completed', completed_at = now()
       WHERE id = $1`,
      [orderId],
    );

    await assert.rejects(
      ctx.pool.query('UPDATE order_items SET quantity = 3 WHERE id = $1', [itemId]),
      /não está aberto/,
    );
    await assert.rejects(ctx.pool.query('UPDATE orders SET total = 1, subtotal = 1 WHERE id = $1', [orderId]), /finalizado/);

    await ctx.pool.query(
      `UPDATE orders SET status = 'canceled', canceled_at = now(), canceled_by = $2,
              cancel_reason = 'teste' WHERE id = $1`,
      [orderId, userId],
    );
    await assert.rejects(
      ctx.pool.query(`UPDATE orders SET status = 'open' WHERE id = $1`, [orderId]),
      /cancelado/,
    );
  });

  it('número do pedido é sequencial', async () => {
    const a = await oneValue('INSERT INTO orders (user_id) VALUES ($1) RETURNING number', [userId]);
    const b = await oneValue('INSERT INTO orders (user_id) VALUES ($1) RETURNING number', [userId]);
    assert.equal(b, a + 1);
  });
});

describe('inTransaction', () => {
  it('desfaz tudo quando a função lança erro', async () => {
    const { inTransaction } = await import('../src/db/pool.js');
    await assert.rejects(
      inTransaction(async (db) => {
        await db.query(`INSERT INTO categories (name) VALUES ('Hidráulica')`);
        throw new Error('falhou no meio');
      }),
      /falhou no meio/,
    );
    assert.equal(await oneValue(`SELECT count(*) FROM categories WHERE name = 'Hidráulica'`), 0);
  });
});
