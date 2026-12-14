import { inTransaction, pool } from '../../db/pool.js';
import { conflict, notFound } from '../../lib/errors.js';
import { pagedResponse, parsePagination } from '../../lib/pagination.js';
import { createValidator, isValidCnpj, isValidCpf, validateList } from '../../lib/validation.js';
import * as repo from './repository.js';

const STATES = 'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' ');

/** "123.456.789-09" → "***.456.789-**". CNPJ é dado público da empresa e não é mascarado. */
const maskCpf = (c) => (c.type === 'PF' && c.document ? { ...c, document: `***.${c.document.slice(3, 6)}.${c.document.slice(6, 9)}-**` } : c);

/**
 * `current` é o cliente antes da mudança (no PATCH), para conferir o documento contra o tipo que
 * vai ficar valendo.
 */
function validateCustomer(body, { partial, current = {} }) {
  const v = createValidator(body, { partial });
  v.option('type', ['PF', 'PJ'], { required: true, uppercase: true });
  const document = v.text('document', { max: 20 });
  v.text('name', { required: true, max: 200 });
  v.text('trade_name', { max: 200 });
  const ie = v.text('state_registration', { uppercase: true, max: 20 })?.replace(/[\s.\-/]/g, '');
  if (ie && !/^(\d{2,14}|ISENTO)$/.test(ie)) v.error('state_registration', 'Use só números ou ISENTO');
  else if (ie) v.data.state_registration = ie;
  v.email('email');
  for (const c of ['phone', 'mobile']) v.digits(c, { lengths: [10, 11] });
  v.text('notes', { max: 2000 });
  v.text('legacy_code', { max: 60 });
  v.boolean('marketing_opt_in');
  v.boolean('active');

  const type = v.data.type ?? current.type;
  if (document) {
    const doc = document.replace(/[\s.\-/]/g, '').toUpperCase();
    if (type === 'PF' && !isValidCpf(doc)) v.error('document', 'CPF inválido');
    else if (type === 'PJ' && !isValidCnpj(doc)) v.error('document', 'CNPJ inválido');
    else v.data.document = doc;
  }
  const finalDocument = document === undefined ? current.document : v.data.document;
  if (type === 'PJ' && !finalDocument && !v.errors.document) v.error('document', 'Obrigatório para PJ');
  return v.finish();
}

function validateAddress(body, { partial }) {
  const v = createValidator(body, { partial });
  v.digits('postal_code', { lengths: [8] });
  v.text('street', { required: true, max: 200 });
  v.text('number', { max: 20 });
  v.text('complement', { max: 100 });
  v.text('district', { max: 100 });
  v.text('city', { required: true, max: 100 });
  v.option('state', STATES, { required: true, uppercase: true });
  v.digits('ibge_code', { lengths: [7] });
  v.text('reference', { max: 200 });
  v.boolean('is_primary');
  return v.finish();
}

/** O consentimento de marketing guarda quando foi dado; desmarcar apaga a data. */
function withConsentDate(data, current = {}) {
  if (data.marketing_opt_in === undefined) return data;
  const since = data.marketing_opt_in ? (current.marketing_opt_in_at ?? new Date()) : null;
  return { ...data, marketing_opt_in: Boolean(data.marketing_opt_in), marketing_opt_in_at: since };
}

async function requireFreeDocument(db, document, id) {
  if (!document) return;
  const owner = await repo.findByDocument(db, document);
  if (owner && Number(owner.id) !== Number(id)) {
    throw conflict(`Documento já cadastrado para ${owner.name} (cliente nº ${owner.id})`, { document: `Já cadastrado: ${owner.name}` });
  }
}

async function requireEditable(db, id) {
  const customer = await repo.find(db, id, { lock: true });
  if (!customer) throw notFound('Cliente não encontrado');
  if (customer.anonymized_at) throw conflict('Cliente anonimizado não pode ser alterado');
  return customer;
}

export async function list(query) {
  const pagination = parsePagination(query);
  const page = await repo.list(pool, query, pagination);
  return pagedResponse({ ...page, items: page.items.map(maskCpf) }, pagination);
}

/** O cliente é da empresa toda; as compras que o operador vê são só as da loja dele. */
export async function detail(id, user) {
  const customer = await repo.find(pool, id);
  if (!customer) throw notFound('Cliente não encontrado');
  const branchId = user.role === 'admin' ? null : user.branch_id;
  return { ...customer, addresses: await repo.addresses(pool, id), recent_orders: await repo.orders(pool, id, { limit: 10, branchId }) };
}

export async function create(body) {
  const data = withConsentDate(validateCustomer(body, { partial: false }));
  const addresses = validateList(body?.addresses, 'addresses', (a) => validateAddress(a, { partial: false }));

  return inTransaction(async (db) => {
    await requireFreeDocument(db, data.document);
    const customer = await repo.create(db, data);
    // Só o primeiro marcado (ou, sem marcação, o primeiro da lista) fica como principal.
    const primary = Math.max(addresses.findIndex((a) => a.is_primary), 0);
    for (const [i, a] of addresses.entries()) {
      await repo.createAddress(db, { ...a, customer_id: customer.id, is_primary: i === primary });
    }
    return { ...customer, addresses: await repo.addresses(db, customer.id) };
  });
}

export async function update(id, body) {
  return inTransaction(async (db) => {
    const current = await requireEditable(db, id);
    const data = withConsentDate(validateCustomer(body, { partial: true, current }), current);
    await requireFreeDocument(db, data.document, id);
    return repo.update(db, id, data);
  });
}

export async function createAddress(customerId, body) {
  const data = validateAddress(body, { partial: false });
  return inTransaction(async (db) => {
    await requireEditable(db, customerId);
    if (data.is_primary) await repo.clearPrimary(db, customerId);
    const address = await repo.createAddress(db, { ...data, is_primary: Boolean(data.is_primary), customer_id: customerId });
    await repo.ensurePrimary(db, customerId);
    return repo.findAddress(db, customerId, address.id);
  });
}

export async function updateAddress(customerId, addressId, body) {
  const data = validateAddress(body, { partial: true });
  return inTransaction(async (db) => {
    await requireEditable(db, customerId);
    if (!(await repo.findAddress(db, customerId, addressId))) throw notFound('Endereço não encontrado');
    if (data.is_primary) await repo.clearPrimary(db, customerId);
    await repo.updateAddress(db, addressId, data);
    await repo.ensurePrimary(db, customerId);
    return repo.findAddress(db, customerId, addressId);
  });
}

export async function removeAddress(customerId, addressId) {
  await inTransaction(async (db) => {
    await requireEditable(db, customerId);
    if (!(await repo.findAddress(db, customerId, addressId))) throw notFound('Endereço não encontrado');
    await repo.removeAddress(db, addressId);
    await repo.ensurePrimary(db, customerId);
  });
}

/** LGPD, direito de acesso e portabilidade: tudo que a loja guarda do cliente. */
export async function exportData(id) {
  const customer = await repo.find(pool, id);
  if (!customer) throw notFound('Cliente não encontrado');
  return {
    exported_at: new Date().toISOString(),
    customer,
    addresses: await repo.addresses(pool, id),
    orders: await repo.orders(pool, id, { withItems: true }),
  };
}

/** LGPD, a pedido do titular: apaga os dados pessoais e mantém os pedidos. Não tem volta. */
export async function anonymize(id) {
  return inTransaction(async (db) => {
    await requireEditable(db, id);
    return repo.anonymize(db, id);
  });
}
