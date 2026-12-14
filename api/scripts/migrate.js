import { pool } from '../src/db/pool.js';
import { applyMigrations } from '../src/db/migrations.js';

try {
  const applied = await applyMigrations(pool, { log: console.log });
  console.log(applied.length ? `${applied.length} migration(s) aplicada(s).` : 'Banco já está atualizado.');
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
