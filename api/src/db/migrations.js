import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const FOLDER = fileURLToPath(new URL('../../migrations/', import.meta.url));
// Número arbitrário e fixo: impede duas instâncias de aplicarem migrations ao mesmo tempo.
const LOCK = 7_172_026;

/**
 * Aplica, em ordem de nome, os arquivos .sql de `migrations/` que ainda não estão em
 * `schema_migrations`. Cada arquivo roda na sua própria transação. Devolve os nomes aplicados.
 */
export async function applyMigrations(pool, { log = () => {} } = {}) {
  const client = await pool.connect();
  try {
    await client.query('SELECT pg_advisory_lock($1)', [LOCK]);
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        name       text PRIMARY KEY,
        applied_at timestamptz NOT NULL DEFAULT now()
      )`);

    const { rows } = await client.query('SELECT name FROM schema_migrations');
    const applied = new Set(rows.map((r) => r.name));
    const files = (await readdir(FOLDER)).filter((f) => f.endsWith('.sql')).sort();
    const added = [];

    for (const name of files) {
      if (applied.has(name)) continue;
      const sql = await readFile(join(FOLDER, name), 'utf8');
      try {
        await client.query('BEGIN');
        await client.query(sql);
        await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [name]);
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK');
        error.message = `Migration ${name} falhou: ${error.message}`;
        throw error;
      }
      log(`aplicada: ${name}`);
      added.push(name);
    }
    return added;
  } finally {
    await client.query('SELECT pg_advisory_unlock($1)', [LOCK]).catch(() => {});
    client.release();
  }
}
