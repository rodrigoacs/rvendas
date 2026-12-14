// npm run dev:local: sobe o Postgres de dev, aplica as migrations e roda a API e a web juntas.
// Ctrl+C encerra as duas. O banco continua de pé (npm run db:down para derrubar).

import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { styleText } from 'node:util';

const raiz = fileURLToPath(new URL('..', import.meta.url));
const api = join(raiz, 'api');
const web = join(raiz, 'web');

function passo(titulo, comando, args, cwd = raiz) {
  console.log(styleText('cyan', `\n> ${titulo}`));
  const { status } = spawnSync(comando, args, { cwd, stdio: 'inherit' });
  if (status !== 0) {
    console.error(styleText('red', `Falhou: ${titulo}`));
    process.exit(status ?? 1);
  }
}

if (!existsSync(join(api, '.env'))) {
  copyFileSync(join(api, '.env.example'), join(api, '.env'));
  console.log(styleText('yellow', 'api/.env não existia: criado a partir do api/.env.example'));
}
for (const pasta of [api, web]) {
  if (!existsSync(join(pasta, 'node_modules'))) passo(`npm install em ${pasta}`, 'npm', ['install'], pasta);
}

passo('Subindo o Postgres de dev', 'docker', ['compose', '-f', 'docker-compose.dev.yml', 'up', '-d', '--wait']);
passo('Aplicando migrations', 'node', ['--env-file=.env', 'scripts/migrate.js'], api);

const processos = [];

function rodar(nome, cor, comando, args, cwd) {
  const filho = spawn(comando, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
  const prefixo = styleText(cor, `[${nome}]`);
  for (const saida of [filho.stdout, filho.stderr]) {
    createInterface({ input: saida }).on('line', (linha) => console.log(`${prefixo} ${linha}`));
  }
  filho.on('exit', (codigo) => {
    console.log(`${prefixo} encerrou (código ${codigo ?? 'sinal'})`);
    encerrar();
  });
  processos.push(filho);
}

let encerrando = false;
function encerrar() {
  if (encerrando) return;
  encerrando = true;
  for (const p of processos) if (p.exitCode === null) p.kill('SIGTERM');
}

process.on('SIGINT', encerrar);
process.on('SIGTERM', encerrar);

console.log(styleText('cyan', '\n> Rodando API (http://localhost:3000) e web (http://localhost:5173). Ctrl+C para sair.\n'));
rodar('api', 'magenta', 'node', ['--env-file=.env', '--watch', 'src/server.js'], api);
// Vite chamado direto, sem npx: matar o npx não mata o vite que ele inicia.
rodar('web', 'green', 'node', ['node_modules/vite/bin/vite.js', '--port', '5173', '--strictPort'], web);
