import { api } from '../api/client.js';

/** Venda e dados da notinha: o que a loja da venda preencheu vale no lugar do que está na empresa. */
export async function loadReceipt(id) {
  const [order, company] = await Promise.all([api.get(`/orders/${id}`), api.get('/store')]);
  const own = ['legal_name', 'cnpj', 'receipt_footer', 'receipt_format'].filter((k) => order.branch?.[k]);
  return { order, store: { ...company, ...Object.fromEntries(own.map((k) => [k, order.branch[k]])) } };
}
