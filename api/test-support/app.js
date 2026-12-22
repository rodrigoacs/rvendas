// Sobe a app contra um banco novo, criado só para o arquivo de teste que chamou.
// O `node --test` roda cada arquivo num processo próprio, então cada um tem o seu banco e os
// testes podem rodar em paralelo sem um ver os dados do outro.
//
// O DATABASE_URL do .env.test aponta para um banco de manutenção (ex.: `postgres`) num servidor
// onde o usuário pode criar bancos. Nada de src/ é importado antes de trocarmos o DATABASE_URL.

import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';

async function withMaintenanceDb(url, fn) {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

export async function startApp() {
  const maintenanceUrl = process.env.DATABASE_URL;
  if (!maintenanceUrl) throw new Error('DATABASE_URL não definida: rode com --env-file=.env.test');

  // Nome gerado aqui, nunca vindo de fora. CREATE DATABASE não aceita parâmetro.
  const name = `rvendas_teste_${randomBytes(6).toString('hex')}`;
  await withMaintenanceDb(maintenanceUrl, (c) =>
    c.query(`CREATE DATABASE ${pg.escapeIdentifier(name)}`),
  );

  const url = new URL(maintenanceUrl);
  url.pathname = `/${name}`;
  process.env.DATABASE_URL = url.toString();
  const imagesDir = await mkdtemp(join(tmpdir(), 'rvendas-images-'));
  process.env.IMAGES_DIR = imagesDir;

  const { pool } = await import('../src/db/pool.js');
  const { applyMigrations } = await import('../src/db/migrations.js');
  await applyMigrations(pool);

  const { app } = await import('../src/app.js');
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;

  async function request(path, { method = 'GET', body, headers = {} } = {}) {
    const response = await fetch(base + path, {
      method,
      headers: { ...(body !== undefined && { 'content-type': 'application/json' }), ...headers },
      body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    });
    const text = await response.text();
    return { status: response.status, headers: response.headers, body: text ? JSON.parse(text) : null };
  }

  let sequence = 0;
  async function createUser({ role = 'operator', password = 'senha-de-teste', active = true, branchId = null } = {}) {
    const { hashPassword } = await import('../src/lib/password.js');
    const login = `${role}${++sequence}`;
    const { rows } = await pool.query(
      `INSERT INTO users (name, login, password_hash, role, active, branch_id)
       VALUES ($1, $2, $3, $4, $5, coalesce($6, first_branch())) RETURNING id`,
      [`${role} ${sequence}`, login, await hashPassword(password), role, active, branchId],
    );
    return { id: rows[0].id, login, password, role };
  }

  /** Cria um usuário, faz login e devolve um `request` que já manda o cookie da sessão. */
  async function loginAs(role, { branchId } = {}) {
    const user = await createUser({ role, branchId });
    const login = await request('/api/auth/login', {
      method: 'POST',
      body: { login: user.login, password: user.password },
    });
    const cookie = login.headers.get('set-cookie').split(';')[0];
    return {
      ...user,
      cookie,
      request: (path, options = {}) => request(path, { ...options, headers: { cookie, ...options.headers } }),
    };
  }

  async function stop() {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    await pool.end();
    await rm(imagesDir, { recursive: true, force: true });
    await withMaintenanceDb(maintenanceUrl, (c) =>
      c.query(`DROP DATABASE IF EXISTS ${pg.escapeIdentifier(name)} WITH (FORCE)`),
    );
  }

  return { base, pool, request, createUser, loginAs, stop };
}
