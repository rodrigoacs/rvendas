/**
 * Lê um número vindo de JSON, como número ou texto no formato brasileiro.
 * - número: usado como está
 * - "1.234,56" ou "12,5": vírgula é o decimal, pontos são milhar
 * - "12.5": sem vírgula, um ponto só é decimal
 * - "1.234.567": vários pontos sem vírgula são milhar
 * Lança Error com mensagem em português se o texto não for um número.
 */
export function parseDecimal(value) {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error('Número inválido');
    return value;
  }
  let text = String(value).trim().replace(/\s/g, '');
  if (text.includes(',')) text = text.replace(/\./g, '').replace(',', '.');
  else if ((text.match(/\./g) ?? []).length > 1) text = text.replace(/\./g, '');
  if (!/^-?\d+(\.\d+)?$/.test(text)) throw new Error('Número inválido');
  return Number(text);
}

/** Conta as casas decimais de um número. */
export function decimalPlaces(value) {
  const [, decimals = ''] = String(value).split('.');
  return decimals.length;
}

// Dinheiro é somado e rateado em centavos inteiros: 0,1 + 0,2 não pode virar 0,30000000000000004.
export const toCents = (amount) => Math.round(amount * 100);
export const fromCents = (cents) => cents / 100;
