// Cria um usuário admin. Interativo: pede nome, login e senha (a senha não aparece na tela).
// Também aceita as quatro linhas pela entrada padrão: nome, login, senha e confirmação.
import { createInterface } from 'node:readline';
import { pool } from '../src/db/pool.js';
import { create } from '../src/modules/users/service.js';

const lines = createInterface({ input: process.stdin })[Symbol.asyncIterator]();
const interactive = process.stdin.isTTY;

async function ask(text) {
  process.stdout.write(text);
  const { value = '' } = await lines.next();
  if (!interactive) process.stdout.write('\n');
  return value;
}

// Em modo raw o terminal não ecoa o que é digitado, mas também não aplica Backspace nem Ctrl+C:
// os dois chegam como caracteres e são tratados aqui.
async function askPassword(text) {
  if (interactive) process.stdin.setRawMode(true);
  try {
    const chars = [];
    for (const c of await ask(text)) {
      if (c === '\u0003') process.exit(130);
      if (c === '\u007f' || c === '\b') chars.pop();
      else chars.push(c);
    }
    return chars.join('');
  } finally {
    if (interactive) {
      process.stdin.setRawMode(false);
      process.stdout.write('\n');
    }
  }
}

try {
  const name = await ask('Nome: ');
  const login = await ask('Login: ');
  const password = await askPassword('Senha (mínimo 8 caracteres): ');
  if (password !== (await askPassword('Repita a senha: '))) throw new Error('As senhas não conferem');

  const user = await create({ name, login, password, role: 'admin' });
  console.log(`Admin criado: ${user.name} (login ${user.login}, id ${user.id})`);
} catch (error) {
  const fields = error.fields ? Object.entries(error.fields).map(([f, m]) => `  ${f}: ${m}`).join('\n') : '';
  console.error(`Não foi possível criar o admin: ${error.message}${fields && `\n${fields}`}`);
  process.exitCode = 1;
} finally {
  process.stdin.destroy();
  await pool.end();
}
