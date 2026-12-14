/**
 * Lê um número vindo de JSON ou de CSV brasileiro.
 * - número: usado como está
 * - "1.234,56" ou "12,5": vírgula é o decimal, pontos são milhar
 * - "12.5": sem vírgula, um ponto só é decimal
 * - "1.234.567": vários pontos sem vírgula são milhar
 * Lança Error com mensagem em português se o texto não for um número.
 */
export function lerDecimal(valor) {
  if (typeof valor === 'number') {
    if (!Number.isFinite(valor)) throw new Error('Número inválido');
    return valor;
  }
  let texto = String(valor).trim().replace(/\s/g, '');
  if (texto.includes(',')) texto = texto.replace(/\./g, '').replace(',', '.');
  else if ((texto.match(/\./g) ?? []).length > 1) texto = texto.replace(/\./g, '');
  if (!/^-?\d+(\.\d+)?$/.test(texto)) throw new Error('Número inválido');
  return Number(texto);
}

/** Conta as casas decimais de um número. */
export function casasDecimais(valor) {
  const [, decimais = ''] = String(valor).split('.');
  return decimais.length;
}

// Dinheiro é somado e rateado em centavos inteiros: 0,1 + 0,2 não pode virar 0,30000000000000004.
export const centavos = (reais) => Math.round(reais * 100);
export const reais = (centavos) => centavos / 100;
