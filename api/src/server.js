import { app } from './app.js';
import { config } from './config.js';
import { pool } from './db/pool.js';
import { deleteExpired } from './modules/auth/repository.js';

async function cleanSessions() {
  try {
    const n = await deleteExpired(pool);
    if (n) console.log(`${n} sessão(ões) expirada(s) apagada(s)`);
  } catch (error) {
    console.error('[sessions] falha na limpeza:', error.message);
  }
}
cleanSessions();
const cleanup = setInterval(cleanSessions, 60 * 60 * 1000);

const server = app.listen(config.port, () => {
  console.log(`RVendas API ouvindo na porta ${config.port}`);
});

function shutdown(signal) {
  console.log(`${signal} recebido, encerrando...`);
  clearInterval(cleanup);
  server.close(async () => {
    await pool.end();
    process.exit(0);
  });
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
