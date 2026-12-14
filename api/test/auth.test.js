import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { iniciarApp } from '../test-apoio/app.js';

let ctx;
before(async () => {
  ctx = await iniciarApp();
});
after(() => ctx.encerrar());

const login = (email, senha) => ctx.requisitar('/api/auth/login', { metodo: 'POST', corpo: { email, senha } });
const eu = (cookie) => ctx.requisitar('/api/auth/eu', { headers: cookie ? { cookie } : {} });

describe('login', () => {
  it('cria a sessão com o cookie certo e não devolve o hash da senha', async () => {
    const u = await ctx.criarUsuario();
    const r = await login(u.email.toUpperCase(), u.senha);
    assert.equal(r.status, 200);
    assert.deepEqual(Object.keys(r.corpo.usuario).sort(), ['email', 'id', 'nome', 'papel']);

    const cookie = r.headers.get('set-cookie');
    assert.match(cookie, /^rv_sessao=[\w-]{43};/);
    for (const parte of ['Path=/', 'Max-Age=43200', 'HttpOnly', 'SameSite=Lax']) assert.ok(cookie.includes(parte), parte);
    assert.ok(!cookie.includes('Secure'));

    // No banco fica o sha256 do token, nunca o token.
    const token = cookie.split(';')[0].split('=')[1];
    const { rows } = await ctx.pool.query('SELECT token_hash FROM sessoes WHERE usuario_id = $1', [u.id]);
    assert.notEqual(rows[0].token_hash.toString(), token);

    assert.equal((await eu(cookie.split(';')[0])).corpo.usuario.id, u.id);
  });

  it('recusa senha errada, e-mail inexistente e usuário inativo com a mesma mensagem', async () => {
    const ativo = await ctx.criarUsuario();
    const inativo = await ctx.criarUsuario({ ativo: false });
    const respostas = [await login(ativo.email, 'errada123'), await login('ninguem@teste.com', 'qualquer1'), await login(inativo.email, inativo.senha)];
    for (const r of respostas) {
      assert.equal(r.status, 401);
      assert.equal(r.corpo.erro.mensagem, 'E-mail ou senha incorretos');
    }
  });

  it('valida os campos', async () => {
    const r = await ctx.requisitar('/api/auth/login', { metodo: 'POST', corpo: { email: 'x' } });
    assert.equal(r.status, 422);
    assert.deepEqual(Object.keys(r.corpo.erro.campos).sort(), ['email', 'senha']);
  });

  it('bloqueia na 6ª tentativa em 15 minutos, mesmo com a senha certa', async () => {
    const u = await ctx.criarUsuario();
    for (let i = 0; i < 5; i++) assert.equal((await login(u.email, 'errada123')).status, 401);
    const r = await login(u.email, u.senha);
    assert.equal(r.status, 429);
    assert.equal(r.corpo.erro.codigo, 'muitas_tentativas');
  });
});

describe('sessão', () => {
  it('sem cookie ou com cookie inválido dá 401', async () => {
    assert.equal((await eu()).status, 401);
    assert.equal((await eu('rv_sessao=inventado')).status, 401);
  });

  it('sessão expirada dá 401', async () => {
    const s = await ctx.entrarComo('operador');
    await ctx.pool.query(`UPDATE sessoes SET expira_em = now() - interval '1 minute' WHERE usuario_id = $1`, [s.id]);
    assert.equal((await s.requisitar('/api/auth/eu')).status, 401);
  });

  it('logout apaga a sessão', async () => {
    const s = await ctx.entrarComo('operador');
    const r = await s.requisitar('/api/auth/logout', { metodo: 'POST' });
    assert.equal(r.status, 204);
    assert.match(r.headers.get('set-cookie'), /rv_sessao=; Path=\/; Max-Age=0/);
    assert.equal((await s.requisitar('/api/auth/eu')).status, 401);
  });
});

describe('usuários', () => {
  it('só admin acessa', async () => {
    const operador = await ctx.entrarComo('operador');
    assert.equal((await operador.requisitar('/api/usuarios')).status, 403);
  });

  it('admin cria, lista e não pode repetir e-mail', async () => {
    const admin = await ctx.entrarComo('admin');
    const corpo = { nome: 'Joana Caixa', email: 'joana@realmaterial.com', senha: 'senha-segura', papel: 'operador' };
    const criado = await admin.requisitar('/api/usuarios', { metodo: 'POST', corpo });
    assert.equal(criado.status, 201);
    assert.equal(criado.corpo.senha_hash, undefined);
    assert.equal((await login(corpo.email, corpo.senha)).status, 200);

    const lista = await admin.requisitar('/api/usuarios?q=joana');
    assert.equal(lista.corpo.total, 1);
    assert.equal(lista.corpo.por_pagina, 50);

    const repetido = await admin.requisitar('/api/usuarios', { metodo: 'POST', corpo });
    assert.equal(repetido.status, 409);
    assert.deepEqual(repetido.corpo.erro.campos, { email: 'Já está em uso' });
  });

  it('valida senha curta e papel inexistente', async () => {
    const admin = await ctx.entrarComo('admin');
    const r = await admin.requisitar('/api/usuarios', {
      metodo: 'POST',
      corpo: { nome: 'X', email: 'x@teste.com', senha: 'curta', papel: 'gerente' },
    });
    assert.equal(r.status, 422);
    assert.deepEqual(Object.keys(r.corpo.erro.campos).sort(), ['papel', 'senha']);
  });

  it('admin não desativa a si mesmo nem perde o próprio papel', async () => {
    const admin = await ctx.entrarComo('admin');
    for (const corpo of [{ ativo: false }, { papel: 'operador' }]) {
      const r = await admin.requisitar(`/api/usuarios/${admin.id}`, { metodo: 'PATCH', corpo });
      assert.equal(r.status, 422);
    }
  });

  it('desativar ou trocar a senha derruba as sessões do usuário', async () => {
    const admin = await ctx.entrarComo('admin');
    const op1 = await ctx.entrarComo('operador');
    const op2 = await ctx.entrarComo('operador');

    await admin.requisitar(`/api/usuarios/${op1.id}`, { metodo: 'PATCH', corpo: { ativo: false } });
    assert.equal((await op1.requisitar('/api/auth/eu')).status, 401);

    await admin.requisitar(`/api/usuarios/${op2.id}`, { metodo: 'PATCH', corpo: { senha: 'nova-senha-1' } });
    assert.equal((await op2.requisitar('/api/auth/eu')).status, 401);
    assert.equal((await login(op2.email, 'nova-senha-1')).status, 200);
  });

  it('trocar a própria senha mantém a sessão atual', async () => {
    const admin = await ctx.entrarComo('admin');
    await admin.requisitar(`/api/usuarios/${admin.id}`, { metodo: 'PATCH', corpo: { senha: 'outra-senha' } });
    assert.equal((await admin.requisitar('/api/auth/eu')).status, 200);
  });

  it('id inexistente dá 404 e id inválido dá 400', async () => {
    const admin = await ctx.entrarComo('admin');
    assert.equal((await admin.requisitar('/api/usuarios/999999')).status, 404);
    assert.equal((await admin.requisitar('/api/usuarios/abc')).status, 400);
  });
});
