import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { lerCookies } from '../src/lib/cookies.js';
import { criarLimitador } from '../src/lib/limiteTentativas.js';
import { lerDecimal } from '../src/lib/numeros.js';
import { gerarHashSenha, verificarSenha } from '../src/lib/senha.js';
import { cnpjValido, cpfValido, criarValidador, gtinValido } from '../src/lib/validacao.js';

describe('cookies', () => {
  it('lê o header Cookie', () => {
    assert.deepEqual(lerCookies('a=1; rv_sessao=abc%2Bd; vazio=; b="x"'), { a: '1', rv_sessao: 'abc+d', vazio: '', b: 'x' });
    assert.deepEqual(lerCookies(undefined), {});
    assert.deepEqual(lerCookies('ruim=%E0%A4%A'), {});
  });
});

describe('senha', () => {
  it('gera hash com sal e confere', async () => {
    const hash = await gerarHashSenha(' com espaço ');
    assert.match(hash, /^scrypt\$32768\$8\$1\$/);
    assert.notEqual(hash, await gerarHashSenha(' com espaço '));
    assert.equal(await verificarSenha(' com espaço ', hash), true);
    assert.equal(await verificarSenha('com espaço', hash), false);
    assert.equal(await verificarSenha('x', 'lixo'), false);
  });
});

describe('lerDecimal', () => {
  it('entende número brasileiro e com ponto', () => {
    const casos = { '12,5': 12.5, '1.234,56': 1234.56, '12.5': 12.5, '1.234.567': 1234567, ' 7 ': 7, '-3,25': -3.25 };
    for (const [texto, esperado] of Object.entries(casos)) assert.equal(lerDecimal(texto), esperado, texto);
    assert.equal(lerDecimal(4), 4);
    for (const ruim of ['abc', '1,2,3', '', '1e3']) assert.throws(() => lerDecimal(ruim), /Número inválido/, ruim);
  });
});

describe('criarValidador', () => {
  it('junta todos os erros num 422', () => {
    const v = criarValidador({ nome: '  ', email: 'ruim', preco: '10,5', ativo: 'sim' });
    v.texto('nome', { obrigatorio: true });
    v.email('email');
    v.decimal('preco', { min: 0, casas: 2 });
    v.booleano('ativo');
    assert.deepEqual(v.dados, { preco: 10.5, ativo: true });
    assert.throws(() => v.finalizar(), (e) => e.status === 422 && Object.keys(e.campos).join() === 'nome,email');
  });

  it('no modo parcial ignora o que não veio e transforma vazio em null', () => {
    const v = criarValidador({ marca: '' }, { parcial: true });
    v.texto('nome', { obrigatorio: true });
    v.texto('marca');
    assert.deepEqual(v.finalizar(), { marca: null });
  });
});

describe('criarLimitador', () => {
  it('bloqueia depois do máximo e libera quando a janela passa', () => {
    let agora = 0;
    const l = criarLimitador({ maximo: 2, janelaMs: 1000, agora: () => agora });
    l.registrarFalha('k');
    assert.equal(l.bloqueadoPor('k'), 0);
    l.registrarFalha('k');
    assert.equal(l.bloqueadoPor('k'), 1);
    agora = 1001;
    assert.equal(l.bloqueadoPor('k'), 0);
  });
});

describe('gtinValido', () => {
  it('confere o dígito verificador de EAN-8, EAN-13 e GTIN-14', () => {
    for (const ok of ['4006381333931', '73513537', '7891234567895', '17891234567892']) assert.equal(gtinValido(ok), true, ok);
    for (const ruim of ['4006381333932', '73513536', '1234567', '123456789012345', '78912345678a5']) assert.equal(gtinValido(ruim), false, ruim);
  });
});

describe('CPF e CNPJ', () => {
  it('confere os dígitos verificadores', () => {
    for (const ok of ['52998224725', '39053344705', '11144477735']) assert.equal(cpfValido(ok), true, ok);
    for (const ruim of ['52998224724', '11111111111', '5299822472', '5299822472a']) assert.equal(cpfValido(ruim), false, ruim);
  });

  it('aceita CNPJ numérico e alfanumérico', () => {
    // 12.ABC.345/01DE-35 é o exemplo publicado pela Receita Federal.
    for (const ok of ['11222333000181', '12ABC34501DE35']) assert.equal(cnpjValido(ok), true, ok);
    for (const ruim of ['11222333000182', '12ABC34501DE36', '00000000000000', '12abc34501de35']) assert.equal(cnpjValido(ruim), false, ruim);
  });
});
