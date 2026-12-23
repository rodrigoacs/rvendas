const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const number = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 3 });
const dateTimeFormat = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
const dateFormat = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short' });

export const money = (v) => (v === null || v === undefined ? '' : currency.format(v));
// Valor em reais para campo editável: "80,50", sem o "R$".
export const decimal = (v) => (v === null || v === undefined ? '' : Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
// Espaço que não quebra (\u00a0) entre as partes: "10" e "UN", ou a data e a hora, nunca em linhas diferentes.
// A notinha térmica troca por espaço comum (receiptText.js).
export const quantity = (v, unit) => (v === null || v === undefined ? '' : `${number.format(v)}${unit ? `\u00a0${unit}` : ''}`);
export const date = (v) => (v ? dateFormat.format(new Date(v)) : '');
export const dateTime = (v) => (v ? dateTimeFormat.format(new Date(v)).replace(', ', ',\u00a0') : '');

/** Máscara de exibição. O que já vier mascarado (ex.: CPF da listagem) passa direto. */
export function document(doc) {
  if (!doc || doc.includes('*')) return doc ?? '';
  if (doc.length === 11) return doc.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4');
  if (doc.length === 14) return doc.replace(/(\w{2})(\w{3})(\w{3})(\w{4})(\d{2})/, '$1.$2.$3/$4-$5');
  return doc;
}
export const phone = (t) => (t ? t.replace(/(\d{2})(\d{4,5})(\d{4})/, '($1) $2-$3') : '');
export const postalCode = (c) => (c ? c.replace(/(\d{5})(\d{3})/, '$1-$2') : '');

/** Mensagem de erro de um campo vinda da API ({ error: { fields } }). */
/** Nome com a marca: depois da importação a marca saiu do nome e mora em `brand`. */
// Quando a marca já está no nome (variação do SIC que não foi agrupada), não repete.
export const withBrand = (p) =>
  !p.brand || ` ${p.name} `.toUpperCase().includes(` ${p.brand.toUpperCase()} `) ? p.name : `${p.name} ${p.brand}`;
/** Código do item da venda com a condição de preço, quando não é à vista: "009994 · Cartão 12x". */
export const itemCode = (item) => [item.sku, item.price_term !== 'cash' && item.price_term_name].filter(Boolean).join(' · ');
/** Texto para comparar sem ligar para acento, maiúscula e espaço sobrando. */
export const plain = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').replace(/\s+/g, ' ').trim().toLowerCase();
export const fieldError = (error, field) => error?.fields?.[field];

/** Hoje no formato AAAA-MM-DD, no fuso do navegador. */
export const today = () => new Date().toLocaleDateString('sv-SE');

/** Lê "1.234,56", "12,5" ou "12.5" como número (mesma regra da API). NaN se não for número. */
export function parseNumber(text) {
  if (typeof text === 'number') return text;
  let t = String(text ?? '').trim().replace(/\s/g, '');
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  else if ((t.match(/\./g) ?? []).length > 1) t = t.replace(/\./g, '');
  return t === '' || !/^-?\d+(\.\d+)?$/.test(t) ? NaN : Number(t);
}

/** Status vêm da API em inglês; a tela mostra em português. A classe do selo usa o valor original. */
export const ORDER_STATUS = { open: 'Em aberto', completed: 'Finalizada', canceled: 'Cancelada' };

export const MOVEMENT_TYPES = { in: 'Entrada', out: 'Saída', adjustment: 'Ajuste', inventory: 'Inventário', import: 'Importação', sale: 'Venda', sale_cancel: 'Venda cancelada' };
export const INVENTORY_STATUS = { open: 'aberto', closed: 'fechado', canceled: 'cancelado' };

/**
 * Quantidade digitada no balcão: "1,5", "1.5" ou uma conta simples ("2*12", "2x12" = 24).
 * Devolve o número, ou NaN se não der para entender. Zero e negativo também são NaN.
 */
export function parseQuantityInput(text) {
  const parts = String(text ?? '').trim().toLowerCase().split(/\s*[*x]\s*/);
  if (parts.length > 2) return NaN;
  const value = parts.map((p) => parseNumber(p)).reduce((a, b) => a * b, 1);
  return Number.isFinite(value) && value > 0 ? Math.round(value * 1000) / 1000 : NaN;
}

/**
 * Valor em reais digitado do jeito que vier: "5", "5,5", "R$ 5,50", "1.250,00", "1,250.00".
 * Com `{ percentOf }`, aceita "5%" e devolve a parte do valor, arredondada a centavos.
 * Devolve { value, label } (label diz o que foi entendido quando foi porcentagem), { value: 0 }
 * para campo vazio, ou { error }.
 */
export function parseMoneyInput(text, { percentOf } = {}) {
  let t = String(text ?? '').replace(/\s|r\$/gi, '');
  if (!t) return { value: 0 };
  const percent = t.endsWith('%');
  if (percent) {
    if (percentOf === undefined) return { error: 'Use um valor em reais' };
    t = t.slice(0, -1);
  }
  // "1,250.00": vírgula de milhar e ponto decimal (o último separador é o decimal).
  if (/^\d{1,3}(,\d{3})+\.\d{1,2}$/.test(t)) t = t.replace(/,/g, '');
  // "1.250": ponto com três dígitos depois é milhar, como se escreve no Brasil.
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
  const n = /^\d+(\.\d{1,2})?$/.test(t) ? Number(t) : parseNumber(t);
  if (!Number.isFinite(n) || n < 0) return { error: `Valor inválido. Digite como 5,50${percentOf === undefined ? '' : ' ou 5%'}` };
  if (!percent) return { value: Math.round(n * 100) / 100 };
  if (n > 100) return { error: 'A porcentagem vai até 100%' };
  const value = Math.round(percentOf * n) / 100;
  return { value, label: `${money(value)} (${String(n).replace('.', ',')}% do subtotal)` };
}

const dayKey = (d) => d.toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
const timeOnly = new Intl.DateTimeFormat('pt-BR', { timeStyle: 'short', timeZone: 'America/Sao_Paulo' });
const dayMonth = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo' });

/** Data curta numa linha, no horário da loja: "Hoje 12:25", "Ontem 10:58", "16/12 13:27". */
export function shortDateTime(v, now = new Date()) {
  if (!v) return '';
  const d = new Date(v);
  const key = dayKey(d);
  const day = key === dayKey(now) ? 'Hoje' : key === dayKey(new Date(now - 86400000)) ? 'Ontem' : dayMonth.format(d);
  return `${day}\u00a0${timeOnly.format(d)}`;
}
