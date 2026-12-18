// Importa produtos e clientes do ERP antigo (SIC, tabelas Paradox) direto no banco.
//
//   node --env-file=.env scripts/import-legacy.js <pasta do SIC> [--uf MG] [--ddd 31]
//        [--brands marcas.txt] [--review revisao.csv]
//
// --uf:     estado dos clientes que têm cidade mas não têm UF no SIC.
// --ddd:    DDD dos telefones cadastrados sem DDD.
// --brands: marcas que só aparecem no nome do produto (uma por linha), além das que o campo
//           Fabricante do SIC já traz.
// --review: grava em CSV as linhas do SIC agrupadas, renomeadas ou ambíguas, para conferir.
//
// No SIC cada condição de pagamento era um produto ("CIMENTO CSN 12X"). Aqui as variações viram
// um produto só, com o preço à vista em `price` e os outros em `product_prices`; a marca sai do
// nome e vai para `brand`.
//
// Pode rodar de novo com uma cópia mais nova do SIC: produtos e clientes são atualizados pelos
// códigos do SIC, sem duplicar (o nome e a marca de produto já cadastrado não mudam). O estoque não é importado (o do SIC não é confiável): ele entra
// pela contagem do inventário. Tudo roda numa transação só.

import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { isValidCnpj, isValidCpf, isValidGtin } from '../src/lib/validation.js';
import { retireInto } from '../src/modules/products/repository.js';
import { readTable } from './lib/paradox.js';

const UFS = new Set([
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA',
  'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO',
]);
/** Telefone do SIC → { phone, mobile } com DDD, ou null se não der para aproveitar. */
function mapPhone(value, ddd) {
  let digits = value.replace(/\D/g, '');
  if (/^0\d{10,11}$/.test(digits)) digits = digits.slice(1);
  if (ddd && /^\d{8,9}$/.test(digits)) digits = ddd + digits;
  if (!/^\d{10,11}$/.test(digits)) return null;
  return digits.length === 11 && digits[2] === '9' ? { mobile: digits } : { phone: digits };
}

/**
 * Linha da TabCli (clientes) → { customer, address }. O que não passa na validação (documento,
 * telefone ou endereço incompletos) vai para `notes`, para ninguém perder a informação.
 */
export function mapCustomer(row, { uf, ddd } = {}) {
  const notes = [];
  const document = row.CGC.replace(/[^0-9A-Za-z]/g, '').toUpperCase();
  const isCnpj = isValidCnpj(document);
  const customer = {
    legacy_code: row.Codigo.trim(),
    type: isCnpj ? 'PJ' : 'PF',
    document: isCnpj || isValidCpf(document) ? document : null,
    name: row.Nome.trim(),
    state_registration: null,
    phone: null,
    mobile: null,
    notes: null,
  };
  if (document && !customer.document) notes.push(`CPF/CNPJ no SIC: ${row.CGC.trim()}`);

  const registration = row.Insc.replace(/[\s.\-/\\]/g, '').toUpperCase();
  if (/^(\d+|ISENTO)$/.test(registration)) customer.state_registration = registration;
  else if (registration) notes.push(`Inscrição estadual no SIC: ${row.Insc.trim()}`);

  const phone = row.Telefone.trim() && mapPhone(row.Telefone, ddd);
  if (phone) Object.assign(customer, phone);
  else if (row.Telefone.trim()) notes.push(`Telefone no SIC: ${row.Telefone.trim()}`);

  const state = UFS.has(row.Estado.toUpperCase()) ? row.Estado.toUpperCase() : uf;
  const cep = row.Cep.replace(/\D/g, '');
  const parts = { street: row.Endereco.trim(), district: row.Bairro.trim(), city: row.Cidade.trim() };
  let address = null;
  if (parts.street && parts.city && state) {
    address = {
      ...parts,
      district: parts.district || null,
      state,
      postal_code: cep.length === 8 ? cep : null,
    };
  } else if (parts.street || parts.city) {
    const text = [parts.street, parts.district, parts.city, row.Estado.trim(), row.Cep.trim()];
    notes.push(`Endereço no SIC: ${text.filter((t) => t && t !== '-').join(', ')}`);
  }

  if (notes.length) customer.notes = notes.join('\n');
  return { customer, address };
}

/** Cria a linha em `imports` e devolve o id; `finish` grava as contagens no fim. */
async function startImport(db, source, fileName, userId) {
  const { rows } = await db.query(
    `INSERT INTO imports (source, status, file_name, user_id, applied_by, applied_at)
     VALUES ($1, 'applied', $2, $3, $3, now()) RETURNING id`,
    [source, fileName, userId],
  );
  const id = rows[0].id;
  const errors = [];
  return {
    id,
    error(number, raw, message) {
      errors.push({ number, raw, message });
    },
    async finish(total) {
      for (const { number, raw, message } of errors) {
        await db.query(
          `INSERT INTO import_rows (import_id, number, status, raw_data, errors) VALUES ($1, $2, 'error', $3, $4)`,
          [id, number, raw, JSON.stringify([message])],
        );
      }
      await db.query(
        'UPDATE imports SET total_rows = $2, ok_rows = $3, error_rows = $4 WHERE id = $1',
        [id, total, total - errors.length, errors.length],
      );
      return { id, total, ok: total - errors.length, errors };
    },
  };
}

const UNIT_ALIASES = { MT: 'M', MTR: 'M', MTS: 'M', 'M³': 'M3', LT: 'L', LTR: 'L' };

// No SIC cada condição de pagamento era um produto, com a condição escrita no nome
// ("CIMENTO CSN 12X", "CIMENTO CSN DINHEIRO/PIX"). A ordem importa: a primeira que bater vale.
// "X", "AV" e "AP" soltos só contam no fim do nome, para não pegar medidas como "3 X 4".
// "AC50"/"AC 100 MTS" é preço por volume e pode vir junto de "AV": a do volume vale.
const VOLUME = (n) => new RegExp(`\\b(AC|ACIMA( DE)?) ?${n}( ?(MTS?|M|P[CÇ]S|PE[CÇ]AS))?(?![\\p{L}\\p{N}])`, 'u');
const TERM_PATTERNS = [
  ['above_50', VOLUME(50)],
  ['above_100', VOLUME(100)],
  ['authorized', /\(?\s*VALOR AUTORIZADO\s*\)?/u],
  ['pickup', /\bRETIRAR (NA )?LOJA\b/u],
  ['credit', /\b30 ?DIAS( CR[EÉ]DITO)?\b|\bA PRAZO\b|\bAP$/u],
  ['installments_12', /\b(A )?12 ?VEZES\b|\b(A )?12 ?X$/u],
  ['installments_6', /\b(A )?6 ?VEZES\b|\b(A )?6 ?X$/u],
  ['installments_3', /\b(A )?3 ?VEZES\b|\b(A )?3 ?X$/u],
  ['debit', /\(?\s*\bD[EÉ]BITO\b\s*\)?/u],
  ['cash', /\b(DINHEIRO ?(\/|OU) ?PIX|DINH OU PIX|PIX,? ?DINHEIR\w*|[AÀÁ] ?VISTA|PIX|DINHEIRO)\b|\bAV$/u],
];

const CASH = TERM_PATTERNS.find(([t]) => t === 'cash')[1];
const positive = (n) => (n > 0 ? n : null);
// Tira o que sobrou da condição removida: parênteses vazios, espaços e pontuação nas pontas.
const tidy = (s) => s.replace(/\(\s*\)/g, ' ').replace(/\s+/g, ' ').replace(/^[\s\-/,.]+|[\s\-/,.(]+$/g, '').trim();
// Chave de agrupamento: "PC2/PC3" e "PC2 PC3" são o mesmo produto.
const groupKey = (s) => s.replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Marcas conhecidas: as partes do campo Fabricante do SIC ("ROCHA FORTE / G NOVO") que
 * aparecem em 3 produtos ou mais, mais as de `extra` (marcas que só aparecem no nome).
 */
export function deriveBrands(rows, extra = []) {
  const counts = new Map();
  for (const row of rows) {
    for (const part of row.Fabricante.toUpperCase().split('/')) {
      const brand = part.replace(/\s+/g, ' ').trim();
      if (brand.length >= 4) counts.set(brand, (counts.get(brand) ?? 0) + 1);
    }
  }
  const derived = [...counts].filter(([, n]) => n >= 3).map(([b]) => b);
  // Da mais longa para a mais curta: "LOTUS PLUS" antes de "LOTUS".
  return [...new Set([...derived, ...extra.map((b) => b.trim().toUpperCase()).filter(Boolean)])]
    .sort((a, b) => b.length - a.length);
}

/** Linha da TabEst1 → produto com a condição, a marca e o nome já separados. */
export function parseProduct(row, brands = []) {
  const original = row.Produto.trim().replace(/\s+/g, ' ');
  const upper = original.toUpperCase();
  const [term, pattern] = TERM_PATTERNS.find(([, re]) => re.test(upper)) ?? ['cash', null];
  let base = tidy(pattern ? upper.replace(pattern, ' ') : upper);
  if (term.startsWith('above_')) base = tidy(base.replace(CASH, ' '));

  let name = base;
  let brand = row.Fabricante.trim().toUpperCase() || null;
  for (const b of brands) {
    const re = new RegExp(`(^|[^\\p{L}\\p{N}])${escape(b)}(?=$|[^\\p{L}\\p{N}])`, 'u');
    if (!re.test(base)) continue;
    const rest = tidy(base.replace(re, '$1'));
    // Sem a marca o nome precisa continuar dizendo o que é: "VIAPOL 18L" não vira "18L".
    if (/\p{L}{2,}/u.test(rest)) name = rest;
    brand = b;
    break;
  }

  const code = row.Codigo.trim();
  const digits = code.replace(/\D/g, '');
  const unit = UNIT_ALIASES[row.Unidade.toUpperCase()] ?? row.Unidade.toUpperCase();
  return {
    code,
    term,
    key: groupKey(base),
    original,
    name: name === upper ? original : name,
    brand,
    // Códigos internos curtos (6 dígitos) passariam no dígito verificador por acaso.
    ean: digits.length >= 12 && isValidGtin(digits) ? digits : null,
    unit: /^[A-Z0-9]{1,6}$/.test(unit) && /[A-Z]/.test(unit) ? unit : 'UN',
    price: positive(row.PrecoVenda),
    cost: positive(row.PrecoCusto) ?? positive(row.CustoMedio),
    active: !row.Inativo,
  };
}

/**
 * Junta as variações do mesmo produto (mesmo nome sem a condição) num grupo só. Grupo com a
 * mesma condição repetida é ambíguo: cada variação vira um produto, com o nome do SIC, e vai
 * para a revisão.
 */
export function groupProducts(items) {
  const groups = [];
  for (const members of Map.groupBy(items, (p) => p.key).values()) {
    const terms = members.map((m) => m.term);
    if (new Set(terms).size < terms.length) {
      for (const m of members) groups.push({ members: [{ ...m, term: 'cash', name: m.original }], note: 'condição repetida: não agrupado' });
    } else {
      groups.push({ members, note: terms.includes('cash') ? '' : 'sem preço à vista' });
    }
  }
  return groups;
}

/** Mapa código do SIC → id do produto, pelos códigos do produto e dos preços por condição. */
async function legacyOwners(db) {
  const { rows } = await db.query(
    `SELECT legacy_code, id AS product_id FROM products WHERE legacy_code IS NOT NULL
     UNION ALL SELECT legacy_code, product_id FROM product_prices WHERE legacy_code IS NOT NULL`,
  );
  return new Map(rows.map((r) => [r.legacy_code, r.product_id]));
}

async function columnOwners(db, column) {
  const { rows } = await db.query(`SELECT ${column} AS value, id FROM products WHERE ${column} IS NOT NULL`);
  return new Map(rows.map((r) => [r.value, r.id]));
}

const KEEP_ON_UPDATE = new Set(['name', 'brand']);
const PRODUCT_COLUMNS = ['legacy_code', 'sku', 'ean', 'name', 'brand', 'unit', 'price', 'cost'];

/**
 * Importa os produtos agrupando as variações por condição. Devolve as contagens e `review`:
 * as linhas do SIC que mudaram de nome, foram agrupadas ou precisam de conferência.
 */
export async function importProducts(db, rows, { userId, brands = [], fileName = 'TabEst1.db' }) {
  const run = await startImport(db, 'products', fileName, userId);
  const owners = await legacyOwners(db);
  const skus = await columnOwners(db, 'sku');
  const eans = await columnOwners(db, 'ean');
  const parsed = rows.map((row, i) => ({ ...parseProduct(row, brands), number: i + 1, row }));
  const review = [];
  let products = 0;
  let merged = 0;

  for (const { members, note } of groupProducts(parsed)) {
    const cash = members.find((m) => m.term === 'cash');
    const main = cash ?? members[0];
    if (!main.code || !main.name) {
      for (const m of members) run.error(m.number, m.row, 'Produto sem código ou sem nome');
      continue;
    }
    // O dono do código à vista vem primeiro: as variações podem ter sido produtos à parte antes.
    let id = owners.get(main.code) ?? members.map((m) => owners.get(m.code)).find(Boolean);
    if (skus.has(main.code) && skus.get(main.code) !== id) {
      for (const m of members) run.error(m.number, m.row, `SKU ${main.code} já é de outro produto`);
      continue;
    }
    const ean = members.map((m) => m.ean).find((e) => e && (!eans.has(e) || eans.get(e) === id)) ?? null;
    const data = {
      legacy_code: main.code, sku: main.code, ean, name: main.name, brand: main.brand, unit: main.unit,
      price: cash?.price ?? null, cost: members.map((m) => m.cost).find(Boolean) ?? null,
    };
    const values = PRODUCT_COLUMNS.map((c) => data[c]);
    if (id) {
      // Nome e marca ficam como estão: podem ter sido corrigidos no RVendas.
      const set = PRODUCT_COLUMNS.filter((c) => !KEEP_ON_UPDATE.has(c));
      await db.query(
        `UPDATE products SET ${set.map((c, i) => `${c} = $${i + 2}`).join(', ')} WHERE id = $1`,
        [id, ...set.map((c) => data[c])],
      );
    } else {
      const { rows: created } = await db.query(
        `INSERT INTO products (${PRODUCT_COLUMNS.join(', ')}, active)
         VALUES (${PRODUCT_COLUMNS.map((_, i) => `$${i + 1}`).join(', ')}, $${PRODUCT_COLUMNS.length + 1}) RETURNING id`,
        [...values, members.some((m) => m.active)],
      );
      id = created[0].id;
    }
    for (const m of members) {
      owners.set(m.code, id);
      if (m.term === 'cash' || m.price === null) continue;
      await db.query(
        `INSERT INTO product_prices (product_id, price_term, price, legacy_code) VALUES ($1, $2, $3, $4)
         ON CONFLICT (product_id, price_term) DO UPDATE SET price = EXCLUDED.price, legacy_code = EXCLUDED.legacy_code`,
        [id, m.term, m.price, m.code],
      );
    }
    skus.set(main.code, id);
    if (ean) eans.set(ean, id);
    products++;
    if (members.length > 1) merged++;
    if (members.length > 1 || note || main.name !== main.original) {
      const situation = note || (members.length > 1 ? 'agrupado' : 'nome mudou');
      for (const m of members) review.push({ ...m, note: situation, newName: main.name, brand: main.brand });
    }
  }
  const retired = await retireMerged(db, owners, userId);
  return { ...(await run.finish(rows.length)), products, merged, retired, review };
}

/**
 * Produtos que eram uma variação à parte e agora entraram num grupo (o código do SIC passou a
 * ser de outro produto): saem de linha, levando a contagem aberta para o grupo.
 */
async function retireMerged(db, owners, userId) {
  const { rows } = await db.query('SELECT id, legacy_code FROM products WHERE legacy_code IS NOT NULL');
  const moved = rows.filter((r) => owners.has(r.legacy_code) && owners.get(r.legacy_code) !== r.id);
  for (const { id, legacy_code } of moved) {
    if (!(await retireInto(db, id, owners.get(legacy_code), userId))) {
      console.log(`  contagem do código ${legacy_code} ficou no produto antigo: o grupo já tinha contagem`);
    }
  }
  return moved.length;
}

/** Mapa documento → legacy_code do cliente que já usa aquele documento. */
async function documentOwners(db) {
  const { rows } = await db.query('SELECT document AS value, legacy_code FROM customers WHERE document IS NOT NULL');
  return new Map(rows.map((r) => [r.value, r.legacy_code]));
}

export async function importCustomers(db, rows, { userId, uf, ddd, fileName = 'TabCli.db' }) {
  const run = await startImport(db, 'customers', fileName, userId);
  const documents = await documentOwners(db);
  let addresses = 0;
  for (const [i, row] of rows.entries()) {
    const { customer: c, address } = mapCustomer(row, { uf, ddd });
    if (!c.legacy_code || !c.name) {
      run.error(i + 1, row, 'Cliente sem código ou sem nome');
      continue;
    }
    if (documents.has(c.document) && documents.get(c.document) !== c.legacy_code) {
      // PJ exige documento: sem ele, o cadastro fica como PF com o CNPJ anotado.
      c.notes = [c.notes, `CPF/CNPJ ${c.document} já é de outro cliente`].filter(Boolean).join('\n');
      c.document = null;
      c.type = 'PF';
    }
    const { rows: saved } = await db.query(
      `INSERT INTO customers (legacy_code, type, document, name, state_registration, phone, mobile, notes)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (legacy_code) DO UPDATE SET type = EXCLUDED.type, document = EXCLUDED.document,
         name = EXCLUDED.name, state_registration = EXCLUDED.state_registration,
         phone = EXCLUDED.phone, mobile = EXCLUDED.mobile, notes = EXCLUDED.notes
       RETURNING id, (xmax = 0) AS inserted`,
      [c.legacy_code, c.type, c.document, c.name, c.state_registration, c.phone, c.mobile, c.notes],
    );
    if (c.document) documents.set(c.document, c.legacy_code);
    // Endereço só na primeira importação: numa nova rodada, o cadastro pode já ter sido corrigido.
    if (address && saved[0].inserted) {
      await db.query(
        `INSERT INTO customer_addresses (customer_id, is_primary, postal_code, street, district, city, state)
         VALUES ($1, true, $2, $3, $4, $5, $6)`,
        [saved[0].id, address.postal_code, address.street, address.district, address.city, address.state],
      );
      addresses++;
    }
  }
  return { ...(await run.finish(rows.length)), addresses };
}

// Tipos de venda do SIC (TabEst6) que contam como venda: à vista, a prazo e com cartão.
const SALE_TYPES = new Set([2, 3, 4]);
// Quantidade desse tamanho é código de barras lido no campo errado: o item fica de fora.
const MAX_QUANTITY = 100000;
const CHUNK = 2000;
const titleCase = (s) => s.toLocaleLowerCase('pt-BR').replace(/(^|\s)\p{L}/gu, (c) => c.toLocaleUpperCase('pt-BR'));

/** Grava as linhas em lotes, num INSERT com unnest por lote: são dezenas de milhares de linhas. */
async function insertChunks(db, sql, rows, columns) {
  for (let i = 0; i < rows.length; i += CHUNK) {
    const chunk = rows.slice(i, i + CHUNK);
    await db.query(sql, columns.map((c) => chunk.map((r) => r[c])));
  }
}

/**
 * Histórico de vendas do SIC (TabEst3A, cabeçalho; TabEst3B, itens), só para análise.
 * Os itens apontam para o Controle do produto e do cliente no SIC; aqui viram os ids do RVendas
 * pelo código (as variações por condição caem no produto agrupado). Rodar de novo atualiza.
 */
export async function importSales(db, { sales, items, products, customers, sellers }, { userId, fileName = 'TabEst3A.db' }) {
  const run = await startImport(db, 'sales', fileName, userId);
  const productCode = new Map(products.map((p) => [p.Controle, p.Codigo?.trim()]));
  const customerCode = new Map(customers.map((c) => [c.Controle, c.Codigo?.trim()]));
  const sellerName = new Map(sellers.map((v) => [v.Controle, titleCase(v.Nome.trim())]));
  const productIds = await legacyOwners(db);
  const { rows: found } = await db.query('SELECT legacy_code, id FROM customers WHERE legacy_code IS NOT NULL');
  const customerIds = new Map(found.map((c) => [c.legacy_code, c.id]));

  const kept = [];
  for (const [i, s] of sales.entries()) {
    if (!s.Venda || !SALE_TYPES.has(s.LkTipo) || !s.Data) {
      run.error(i + 1, s, 'Não é venda (orçamento, acerto ou sem data)');
      continue;
    }
    kept.push({
      id: s.Controle, sold_on: s.Data, sold_at_time: s.Hora, seller: sellerName.get(s.LkVendedor) ?? null,
      customer_id: customerIds.get(customerCode.get(s.LkCliente)) ?? null,
    });
  }
  const saleIds = new Set(kept.map((s) => s.id));
  const keptItems = [];
  let skipped = 0;
  // Linhas de item numeradas depois das de venda, para o relatório de erros (import_rows).
  for (const [j, it] of items.entries()) {
    const number = sales.length + j + 1;
    const productId = productIds.get(productCode.get(it.LkProduto));
    // Itens de vendas descartadas acima saem junto, sem contar como erro de novo.
    if (!saleIds.has(it.LkEst3A)) { skipped++; continue; }
    if (!productId) { run.error(number, it, 'Produto do item não encontrado'); continue; }
    if (!(it.Quantidade > 0) || it.Quantidade >= MAX_QUANTITY) {
      run.error(number, it, `Quantidade ${it.Quantidade} fora do normal (código de barras na quantidade?)`);
      continue;
    }
    keptItems.push({ id: it.Controle, sale_id: it.LkEst3A, product_id: productId, quantity: it.Quantidade, total: Math.max(0, it.TotVenda ?? 0) });
  }

  await insertChunks(db,
    `INSERT INTO legacy_sales (id, sold_on, sold_at_time, seller, customer_id)
     SELECT * FROM unnest($1::bigint[], $2::date[], $3::time[], $4::text[], $5::bigint[])
     ON CONFLICT (id) DO UPDATE SET sold_on = EXCLUDED.sold_on, sold_at_time = EXCLUDED.sold_at_time,
       seller = EXCLUDED.seller, customer_id = EXCLUDED.customer_id`,
    kept, ['id', 'sold_on', 'sold_at_time', 'seller', 'customer_id']);
  await insertChunks(db,
    `INSERT INTO legacy_sale_items (id, sale_id, product_id, quantity, total)
     SELECT * FROM unnest($1::bigint[], $2::bigint[], $3::bigint[], $4::numeric[], $5::numeric[])
     ON CONFLICT (id) DO UPDATE SET sale_id = EXCLUDED.sale_id, product_id = EXCLUDED.product_id,
       quantity = EXCLUDED.quantity, total = EXCLUDED.total`,
    keptItems, ['id', 'sale_id', 'product_id', 'quantity', 'total']);
  return { ...(await run.finish(sales.length + items.length - skipped)), items: keptItems.length };
}

function report(label, result) {
  const extra = result.addresses !== undefined
    ? `, ${result.addresses} endereços novos`
    : result.items !== undefined
      ? `, com ${result.items} itens`
      : `: viraram ${result.products} produtos, ${result.merged} deles juntando variações; ${result.retired} produtos antigos saíram de linha`;
  console.log(`${label}: ${result.ok} de ${result.total} linhas importadas${extra}.`);
  for (const e of result.errors) console.log(`  linha ${e.number}: ${e.message}`);
}

/** Lista de revisão em CSV para abrir no Excel: ";" como separador, vírgula decimal e BOM. */
function writeReview(path, review, terms) {
  const cell = (v) => `"${String(v ?? '').replaceAll('"', '""')}"`;
  const lines = [
    ['Situação', 'Nome novo', 'Marca', 'Código no SIC', 'Nome no SIC', 'Condição', 'Preço'],
    ...review.map((r) => [
      r.note, r.newName, r.brand, r.code, r.original, terms.get(r.term), r.price?.toFixed(2).replace('.', ','),
    ]),
  ];
  writeFileSync(path, `﻿${lines.map((l) => l.map(cell).join(';')).join('\r\n')}\r\n`);
}

if (import.meta.main) {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      uf: { type: 'string' }, ddd: { type: 'string' }, brands: { type: 'string' }, review: { type: 'string' },
      sales: { type: 'boolean' },
    },
  });
  const [folder] = positionals;
  const uf = values.uf?.toUpperCase();
  if (!folder) throw new Error('Informe a pasta do SIC: import-legacy.js <pasta> [--uf MG] [--ddd 31] [--brands arquivo] [--review arquivo.csv] [--sales]');
  if (uf && !UFS.has(uf)) throw new Error(`UF inválida: ${values.uf}`);
  if (values.ddd && !/^[1-9]\d$/.test(values.ddd)) throw new Error(`DDD inválido: ${values.ddd}`);

  const products = readTable(join(folder, 'TabEst1.db'));
  const customers = readTable(join(folder, 'TabCli.db'));
  const extraBrands = values.brands ? readFileSync(values.brands, 'utf8').split(/\r?\n/) : [];
  const brands = deriveBrands(products, extraBrands);

  const { pool, inTransaction } = await import('../src/db/pool.js');
  try {
    const { rows } = await pool.query(
      "SELECT id FROM users WHERE role = 'admin' AND active ORDER BY id LIMIT 1",
    );
    if (!rows.length) throw new Error('Nenhum admin ativo: rode scripts/create-admin.js antes.');
    const userId = rows[0].id;
    const result = await inTransaction(async (db) => {
      const imported = await importProducts(db, products, { userId, brands });
      report('Produtos', imported);
      report('Clientes', await importCustomers(db, customers, { userId, uf, ddd: values.ddd }));
      if (values.sales) {
        const tables = Object.fromEntries(['TabEst3A', 'TabEst3B', 'TabVend'].map((t) => [t, readTable(join(folder, `${t}.db`))]));
        report('Vendas', await importSales(db, {
          sales: tables.TabEst3A, items: tables.TabEst3B, products, customers, sellers: tables.TabVend,
        }, { userId }));
      }
      return imported;
    });
    if (values.review) {
      const terms = new Map((await pool.query('SELECT code, name FROM price_terms')).rows.map((t) => [t.code, t.name]));
      writeReview(values.review, result.review, terms);
      console.log(`Lista de revisão (${result.review.length} linhas) em ${values.review}`);
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
