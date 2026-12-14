import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const PASTA = fileURLToPath(new URL('../../migrations/', import.meta.url));
// Número arbitrário e fixo: impede duas instâncias de aplicarem migrations ao mesmo tempo.
const TRAVA = 7_172_026;

/**
 * Aplica, em ordem de nome, os arquivos .sql de `migrations/` que ainda não estão em
 * `schema_migrations`. Cada arquivo roda na sua própria transação. Devolve os nomes aplicados.
 */
export async function aplicarMigracoes(pool, { log = () => {} } = {}) {
  const client = await pool.connect();
  try {
    await client.query('SELECT pg_advisory_lock($1)', [TRAVA]);
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        nome        text PRIMARY KEY,
        aplicada_em timestamptz NOT NULL DEFAULT now()
      )`);

    const { rows } = await client.query('SELECT nome FROM schema_migrations');
    const aplicadas = new Set(rows.map((r) => r.nome));
    const arquivos = (await readdir(PASTA)).filter((a) => a.endsWith('.sql')).sort();
    const novas = [];

    for (const nome of arquivos) {
      if (aplicadas.has(nome)) continue;
      const sql = await readFile(join(PASTA, nome), 'utf8');
      try {
        await client.query('BEGIN');
        await client.query(sql);
        await client.query('INSERT INTO schema_migrations (nome) VALUES ($1)', [nome]);
        await client.query('COMMIT');
      } catch (erro) {
        await client.query('ROLLBACK');
        erro.message = `Migration ${nome} falhou: ${erro.message}`;
        throw erro;
      }
      log(`aplicada: ${nome}`);
      novas.push(nome);
    }
    return novas;
  } finally {
    await client.query('SELECT pg_advisory_unlock($1)', [TRAVA]).catch(() => {});
    client.release();
  }
}
