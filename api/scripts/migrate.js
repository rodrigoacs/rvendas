import { pool } from '../src/db/pool.js';
import { aplicarMigracoes } from '../src/db/migracoes.js';

try {
  const novas = await aplicarMigracoes(pool, { log: console.log });
  console.log(novas.length ? `${novas.length} migration(s) aplicada(s).` : 'Banco já está atualizado.');
} catch (erro) {
  console.error(erro.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
