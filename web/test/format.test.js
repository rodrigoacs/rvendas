import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseMoneyInput, parseQuantityInput, shortDateTime } from '../src/composables/format.js';

describe('quantidade digitada', () => {
  it('aceita vírgula, ponto e conta simples', () => {
    assert.equal(parseQuantityInput('2'), 2);
    assert.equal(parseQuantityInput('1,5'), 1.5);
    assert.equal(parseQuantityInput('1.5'), 1.5);
    assert.equal(parseQuantityInput('2*12'), 24);
    assert.equal(parseQuantityInput('2 x 12'), 24);
    assert.equal(parseQuantityInput('1,5x2'), 3);
  });
  it('recusa texto, zero, negativo e conta maior', () => {
    for (const t of ['', 'abc', '0', '-1', '2*3*4', '2*']) assert.ok(Number.isNaN(parseQuantityInput(t)), t);
  });
});

describe('valor em reais digitado', () => {
  it('aceita os jeitos comuns de escrever', () => {
    const cases = { '5': 5, '5,5': 5.5, '5,50': 5.5, '5.50': 5.5, 'R$ 5': 5, 'R$5,50': 5.5, '1.250,00': 1250, '1,250.00': 1250, ' 12 ': 12, '1.250': 1250 };
    for (const [text, value] of Object.entries(cases)) assert.equal(parseMoneyInput(text).value, value, text);
    assert.deepEqual(parseMoneyInput(''), { value: 0 });
  });
  it('porcentagem só com base, arredondada a centavos', () => {
    const r = parseMoneyInput('5%', { percentOf: 66.7 });
    assert.equal(r.value, 3.34);
    assert.match(r.label, /^R\$\s3,34 \(5% do subtotal\)$/);
    assert.equal(parseMoneyInput('2,5 %', { percentOf: 100 }).value, 2.5);
    assert.ok(parseMoneyInput('5%').error);
    assert.ok(parseMoneyInput('150%', { percentOf: 10 }).error);
  });
  it('recusa negativo e texto', () => {
    for (const t of ['-5', 'abc', '5,5,5']) assert.ok(parseMoneyInput(t).error, t);
  });
});

describe('data curta', () => {
  it('hoje, ontem e dia/mês no horário da loja', () => {
    const now = new Date('2026-12-18T15:00:00Z'); // 12:00 em Brasília
    assert.equal(shortDateTime('2026-12-18T15:25:00Z', now), 'Hoje\u00a012:25');
    assert.equal(shortDateTime('2026-12-17T13:58:00Z', now), 'Ontem\u00a010:58');
    assert.equal(shortDateTime('2026-12-16T16:27:00Z', now), '16/12\u00a013:27');
    assert.equal(shortDateTime('2026-12-18T02:00:00Z', now), 'Ontem\u00a023:00', 'madrugada em UTC ainda é ontem na loja');
  });
});
