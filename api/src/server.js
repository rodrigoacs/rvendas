import { app } from './app.js';
import { config } from './config.js';
import { pool } from './db/pool.js';
import { apagarExpiradas } from './modulos/auth/repositorio.js';

async function limparSessoes() {
  try {
    const n = await apagarExpiradas(pool);
    if (n) console.log(`${n} sessão(ões) expirada(s) apagada(s)`);
  } catch (erro) {
    console.error('[sessoes] falha na limpeza:', erro.message);
  }
}
limparSessoes();
const limpeza = setInterval(limparSessoes, 60 * 60 * 1000);

const server = app.listen(config.porta, () => {
  console.log(`rvendas API ouvindo na porta ${config.porta}`);
});

function encerrar(sinal) {
  console.log(`${sinal} recebido, encerrando...`);
  clearInterval(limpeza);
  server.close(async () => {
    await pool.end();
    process.exit(0);
  });
}

process.on('SIGTERM', () => encerrar('SIGTERM'));
process.on('SIGINT', () => encerrar('SIGINT'));
