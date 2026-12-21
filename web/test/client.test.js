import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { api } from '../src/api/client.js';

const respond = (status, body) => {
  globalThis.fetch = async () => new Response(body, { status });
};

describe('cliente da API', () => {
  it('página HTML do proxy (504) vira erro legível, não falha de JSON.parse', async () => {
    respond(504, '<html><body>504 Gateway Time-out</body></html>');
    await assert.rejects(api.patch('/orders/1/items/1', { quantity: 2 }), (e) => {
      assert.equal(e.status, 504);
      assert.equal(e.code, 'no_response');
      assert.match(e.message, /demorou demais/);
      return true;
    });
  });

  it('erro da API continua com código e campos', async () => {
    respond(422, JSON.stringify({ error: { code: 'invalid_data', message: 'Dados inválidos', fields: { quantity: 'Inválida' } } }));
    await assert.rejects(api.post('/x', {}), (e) => e.code === 'invalid_data' && e.fields.quantity === 'Inválida');
  });
});
