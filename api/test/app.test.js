import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from '../test-support/app.js';

let ctx;
before(async () => {
  ctx = await startApp();
});
after(() => ctx.stop());

describe('GET /api/health', () => {
  it('responde ok quando o banco está de pé', async () => {
    const { status, body } = await ctx.request('/api/health');
    assert.equal(status, 200);
    assert.deepEqual(body, { status: 'ok', database: 'ok' });
  });
});

describe('tratador de erros', () => {
  it('rota inexistente devolve 404 no formato padrão', async () => {
    const { status, body } = await ctx.request('/api/does-not-exist');
    assert.equal(status, 404);
    assert.equal(body.error.code, 'not_found');
    assert.match(body.error.message, /GET \/api\/does-not-exist/);
  });

  it('JSON malformado devolve 400 no formato padrão', async () => {
    const { status, body } = await ctx.request('/api/health', { method: 'POST', body: '{"a":' });
    assert.equal(status, 400);
    assert.equal(body.error.code, 'bad_request');
  });

  it('não expõe o cabeçalho x-powered-by', async () => {
    const { headers } = await ctx.request('/api/health');
    assert.equal(headers.get('x-powered-by'), null);
  });
});
