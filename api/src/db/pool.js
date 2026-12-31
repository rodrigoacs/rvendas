import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { config } from '../config.js';

// numeric(12,3) e numeric(12,2) cabem com folga na precisão de um double.
// Contas de dinheiro que precisem de arredondamento exato ficam no SQL.
pg.types.setTypeParser(pg.types.builtins.NUMERIC, (v) => Number(v));
// count(*) e somas de inteiros vêm como int8.
pg.types.setTypeParser(pg.types.builtins.INT8, (v) => Number(v));

export const pool = new pg.Pool({ connectionString: config.databaseUrl });

// Quem está fazendo a requisição ({ user_id, ip, user_agent, request }), para a auditoria (audit_log).
export const actor = new AsyncLocalStorage();

/**
 * Roda `fn(client)` numa transação. Faz COMMIT se `fn` terminar e ROLLBACK se lançar erro.
 * Toda gravação passa por aqui, mesmo a de um comando só: é onde a auditoria fica sabendo quem fez.
 * Os repositórios recebem `db` (o pool ou o client da transação) para rodarem dentro dela.
 */
export async function inTransaction(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    if (actor.getStore()) {
      const who = JSON.stringify({ ...actor.getStore(), operation: randomUUID() });
      await client.query("SELECT set_config('app.actor', $1, true)", [who]);
    }
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}
