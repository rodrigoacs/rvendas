import { inTransaction, pool } from '../../db/pool.js';
import { conflict, invalidData, notFound } from '../../lib/errors.js';
import { isAdmin } from '../../lib/permissions.js';
import { closestPassing, contrastRatio } from '../../lib/contrast.js';
import { createValidator, isValidCnpj } from '../../lib/validation.js';
import * as repo from './repository.js';

export const findStore = () => repo.findStore(pool);

/** O que a tela de Entrar mostra antes do login: nome, logo e cores. Nada de CNPJ nem rodapé. */
export async function findBrand() {
  const { trade_name, logo, brand_color, accent_color } = await repo.findStore(pool);
  return { trade_name, logo, brand_color, accent_color };
}

const LOGO_FORMAT = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/;
const LOGO_MAX = 400_000; // 300 KB de imagem viram uns 400 mil caracteres em base64

// O operador vê só a própria loja; o admin escolhe pelo branch_id (padrão: a loja dele).
const branchOf = (query, user) => (isAdmin(user) && Number(query.branch_id)) || user.branch_id;
export const listMethods = (query, user) => repo.listMethods(pool, branchOf(query, user));
export const listTerms = (query, user) => repo.listTerms(pool, branchOf(query, user));

export function updateStore(body) {
  const v = createValidator(body, { partial: true });
  v.text('trade_name', { required: true, max: 120 });
  v.text('legal_name', { max: 200 });
  validateCnpj(v);
  v.text('receipt_footer', { max: 500 });
  v.option('receipt_format', ['80mm', 'a4']);
  v.boolean('auto_print');
  // Logo: imagem em data URL (o navegador já reduz); null tira o logo.
  if (body?.logo !== undefined) {
    const logo = body.logo;
    if (logo !== null && (typeof logo !== 'string' || logo.length > LOGO_MAX || !LOGO_FORMAT.test(logo))) {
      v.error('logo', 'Use uma imagem PNG, JPG ou WebP de até 300 KB');
    } else v.data.logo = logo;
  }
  validateColor(v, 'brand_color', '#ffffff', 'com texto branco');
  validateColor(v, 'accent_color', PLATE, 'no painel escuro');
  return repo.updateStore(pool, v.finish());
}

// Cor da marca: precisa dar 4,5:1 contra o fundo em que aparece, senão a API sugere o tom que passa.
const HEX = /^#[0-9a-f]{6}$/;
const PLATE = '#1d1d1f'; // --plate do web, fundo da barra de atalhos
function validateColor(v, field, background, where) {
  const color = v.text(field, { max: 7 })?.toLowerCase();
  if (!color) return; // ausente fica como está; vazio vira null (volta a cor do RVendas)
  if (!HEX.test(color)) v.error(field, 'Use uma cor no formato #1a2b3c');
  else if (contrastRatio(color, background) < 4.5) {
    v.error(field, `Esta cor não dá para ler ${where}. O tom mais próximo que passa é ${closestPassing(color, background)}.`);
  } else v.data[field] = color;
}

export const listBranches = () => repo.listBranches(pool);

function validateCnpj(v) {
  const cnpj = v.text('cnpj', { max: 20 })?.replace(/[\s.\-/]/g, '').toUpperCase();
  if (cnpj && !isValidCnpj(cnpj)) v.error('cnpj', 'CNPJ inválido');
  else if (cnpj) v.data.cnpj = cnpj;
}

function validateBranch(body, { partial }) {
  const v = createValidator(body, { partial });
  v.text('name', { required: true, max: 80 });
  v.text('address', { max: 300 });
  for (const c of ['phone', 'whatsapp']) v.text(c, { max: 30 });
  v.text('legal_name', { max: 200 });
  validateCnpj(v);
  v.text('receipt_footer', { max: 500 });
  v.option('receipt_format', ['80mm', 'a4']);
  return v.finish();
}

export function createBranch(body) {
  const data = validateBranch(body, { partial: false });
  return inTransaction(async (db) => {
    const branch = await repo.createBranch(db, data);
    await repo.seedBranch(db, branch.id);
    return branch;
  });
}

export async function updateBranch(id, body) {
  const branch = await repo.updateBranch(pool, id, validateBranch(body, { partial: true }));
  if (!branch) throw notFound('Loja não encontrada');
  return branch;
}

// ---------- Formas de pagamento e condições: cadastro na empresa, liga/desliga e taxa por loja ----------

function validateTerm(body, { partial }) {
  const v = createValidator(body, { partial });
  v.text('name', { required: true, max: 60 });
  v.boolean('admin_only', { fallback: partial ? undefined : false });
  return v.finish();
}

function validateMethod(body, { partial }) {
  const v = createValidator(body, { partial });
  v.text('name', { required: true, max: 60 });
  v.boolean('requires_customer', { fallback: partial ? undefined : false });
  if (!partial) v.decimal('fee_percent', { min: 0, max: 100, places: 2 });
  return v.finish();
}

function validateBranchSetting(body, { fee }) {
  const v = createValidator(body, { partial: true });
  v.boolean('active', { required: true });
  if (fee) v.decimal('fee_percent', { required: true, min: 0, max: 100, places: 2 });
  return v.finish();
}

const required = (row, message) => {
  if (!row) throw notFound(message);
  return row;
};

export async function createTerm(body, user) {
  const code = await inTransaction((db) => repo.createTerm(db, validateTerm(body, { partial: false })));
  return (await listTerms({}, user)).find((t) => t.code === code);
}

export const updateTerm = async (code, body) =>
  required(await repo.updateTerm(pool, code, validateTerm(body, { partial: true })), 'Condição não encontrada');

export async function updateBranchTerm(code, branchId, body) {
  const data = validateBranchSetting(body, { fee: false });
  if (code === 'cash' && data.active === false) throw invalidData({ active: 'À vista é a condição padrão: não pode ser desligada' });
  return required(await repo.updateBranchTerm(pool, branchId, code, data), 'Condição ou loja não encontrada');
}

export async function createMethod(body, user) {
  const code = await inTransaction((db) => repo.createMethod(db, validateMethod(body, { partial: false })));
  return (await listMethods({}, user)).find((m) => m.code === code);
}

export const updateMethod = async (code, body) =>
  required(await repo.updateMethod(pool, code, validateMethod(body, { partial: true })), 'Forma de pagamento não encontrada');

/** Nova ordem das formas de pagamento: a lista inteira de códigos, sem faltar nem repetir. */
export async function reorderMethods(body) {
  const codes = body?.codes;
  const all = (await repo.listMethods(pool)).map((m) => m.code);
  const valid = Array.isArray(codes) && codes.length === all.length && new Set(codes).size === all.length && codes.every((c) => all.includes(c));
  if (!valid) throw invalidData({ codes: 'Mande todas as formas de pagamento, cada uma uma vez' });
  await repo.reorderMethods(pool, codes);
  return repo.listMethods(pool);
}

export const updateBranchMethod = async (code, branchId, body) =>
  required(await repo.updateBranchMethod(pool, branchId, code, validateBranchSetting(body, { fee: true })), 'Forma de pagamento ou loja não encontrada');

// O sistema usa estas pelo código: à vista é a condição padrão, dinheiro tem troco e gaveta, nota assinada vira conta a receber.
const SYSTEM = { method: ['cash', 'signed_note'], term: ['cash'] };

async function remove(kind, code, removeFn, label) {
  if (SYSTEM[kind].includes(code)) throw conflict(`${label} é usada pelo sistema e não pode ser excluída`);
  const result = await inTransaction(async (db) => {
    const exists = kind === 'method' ? await repo.listMethods(db) : await repo.listTerms(db);
    if (!exists.some((x) => x.code === code)) throw notFound(`${label} não encontrada`);
    return removeFn(db, code);
  });
  if (result.used) throw conflict(`${label} já foi usada em ${result.used} ${result.used === 1 ? 'venda' : 'vendas'}: desligue em vez de excluir`);
}

export const deleteMethod = (code) => remove('method', code, repo.deleteMethod, 'Esta forma de pagamento');
export const deleteTerm = (code) => remove('term', code, repo.deleteTerm, 'Esta condição');
