const moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const numero = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 3 });
const dataHora = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
const soData = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short' });

export const dinheiro = (v) => (v === null || v === undefined ? '' : moeda.format(v));
export const quantidade = (v, unidade) => (v === null || v === undefined ? '' : `${numero.format(v)}${unidade ? ` ${unidade}` : ''}`);
export const data = (v) => (v ? soData.format(new Date(v)) : '');
export const dataEHora = (v) => (v ? dataHora.format(new Date(v)) : '');

/** Máscara de exibição. O que já vier mascarado (ex.: CPF da listagem) passa direto. */
export function documento(doc) {
  if (!doc || doc.includes('*')) return doc ?? '';
  if (doc.length === 11) return doc.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4');
  if (doc.length === 14) return doc.replace(/(\w{2})(\w{3})(\w{3})(\w{4})(\d{2})/, '$1.$2.$3/$4-$5');
  return doc;
}
export const telefone = (t) => (t ? t.replace(/(\d{2})(\d{4,5})(\d{4})/, '($1) $2-$3') : '');
export const cep = (c) => (c ? c.replace(/(\d{5})(\d{3})/, '$1-$2') : '');

/** Mensagem de erro de um campo vinda da API ({ erro: { campos } }). */
export const erroDoCampo = (erro, campo) => erro?.campos?.[campo];

/** Hoje no formato AAAA-MM-DD, no fuso do navegador. */
export const hoje = () => new Date().toLocaleDateString('sv-SE');

/** Lê "1.234,56", "12,5" ou "12.5" como número (mesma regra da API). NaN se não for número. */
export function lerNumero(texto) {
  if (typeof texto === 'number') return texto;
  let t = String(texto ?? '').trim().replace(/\s/g, '');
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  else if ((t.match(/\./g) ?? []).length > 1) t = t.replace(/\./g, '');
  return t === '' || !/^-?\d+(\.\d+)?$/.test(t) ? NaN : Number(t);
}
