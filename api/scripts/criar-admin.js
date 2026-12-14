// Cria um usuário admin. Interativo: pede nome, login e senha (a senha não aparece na tela).
// Também aceita as quatro linhas pela entrada padrão: nome, login, senha e confirmação.
import { createInterface } from 'node:readline';
import { pool } from '../src/db/pool.js';
import { criar } from '../src/modulos/usuarios/servico.js';

const linhas = createInterface({ input: process.stdin })[Symbol.asyncIterator]();
const interativo = process.stdin.isTTY;

async function perguntar(texto) {
  process.stdout.write(texto);
  const { value = '' } = await linhas.next();
  if (!interativo) process.stdout.write('\n');
  return value;
}

// Em modo raw o terminal não ecoa o que é digitado, mas também não aplica Backspace nem Ctrl+C:
// os dois chegam como caracteres e são tratados aqui.
async function perguntarSenha(texto) {
  if (interativo) process.stdin.setRawMode(true);
  try {
    const chars = [];
    for (const c of await perguntar(texto)) {
      if (c === '\u0003') process.exit(130);
      if (c === '\u007f' || c === '\b') chars.pop();
      else chars.push(c);
    }
    return chars.join('');
  } finally {
    if (interativo) {
      process.stdin.setRawMode(false);
      process.stdout.write('\n');
    }
  }
}

try {
  const nome = await perguntar('Nome: ');
  const login = await perguntar('Login: ');
  const senha = await perguntarSenha('Senha (mínimo 8 caracteres): ');
  if (senha !== (await perguntarSenha('Repita a senha: '))) throw new Error('As senhas não conferem');

  const usuario = await criar({ nome, login, senha, papel: 'admin' });
  console.log(`Admin criado: ${usuario.nome} (login ${usuario.login}, id ${usuario.id})`);
} catch (erro) {
  const campos = erro.campos ? Object.entries(erro.campos).map(([c, m]) => `  ${c}: ${m}`).join('\n') : '';
  console.error(`Não foi possível criar o admin: ${erro.message}${campos && `\n${campos}`}`);
  process.exitCode = 1;
} finally {
  process.stdin.destroy();
  await pool.end();
}
