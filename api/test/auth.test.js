import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from '../test-support/app.js';

let ctx;
before(async () => {
  ctx = await startApp();
});
after(() => ctx.stop());

const login = (user, password) => ctx.request('/api/auth/login', { method: 'POST', body: { login: user, password } });
const me = (cookie) => ctx.request('/api/auth/me', { headers: cookie ? { cookie } : {} });

describe('login', () => {
  it('cria a sessão com o cookie certo e não devolve o hash da senha', async () => {
    const u = await ctx.createUser();
    const r = await login(u.login.toUpperCase(), u.password);
    assert.equal(r.status, 200);
    assert.deepEqual(Object.keys(r.body.user).sort(), ['branch_id', 'branch_name', 'id', 'login', 'name', 'permissions', 'role']);

    const cookie = r.headers.get('set-cookie');
    assert.match(cookie, /^rv_session=[\w-]{43};/);
    for (const part of ['Path=/', 'Max-Age=43200', 'HttpOnly', 'SameSite=Lax']) assert.ok(cookie.includes(part), part);
    assert.ok(!cookie.includes('Secure'));

    // No banco fica o sha256 do token, nunca o token.
    const token = cookie.split(';')[0].split('=')[1];
    const { rows } = await ctx.pool.query('SELECT token_hash FROM sessions WHERE user_id = $1', [u.id]);
    assert.notEqual(rows[0].token_hash.toString(), token);

    assert.equal((await me(cookie.split(';')[0])).body.user.id, u.id);
  });

  it('recusa senha errada, login inexistente e usuário inativo com a mesma mensagem', async () => {
    const active = await ctx.createUser();
    const inactive = await ctx.createUser({ active: false });
    const responses = [await login(active.login, 'errada123'), await login('ninguem', 'qualquer1'), await login(inactive.login, inactive.password)];
    for (const r of responses) {
      assert.equal(r.status, 401);
      assert.equal(r.body.error.message, 'Usuário ou senha incorretos');
    }
  });

  it('valida os campos', async () => {
    const r = await ctx.request('/api/auth/login', { method: 'POST', body: { password: '' } });
    assert.equal(r.status, 422);
    assert.deepEqual(Object.keys(r.body.error.fields).sort(), ['login', 'password']);
  });

  it('bloqueia na 6ª tentativa em 15 minutos, mesmo com a senha certa', async () => {
    const u = await ctx.createUser();
    for (let i = 0; i < 5; i++) assert.equal((await login(u.login, 'errada123')).status, 401);
    const r = await login(u.login, u.password);
    assert.equal(r.status, 429);
    assert.equal(r.body.error.code, 'too_many_attempts');
  });
});

describe('sessão', () => {
  it('sem cookie ou com cookie inválido dá 401', async () => {
    assert.equal((await me()).status, 401);
    assert.equal((await me('rv_session=inventado')).status, 401);
  });

  it('sessão expirada dá 401', async () => {
    const s = await ctx.loginAs('operator');
    await ctx.pool.query(`UPDATE sessions SET expires_at = now() - interval '1 minute' WHERE user_id = $1`, [s.id]);
    assert.equal((await s.request('/api/auth/me')).status, 401);
  });

  it('logout apaga a sessão', async () => {
    const s = await ctx.loginAs('operator');
    const r = await s.request('/api/auth/logout', { method: 'POST' });
    assert.equal(r.status, 204);
    assert.match(r.headers.get('set-cookie'), /rv_session=; Path=\/; Max-Age=0/);
    assert.equal((await s.request('/api/auth/me')).status, 401);
  });
});

describe('usuários', () => {
  it('só admin acessa', async () => {
    const operator = await ctx.loginAs('operator');
    assert.equal((await operator.request('/api/users')).status, 403);
  });

  it('admin cria, lista e não pode repetir login', async () => {
    const admin = await ctx.loginAs('admin');
    const body = { name: 'Joana Caixa', login: 'joana', password: 'senha-segura', role: 'operator' };
    const created = await admin.request('/api/users', { method: 'POST', body });
    assert.equal(created.status, 201);
    assert.equal(created.body.password_hash, undefined);
    assert.equal((await login(body.login, body.password)).status, 200);

    const list = await admin.request('/api/users?q=joana');
    assert.equal(list.body.total, 1);
    assert.equal(list.body.per_page, 50);

    const repeated = await admin.request('/api/users', { method: 'POST', body });
    assert.equal(repeated.status, 409);
    assert.deepEqual(repeated.body.error.fields, { login: 'Já está em uso' });
  });

  it('valida senha curta e papel inexistente', async () => {
    const admin = await ctx.loginAs('admin');
    const r = await admin.request('/api/users', {
      method: 'POST',
      body: { name: 'X', login: 'xis', password: 'curta', role: 'gerente' },
    });
    assert.equal(r.status, 422);
    assert.deepEqual(Object.keys(r.body.error.fields).sort(), ['password', 'role']);
  });

  it('admin não desativa a si mesmo nem perde o próprio papel', async () => {
    const admin = await ctx.loginAs('admin');
    for (const body of [{ active: false }, { role: 'operator' }]) {
      const r = await admin.request(`/api/users/${admin.id}`, { method: 'PATCH', body });
      assert.equal(r.status, 422);
    }
  });

  it('desativar ou trocar a senha derruba as sessões do usuário', async () => {
    const admin = await ctx.loginAs('admin');
    const op1 = await ctx.loginAs('operator');
    const op2 = await ctx.loginAs('operator');

    await admin.request(`/api/users/${op1.id}`, { method: 'PATCH', body: { active: false } });
    assert.equal((await op1.request('/api/auth/me')).status, 401);

    await admin.request(`/api/users/${op2.id}`, { method: 'PATCH', body: { password: 'nova-senha-1' } });
    assert.equal((await op2.request('/api/auth/me')).status, 401);
    assert.equal((await login(op2.login, 'nova-senha-1')).status, 200);
  });

  it('trocar a própria senha mantém a sessão atual', async () => {
    const admin = await ctx.loginAs('admin');
    await admin.request(`/api/users/${admin.id}`, { method: 'PATCH', body: { password: 'outra-senha' } });
    assert.equal((await admin.request('/api/auth/me')).status, 200);
  });

  it('id inexistente dá 404 e id inválido dá 400', async () => {
    const admin = await ctx.loginAs('admin');
    assert.equal((await admin.request('/api/users/999999')).status, 404);
    assert.equal((await admin.request('/api/users/abc')).status, 400);
  });
});

describe('usuários lembrados no aparelho', () => {
  const remembered = (users) => ctx.request('/api/auth/remembered', { method: 'POST', body: { users } });

  it('a chave vale até trocar a senha ou desativar o usuário, e não serve sem ela', async () => {
    const admin = await ctx.loginAs('admin');
    const a = await ctx.createUser();
    const b = await ctx.createUser();
    const keyA = (await login(a.login, a.password)).body.remember_key;
    const keyB = (await login(b.login, b.password)).body.remember_key;
    assert.match(keyA, /^[\w-]{43}$/);
    const both = [{ login: a.login, key: keyA }, { login: b.login, key: keyB }];
    assert.deepEqual((await remembered(both)).body.valid, [a.login, b.login]);
    // Login solto, chave de outro ou chave inventada não confirmam nada.
    assert.deepEqual((await remembered([{ login: a.login, key: keyB }, { login: a.login, key: 'x' }, { login: a.login }])).body.valid, []);

    await admin.request(`/api/users/${a.id}`, { method: 'PATCH', body: { password: 'senha-nova-123' } });
    await admin.request(`/api/users/${b.id}`, { method: 'PATCH', body: { active: false } });
    assert.deepEqual((await remembered(both)).body.valid, []);
  });

  it('a marca da loja sai sem login, sem os dados da notinha', async () => {
    const r = await ctx.request('/api/brand');
    assert.equal(r.status, 200);
    assert.deepEqual(Object.keys(r.body).sort(), ['accent_color', 'brand_color', 'logo', 'trade_name']);
  });
});
