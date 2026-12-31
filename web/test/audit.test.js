import { readFileSync, readdirSync } from 'node:fs';
import { it } from 'node:test';
import assert from 'node:assert/strict';
import { ENTITIES, PARTS, fieldValue } from '../src/composables/audit.js';

it('valores da auditoria saem como se lê na loja', () => {
  assert.equal(fieldValue('price', 12.5), 'R$\u00a012,50');
  assert.equal(fieldValue('price', null), 'vazio');
  assert.equal(fieldValue('active', false), 'Não');
  assert.equal(fieldValue('quantity', -1.5), '-1,5');
  assert.equal(fieldValue('status', 'completed', 'orders'), 'Finalizada');
  assert.equal(fieldValue('status', 'closed', 'inventories'), 'fechado');
  assert.equal(fieldValue('mobile', '(dado apagado)'), '(dado apagado)');
  assert.equal(fieldValue('month', '2026-12-01'), '12/2026');
  assert.equal(fieldValue('completed_at', '2026-12-31T14:06:50Z'), '31/12/2026,\u00a011:06:50');
});

it('toda tabela auditada tem nome em português', () => {
  const folder = new URL('../../api/migrations/', import.meta.url);
  const sql = readdirSync(folder).map((f) => readFileSync(new URL(f, folder), 'utf8')).join('\n');
  const triggers = [...sql.matchAll(/CREATE TRIGGER audit AFTER .* ON (\w+)\s.*audit_change\('(\w+)'/g)];
  assert.ok(triggers.length > 20);
  for (const [, table, entity] of triggers) assert.ok(PARTS[table] && ENTITIES[entity], table);
});
