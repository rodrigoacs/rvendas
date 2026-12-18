// Notinha em texto puro, para a térmica via programa de impressão (print-agent.ps1).
// Mesmo conteúdo da página Receipt.vue, em colunas de largura fixa.
import { addressLine } from './address.js';
import { dateTime, document as formatDocument, itemCode, money, phone, quantity, withBrand } from './format.js';

export const RECEIPT_TITLES = { open: 'ORÇAMENTO', completed: 'COMPROVANTE DE VENDA', canceled: 'CANCELADO' };

// Quebra por palavra; palavra maior que a linha é cortada.
function wrap(text, width) {
  const lines = [];
  let line = '';
  for (const word of String(text).split(/\s+/).filter(Boolean)) {
    for (let piece = word; piece; piece = piece.slice(width)) {
      const part = piece.slice(0, width);
      if (!line) line = part;
      else if (line.length + 1 + part.length <= width) line += ` ${part}`;
      else {
        lines.push(line);
        line = part;
      }
    }
  }
  return line ? [...lines, line] : lines;
}

/** Texto da notinha com `columns` letras por linha (48 na maioria das térmicas de 80mm). */
export function receiptText({ order, store }, columns = 48) {
  const out = [];
  const rule = (char = '-') => out.push(char.repeat(columns));
  const center = (text) => wrap(text, columns).forEach((l) => out.push(' '.repeat(Math.floor((columns - l.length) / 2)) + l));
  const left = (text) => out.push(...wrap(text, columns));
  // Rótulo à esquerda e valor à direita; se não couberem juntos, o valor desce.
  const pair = (label, value) => {
    if (label.length + 1 + value.length <= columns) out.push(label + value.padStart(columns - label.length));
    else out.push(...wrap(label, columns), value.padStart(columns));
  };
  const branch = order.branch ?? {};
  const customer = order.customer;

  center('NÃO É DOCUMENTO FISCAL');
  rule('=');
  center(store.trade_name);
  if (store.legal_name) center(store.legal_name);
  if (store.cnpj) center(`CNPJ ${formatDocument(store.cnpj)}`);
  if (branch.address) center(branch.address);
  const phones = [phone(branch.phone), branch.whatsapp && `WhatsApp ${phone(branch.whatsapp)}`].filter(Boolean).join(' · ');
  if (phones) center(phones);
  rule();
  center(`${RECEIPT_TITLES[order.status]} Nº ${order.number}`);
  center(`${dateTime(order.completed_at ?? order.created_at)} · Vendedor: ${order.seller}`);
  if (order.status === 'open') center('Valores sujeitos a alteração até a finalização da venda.');

  if (customer) {
    rule();
    left(`Cliente: ${customer.name}`);
    if (customer.document) left(`${customer.type === 'PF' ? 'CPF' : 'CNPJ'} ${formatDocument(customer.document)}`);
    const address = addressLine(customer.address);
    if (address) left(address);
    if (customer.mobile || customer.phone) left(`Tel. ${customer.mobile || customer.phone}`);
  }

  rule();
  for (const item of order.items) {
    left(withBrand(item));
    const code = itemCode(item);
    pair(`${code ? `${code}  ` : ''}${quantity(item.quantity, item.unit)} x ${money(item.unit_price)}`, money(item.total));
    if (Number(item.discount)) pair('  Desconto no item', `-${money(item.discount)}`);
  }
  rule();
  pair('Subtotal', money(order.subtotal));
  if (Number(order.discount)) pair('Desconto', `-${money(order.discount)}`);
  if (Number(order.delivery_fee)) pair('Taxa de entrega', money(order.delivery_fee));
  pair('TOTAL', money(order.total));
  for (const p of order.payments ?? []) {
    pair(p.method_name, money(p.amount));
    if (Number(p.change)) pair('Recebido / troco', `${money(p.amount_received)} / ${money(p.change)}`);
  }

  if (order.notes || order.status === 'canceled' || store.receipt_footer) rule();
  if (order.notes) left(order.notes);
  if (order.status === 'canceled') left(`Venda cancelada em ${dateTime(order.canceled_at)}.`);
  if (store.receipt_footer) store.receipt_footer.split('\n').forEach(center);
  rule('=');
  center('NÃO É DOCUMENTO FISCAL');
  // Os espaços especiais que o Intl põe nos valores viram espaço comum: a térmica não tem esses caracteres.
  return out.join('\n').replace(/[\u00A0\u202F]/g, ' ');
}
