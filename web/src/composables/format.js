const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const number = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 3 });
const dateTimeFormat = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
const dateFormat = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short' });

export const money = (v) => (v === null || v === undefined ? '' : currency.format(v));
// Valor em reais para campo editável: "80,50", sem o "R$".
export const decimal = (v) => (v === null || v === undefined ? '' : Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
export const quantity = (v, unit) => (v === null || v === undefined ? '' : `${number.format(v)}${unit ? ` ${unit}` : ''}`);
export const date = (v) => (v ? dateFormat.format(new Date(v)) : '');
export const dateTime = (v) => (v ? dateTimeFormat.format(new Date(v)) : '');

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
export const ORDER_STATUS = { open: 'aberto', completed: 'finalizado', canceled: 'cancelado' };

export const MOVEMENT_TYPES = { in: 'Entrada', out: 'Saída', adjustment: 'Ajuste', inventory: 'Inventário', import: 'Importação', sale: 'Venda', sale_cancel: 'Venda cancelada' };
export const INVENTORY_STATUS = { open: 'aberto', closed: 'fechado', canceled: 'cancelado' };
