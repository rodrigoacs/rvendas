import { app } from './app.js';
import { config } from './config.js';
import { pool } from './db/pool.js';

const server = app.listen(config.porta, () => {
  console.log(`rvendas API ouvindo na porta ${config.porta}`);
});

function encerrar(sinal) {
  console.log(`${sinal} recebido, encerrando...`);
  server.close(async () => {
    await pool.end();
    process.exit(0);
  });
}

process.on('SIGTERM', () => encerrar('SIGTERM'));
process.on('SIGINT', () => encerrar('SIGINT'));
