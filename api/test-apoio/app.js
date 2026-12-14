// Sobe a app contra um banco novo, criado só para o arquivo de teste que chamou.
// O `node --test` roda cada arquivo num processo próprio, então cada um tem o seu banco e os
// testes podem rodar em paralelo sem um ver os dados do outro.
//
// O DATABASE_URL do .env.test aponta para um banco de manutenção (ex.: `postgres`) num servidor
// onde o usuário pode criar bancos. Nada de src/ é importado antes de trocarmos o DATABASE_URL.

import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import pg from 'pg';

async function comBancoDeManutencao(url, fn) {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

export async function iniciarApp() {
  const urlManutencao = process.env.DATABASE_URL;
  if (!urlManutencao) throw new Error('DATABASE_URL não definida: rode com --env-file=.env.test');

  // Nome gerado aqui, nunca vindo de fora. CREATE DATABASE não aceita parâmetro.
  const nome = `rvendas_teste_${randomBytes(6).toString('hex')}`;
  await comBancoDeManutencao(urlManutencao, (c) =>
    c.query(`CREATE DATABASE ${pg.escapeIdentifier(nome)}`),
  );

  const url = new URL(urlManutencao);
  url.pathname = `/${nome}`;
  process.env.DATABASE_URL = url.toString();

  const { pool } = await import('../src/db/pool.js');
  const { aplicarMigracoes } = await import('../src/db/migracoes.js');
  await aplicarMigracoes(pool);

  const { app } = await import('../src/app.js');
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;

  async function requisitar(caminho, { metodo = 'GET', corpo, headers = {} } = {}) {
    const resposta = await fetch(base + caminho, {
      method: metodo,
      headers: { ...(corpo !== undefined && { 'content-type': 'application/json' }), ...headers },
      body: corpo === undefined ? undefined : typeof corpo === 'string' ? corpo : JSON.stringify(corpo),
    });
    const texto = await resposta.text();
    return { status: resposta.status, headers: resposta.headers, corpo: texto ? JSON.parse(texto) : null };
  }

  async function encerrar() {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    await pool.end();
    await comBancoDeManutencao(urlManutencao, (c) =>
      c.query(`DROP DATABASE IF EXISTS ${pg.escapeIdentifier(nome)} WITH (FORCE)`),
    );
  }

  return { base, pool, requisitar, encerrar };
}
