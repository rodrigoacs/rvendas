import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { closestPassing, contrastRatio } from '../src/lib/contrast.js';
import { parseCookies } from '../src/lib/cookies.js';
import { parseDecimal } from '../src/lib/numbers.js';
import { hashPassword, verifyPassword } from '../src/lib/password.js';
import { createLimiter } from '../src/lib/rateLimit.js';
import { createValidator, isValidCnpj, isValidCpf, isValidGtin } from '../src/lib/validation.js';

describe('cookies', () => {
  it('lê o header Cookie', () => {
    assert.deepEqual(parseCookies('a=1; rv_session=abc%2Bd; vazio=; b="x"'), { a: '1', rv_session: 'abc+d', vazio: '', b: 'x' });
    assert.deepEqual(parseCookies(undefined), {});
    assert.deepEqual(parseCookies('ruim=%E0%A4%A'), {});
  });
});

describe('senha', () => {
  it('gera hash com sal e confere', async () => {
    const hash = await hashPassword(' com espaço ');
    assert.match(hash, /^scrypt\$32768\$8\$1\$/);
    assert.notEqual(hash, await hashPassword(' com espaço '));
    assert.equal(await verifyPassword(' com espaço ', hash), true);
    assert.equal(await verifyPassword('com espaço', hash), false);
    assert.equal(await verifyPassword('x', 'lixo'), false);
  });
});

describe('parseDecimal', () => {
  it('entende número brasileiro e com ponto', () => {
    const cases = { '12,5': 12.5, '1.234,56': 1234.56, '12.5': 12.5, '1.234.567': 1234567, ' 7 ': 7, '-3,25': -3.25 };
    for (const [text, expected] of Object.entries(cases)) assert.equal(parseDecimal(text), expected, text);
    assert.equal(parseDecimal(4), 4);
    for (const bad of ['abc', '1,2,3', '', '1e3']) assert.throws(() => parseDecimal(bad), /Número inválido/, bad);
  });
});

describe('createValidator', () => {
  it('junta todos os erros num 422', () => {
    const v = createValidator({ name: '  ', email: 'ruim', price: '10,5', active: 'sim' });
    v.text('name', { required: true });
    v.email('email');
    v.decimal('price', { min: 0, places: 2 });
    v.boolean('active');
    assert.deepEqual(v.data, { price: 10.5, active: true });
    assert.throws(() => v.finish(), (e) => e.status === 422 && Object.keys(e.fields).join() === 'name,email');
  });

  it('no modo parcial ignora o que não veio e transforma vazio em null', () => {
    const v = createValidator({ brand: '' }, { partial: true });
    v.text('name', { required: true });
    v.text('brand');
    assert.deepEqual(v.finish(), { brand: null });
  });
});

describe('createLimiter', () => {
  it('bloqueia depois do máximo e libera quando a janela passa', () => {
    let now = 0;
    const l = createLimiter({ max: 2, windowMs: 1000, now: () => now });
    l.recordFailure('k');
    assert.equal(l.blockedFor('k'), 0);
    l.recordFailure('k');
    assert.equal(l.blockedFor('k'), 1);
    now = 1001;
    assert.equal(l.blockedFor('k'), 0);
  });
});

describe('isValidGtin', () => {
  it('confere o dígito verificador de EAN-8, EAN-13 e GTIN-14', () => {
    for (const ok of ['4006381333931', '73513537', '7891234567895', '17891234567892']) assert.equal(isValidGtin(ok), true, ok);
    for (const bad of ['4006381333932', '73513536', '1234567', '123456789012345', '78912345678a5']) assert.equal(isValidGtin(bad), false, bad);
  });
});

describe('CPF e CNPJ', () => {
  it('confere os dígitos verificadores', () => {
    for (const ok of ['52998224725', '39053344705', '11144477735']) assert.equal(isValidCpf(ok), true, ok);
    for (const bad of ['52998224724', '11111111111', '5299822472', '5299822472a']) assert.equal(isValidCpf(bad), false, bad);
  });

  it('aceita CNPJ numérico e alfanumérico', () => {
    // 12.ABC.345/01DE-35 é o exemplo publicado pela Receita Federal.
    for (const ok of ['11222333000181', '12ABC34501DE35']) assert.equal(isValidCnpj(ok), true, ok);
    for (const bad of ['11222333000182', '12ABC34501DE36', '00000000000000', '12abc34501de35']) assert.equal(isValidCnpj(bad), false, bad);
  });
});

describe('contraste', () => {
  it('calcula a razão WCAG e acha o tom mais próximo que passa', () => {
    assert.equal(contrastRatio('#000000', '#ffffff').toFixed(2), '21.00');
    assert.equal(contrastRatio('#777777', '#ffffff') < 4.5, true); // 4,48: o caso que engana o olho
    assert.equal(contrastRatio('#4169e1', '#ffffff').toFixed(2), '4.85');
    const darker = closestPassing('#6699ff', '#ffffff');
    assert.ok(contrastRatio(darker, '#ffffff') >= 4.5);
    assert.ok(contrastRatio(closestPassing('#203060', '#1d1d1f'), '#1d1d1f') >= 4.5);
    assert.equal(closestPassing('#174398', '#ffffff'), '#174398'); // o que já passa fica igual
  });
});
