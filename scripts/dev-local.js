// npm run dev:local: sobe o Postgres de dev, aplica as migrations e roda a API e a web juntas.
// Ctrl+C encerra as duas. O banco continua de pé (npm run db:down para derrubar).

import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { styleText } from 'node:util';

const root = fileURLToPath(new URL('..', import.meta.url));
const api = join(root, 'api');
const web = join(root, 'web');

function step(title, command, args, cwd = root) {
  console.log(styleText('cyan', `\n> ${title}`));
  const { status } = spawnSync(command, args, { cwd, stdio: 'inherit' });
  if (status !== 0) {
    console.error(styleText('red', `Falhou: ${title}`));
    process.exit(status ?? 1);
  }
}

if (!existsSync(join(api, '.env'))) {
  copyFileSync(join(api, '.env.example'), join(api, '.env'));
  console.log(styleText('yellow', 'api/.env não existia: criado a partir do api/.env.example'));
}
for (const dir of [api, web]) {
  if (!existsSync(join(dir, 'node_modules'))) step(`npm install em ${dir}`, 'npm', ['install'], dir);
}

step('Subindo o Postgres de dev', 'docker', ['compose', '-f', 'docker-compose.dev.yml', 'up', '-d', '--wait']);
step('Aplicando migrations', 'node', ['--env-file=.env', 'scripts/migrate.js'], api);

const children = [];

function run(name, color, command, args, cwd) {
  const child = spawn(command, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
  const prefix = styleText(color, `[${name}]`);
  for (const output of [child.stdout, child.stderr]) {
    createInterface({ input: output }).on('line', (line) => console.log(`${prefix} ${line}`));
  }
  child.on('exit', (code) => {
    console.log(`${prefix} encerrou (código ${code ?? 'sinal'})`);
    shutdown();
  });
  children.push(child);
}

let shuttingDown = false;
function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const c of children) if (c.exitCode === null) c.kill('SIGTERM');
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

console.log(styleText('cyan', '\n> Rodando API (http://localhost:3000) e web (http://localhost:5173). Ctrl+C para sair.\n'));
run('api', 'magenta', 'node', ['--env-file=.env', '--watch', 'src/server.js'], api);
// Vite chamado direto, sem npx: matar o npx não mata o vite que ele inicia.
run('web', 'green', 'node', ['node_modules/vite/bin/vite.js', '--port', '5173', '--strictPort'], web);
