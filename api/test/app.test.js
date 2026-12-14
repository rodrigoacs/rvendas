import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { iniciarApp } from '../test-apoio/app.js';

let ctx;
before(async () => {
  ctx = await iniciarApp();
});
after(() => ctx.encerrar());

describe('GET /api/saude', () => {
  it('responde ok quando o banco está de pé', async () => {
    const { status, corpo } = await ctx.requisitar('/api/saude');
    assert.equal(status, 200);
    assert.deepEqual(corpo, { status: 'ok', banco: 'ok' });
  });
});

describe('tratador de erros', () => {
  it('rota inexistente devolve 404 no formato padrão', async () => {
    const { status, corpo } = await ctx.requisitar('/api/nao-existe');
    assert.equal(status, 404);
    assert.equal(corpo.erro.codigo, 'nao_encontrado');
    assert.match(corpo.erro.mensagem, /GET \/api\/nao-existe/);
  });

  it('JSON malformado devolve 400 no formato padrão', async () => {
    const { status, corpo } = await ctx.requisitar('/api/saude', { metodo: 'POST', corpo: '{"a":' });
    assert.equal(status, 400);
    assert.equal(corpo.erro.codigo, 'requisicao_invalida');
  });

  it('não expõe o cabeçalho x-powered-by', async () => {
    const { headers } = await ctx.requisitar('/api/saude');
    assert.equal(headers.get('x-powered-by'), null);
  });
});
