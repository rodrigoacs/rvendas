import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseCodeEntry } from '../src/composables/productEntry.js';

describe('campo de produto', () => {
  it('lê código solto e quantidade*código', () => {
    assert.deepEqual(parseCodeEntry(' 7891234567890 '), { quantity: 1, code: '7891234567890' });
    assert.deepEqual(parseCodeEntry('3*CIM-50'), { quantity: 3, code: 'CIM-50' });
    assert.deepEqual(parseCodeEntry('1,5 * AREIA-M3'), { quantity: 1.5, code: 'AREIA-M3' });
    assert.deepEqual(parseCodeEntry('2.5*X'), { quantity: 2.5, code: 'X' });
  });
  it('sem quantidade válida, o texto todo é o código', () => {
    assert.deepEqual(parseCodeEntry('0*CIM-50'), { quantity: 1, code: '0*CIM-50' });
    assert.deepEqual(parseCodeEntry('A*B'), { quantity: 1, code: 'A*B' });
    assert.deepEqual(parseCodeEntry('3*'), { quantity: 1, code: '3*' });
  });
});
