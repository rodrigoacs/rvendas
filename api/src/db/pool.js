import pg from 'pg';
import { config } from '../config.js';

// numeric(12,3) e numeric(12,2) cabem com folga na precisão de um double.
// Contas de dinheiro que precisem de arredondamento exato ficam no SQL.
pg.types.setTypeParser(pg.types.builtins.NUMERIC, (v) => Number(v));
// count(*) e somas de inteiros vêm como int8.
pg.types.setTypeParser(pg.types.builtins.INT8, (v) => Number(v));

export const pool = new pg.Pool({ connectionString: config.databaseUrl });

/**
 * Roda `fn(client)` numa transação. Faz COMMIT se `fn` terminar e ROLLBACK se lançar erro.
 * Os repositórios recebem `db` (o pool ou o client da transação) para rodarem dentro dela.
 */
export async function inTransaction(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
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
