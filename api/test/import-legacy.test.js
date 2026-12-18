import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from '../test-support/app.js';

// O script importa src/ só quando roda direto; aqui só usamos as funções exportadas, depois do
// startApp ter apontado o DATABASE_URL para o banco do teste.
let ctx;
let legacy;
let userId;
before(async () => {
  ctx = await startApp();
  legacy = await import('../scripts/import-legacy.js');
  userId = (await ctx.createUser({ role: 'admin' })).id;
});
after(() => ctx.stop());

// Linhas no formato que o leitor de Paradox devolve para TabEst1 e TabCli.
const product = (o = {}) => ({
  Codigo: '001853', Produto: 'Cimento CP-II 50kg', Fabricante: '', Unidade: '',
  PrecoVenda: 39.9, PrecoCusto: null, CustoMedio: 0, Inativo: false, ...o,
});
const customer = (o = {}) => ({
  Codigo: '000101', Nome: 'Maria Teste', CGC: '.   .   -', Insc: '', Telefone: '',
  Endereco: '', Bairro: '', Cidade: '', Estado: '', Cep: '', ...o,
});

describe('parseProduct', () => {
  it('usa o código como sku e padroniza a unidade', () => {
    const p = legacy.parseProduct(product({ Unidade: 'mtr' }));
    assert.equal(p.code, '001853');
    assert.equal(p.unit, 'M');
    assert.equal(legacy.parseProduct(product({ Unidade: 'M³' })).unit, 'M3');
    assert.equal(legacy.parseProduct(product({ Unidade: '' })).unit, 'UN');
    assert.equal(legacy.parseProduct(product({ Unidade: 'A DE AÇO' })).unit, 'UN');
  });

  it('só preenche o EAN com GTIN válido de 12 a 14 dígitos', () => {
    assert.equal(legacy.parseProduct(product({ Codigo: '7891000100103.' })).ean, '7891000100103');
    assert.equal(legacy.parseProduct(product({ Codigo: '7891000100104' })).ean, null);
    assert.equal(legacy.parseProduct(product({ Codigo: '001853' })).ean, null);
  });

  it('preço zerado vira null e o custo médio cobre o custo vazio', () => {
    const p = legacy.parseProduct(product({ PrecoVenda: 0, PrecoCusto: null, CustoMedio: 12.5 }));
    assert.equal(p.price, null);
    assert.equal(p.cost, 12.5);
  });

  it('separa a condição e a marca do nome', () => {
    const parse = (Produto, Fabricante = '') => {
      const p = legacy.parseProduct(product({ Produto, Fabricante }), ['CSN', 'LIZ', 'PLASTUBOS', 'VIAPOL']);
      return [p.term, p.name, p.brand];
    };
    assert.deepEqual(parse('CIMENTO CSN 12X'), ['installments_12', 'CIMENTO', 'CSN']);
    assert.deepEqual(parse('CIMENTO CSN DINHEIRO/PIX'), ['cash', 'CIMENTO', 'CSN']);
    assert.deepEqual(parse('CIMENTO LIZ CP2 (DEBITO)'), ['debit', 'CIMENTO CP2', 'LIZ']);
    assert.deepEqual(parse('CIMENTO LIZ CP2 (VALOR AUTORIZADO)'), ['authorized', 'CIMENTO CP2', 'LIZ']);
    assert.deepEqual(parse('CIMENTO TUPI RETIRAR LOJA', 'TUPI'), ['pickup', 'CIMENTO TUPI', 'TUPI']);
    assert.deepEqual(parse('TUBO 50 MM PLASTUBOS 30DIAS'), ['credit', 'TUBO 50 MM', 'PLASTUBOS']);
    assert.deepEqual(parse('TUBO 50 MM PLASTUBOS AV'), ['cash', 'TUBO 50 MM', 'PLASTUBOS']);
    assert.deepEqual(parse('TIJOLO 8 FUROS 3 VEZES'), ['installments_3', 'TIJOLO 8 FUROS', null]);
    assert.deepEqual(parse('FERRAGEM 1/2 SIMEC AC 50'), ['above_50', 'FERRAGEM 1/2 SIMEC', null]);
    assert.deepEqual(parse('PORC HD CRISTALLO TON 8 AC 100 MTS AV'), ['above_100', 'PORC HD CRISTALLO TON 8', null]);
    assert.deepEqual(parse('FORRO PVC ACIMA 50 PEÇAS'), ['above_50', 'FORRO PVC', null]);
    assert.deepEqual(parse('ARGAMASSA AC1 3X'), ['installments_3', 'ARGAMASSA AC1', null]);
    // Sem a marca o nome ficaria sem palavra: a marca fica também no nome.
    assert.deepEqual(parse('VIAPOL 18L'), ['cash', 'VIAPOL 18L', 'VIAPOL']);
    // "3 X 4" é medida, não parcela; nome sem mudança fica como veio do SIC.
    assert.deepEqual(parse('Caibro 3 X 4'), ['cash', 'Caibro 3 X 4', null]);
  });

  it('marcas: partes do Fabricante com 3 usos ou mais, mais as extras, da mais longa para a mais curta', () => {
    const rows = ['LOTUS', 'LOTUS', 'LOTUS', 'LOTUS PLUS / ACME', 'LOTUS PLUS', 'LOTUS PLUS', 'XY', 'XY', 'XY']
      .map((Fabricante) => product({ Fabricante }));
    assert.deepEqual(legacy.deriveBrands(rows, ['csn ', '']), ['LOTUS PLUS', 'LOTUS', 'CSN']);
  });
});

describe('importação de produtos', () => {
  const csn = (term, Codigo, PrecoVenda) => product({ Codigo, Produto: `CIMENTO CSN ${term}`, PrecoVenda });
  const variants = (twelve = 41.9) => [
    csn('DINHEIRO/PIX', '009994', 33.9), csn('DEBITO', '009995', 34.5), csn('30 DIAS', '009996', 35.5),
    csn('3 VEZES', '009997', 36.9), csn('6X', '010474', 38.9), csn('12X', '010475', twelve),
  ];
  const cement = async () => (await ctx.pool.query(
    `SELECT p.id, p.sku, p.name, p.brand, p.price, jsonb_object_agg(pp.price_term, pp.price) AS prices
       FROM products p JOIN product_prices pp ON pp.product_id = p.id
      WHERE p.sku = '009994' GROUP BY p.id`,
  )).rows;

  it('as variações viram um produto, com o preço de cada condição, e a segunda rodada atualiza', async () => {
    const first = await legacy.importProducts(ctx.pool, variants(), { userId, brands: ['CSN'] });
    assert.deepEqual([first.ok, first.products, first.merged, first.review.length], [6, 1, 1, 6]);
    const [p] = await cement();
    assert.deepEqual([p.name, p.brand, p.price], ['CIMENTO', 'CSN', 33.9]);
    assert.deepEqual(p.prices, { debit: 34.5, credit: 35.5, installments_3: 36.9, installments_6: 38.9, installments_12: 41.9 });

    await legacy.importProducts(ctx.pool, variants(42.5), { userId, brands: ['CSN'] });
    const again = await cement();
    assert.equal(again.length, 1);
    assert.equal(again[0].id, p.id);
    assert.equal(again[0].prices.installments_12, 42.5);
    const moves = await ctx.pool.query('SELECT count(*) FROM stock_movements');
    assert.equal(moves.rows[0].count, 0);
  });

  it('sem variação à vista o produto fica sem preço; condição repetida não agrupa', async () => {
    const rows = [
      product({ Codigo: '003524', Produto: 'CUMEEIRA FIBRA 3X', PrecoVenda: 20 }),
      product({ Codigo: '003525', Produto: 'CUMEEIRA FIBRA 6X', PrecoVenda: 22 }),
      product({ Codigo: '009001', Produto: 'TUBO 150 MM ESGOTO 3X', PrecoVenda: 90 }),
      product({ Codigo: '009002', Produto: 'TUBO 150 MM ESGOTO 3 VEZES', PrecoVenda: 95 }),
    ];
    const r = await legacy.importProducts(ctx.pool, rows, { userId });
    assert.deepEqual([r.products, r.merged], [3, 1]);
    assert.deepEqual(r.review.map((x) => x.note), ['sem preço à vista', 'sem preço à vista', 'condição repetida: não agrupado', 'condição repetida: não agrupado']);
    const { rows: saved } = await ctx.pool.query(
      "SELECT sku, name, price FROM products WHERE sku IN ('003524', '009001', '009002') ORDER BY sku",
    );
    assert.deepEqual(saved, [
      { sku: '003524', name: 'CUMEEIRA FIBRA', price: null },
      { sku: '009001', name: 'TUBO 150 MM ESGOTO 3X', price: 90 },
      { sku: '009002', name: 'TUBO 150 MM ESGOTO 3 VEZES', price: 95 },
    ]);
  });

  it('variação que era produto à parte entra no grupo, sai de linha e leva a contagem aberta', async () => {
    const plain = product({ Codigo: '000089', Produto: 'FERRAGEM 1/2 SIMEC', PrecoVenda: 82 });
    const ac50 = product({ Codigo: '000090', Produto: 'FERRAGEM 1/2 SIMEC AC 50', PrecoVenda: 79.9 });
    // Antes a AC50 era um produto à parte (condição repetida não agrupa), e foi contada.
    await legacy.importProducts(ctx.pool, [plain, product({ Codigo: '000090', Produto: 'FERRAGEM 1/2 SIMEC 3X' }), product({ Codigo: '000091', Produto: 'FERRAGEM 1/2 SIMEC 3 VEZES' })], { userId });
    const old = (await ctx.pool.query("SELECT id FROM products WHERE sku = '000090'")).rows[0].id;
    const inv = (await ctx.pool.query('INSERT INTO inventories (opened_by) VALUES ($1) RETURNING id', [userId])).rows[0].id;
    await ctx.pool.query('INSERT INTO inventory_items (inventory_id, product_id, quantity, user_id) VALUES ($1, $2, 7, $3)', [inv, old, userId]);

    const r = await legacy.importProducts(ctx.pool, [plain, ac50], { userId });
    assert.equal(r.retired, 1);
    const { rows: [p] } = await ctx.pool.query(
      `SELECT p.id, p.price, pp.price AS above_50 FROM products p JOIN product_prices pp ON pp.product_id = p.id
        WHERE p.sku = '000089' AND pp.price_term = 'above_50'`,
    );
    assert.deepEqual([p.price, p.above_50], [82, 79.9]);
    const { rows: counted } = await ctx.pool.query('SELECT product_id, quantity FROM inventory_items');
    assert.deepEqual(counted, [{ product_id: p.id, quantity: 7 }]);
    const { rows: [gone] } = await ctx.pool.query('SELECT active, legacy_code FROM products WHERE id = $1', [old]);
    assert.deepEqual(gone, { active: false, legacy_code: null });
  });

  it('sku de um produto cadastrado no RVendas vira erro registrado em import_rows', async () => {
    await ctx.pool.query("INSERT INTO products (sku, name) VALUES ('555', 'Cadastrado à mão')");
    const r = await legacy.importProducts(ctx.pool, [product({ Codigo: '555' })], { userId });
    assert.equal(r.ok, 0);
    const { rows } = await ctx.pool.query('SELECT status, errors FROM import_rows WHERE import_id = $1', [r.id]);
    assert.deepEqual(rows, [{ status: 'error', errors: ['SKU 555 já é de outro produto'] }]);
  });
});


describe('mapCustomer', () => {
  it('CNPJ válido vira PJ; documento inválido vai para as observações', () => {
    assert.equal(legacy.mapCustomer(customer({ CGC: '11.222.333/0001-81' })).customer.type, 'PJ');
    const pf = legacy.mapCustomer(customer({ CGC: '529.982.247-25' })).customer;
    assert.deepEqual([pf.type, pf.document], ['PF', '52998224725']);
    const bad = legacy.mapCustomer(customer({ CGC: '123.456.789-00' })).customer;
    assert.equal(bad.document, null);
    assert.match(bad.notes, /CPF\/CNPJ no SIC: 123\.456\.789-00/);
  });

  it('telefone: tira o 0 da frente, completa o DDD e separa celular de fixo', () => {
    const map = (Telefone, ddd) => legacy.mapCustomer(customer({ Telefone }), { ddd }).customer;
    assert.equal(map('(31) 99999-0001').mobile, '31999990001');
    assert.equal(map('031 3731-0000').phone, '3137310000');
    assert.equal(map('99999-0001', '31').mobile, '31999990001');
    const noDdd = map('99999-0001');
    assert.equal(noDdd.mobile, null);
    assert.match(noDdd.notes, /Telefone no SIC: 99999-0001/);
  });

  it('endereço completo usa a UF padrão; incompleto vai para as observações', () => {
    const row = customer({ Endereco: 'Rua das Flores 120', Bairro: 'Centro', Cidade: 'Cidade Exemplo', Cep: '36415-000' });
    const { address } = legacy.mapCustomer(row, { uf: 'MG' });
    assert.deepEqual(address, { street: 'Rua das Flores 120', district: 'Centro', city: 'Cidade Exemplo', state: 'MG', postal_code: '36415000' });
    const noUf = legacy.mapCustomer(row);
    assert.equal(noUf.address, null);
    assert.match(noUf.customer.notes, /Endereço no SIC: Rua das Flores 120, Centro, Cidade Exemplo, 36415-000/);
  });
});

describe('importação de clientes', () => {
  it('clientes: endereço só na primeira rodada e documento repetido vira observação', async () => {
    const row = customer({ CGC: '11.222.333/0001-81', Endereco: 'Rua A 1', Cidade: 'Cidade Exemplo', Estado: 'mg' });
    const twin = customer({ Codigo: '000102', Nome: 'Filial', CGC: '11.222.333/0001-81' });
    const first = await legacy.importCustomers(ctx.pool, [row, twin], { userId });
    assert.deepEqual([first.ok, first.addresses], [2, 1]);
    const again = await legacy.importCustomers(ctx.pool, [row], { userId });
    assert.equal(again.addresses, 0);
    const { rows } = await ctx.pool.query(
      `SELECT c.legacy_code, c.type, c.document, c.notes, count(a.id) AS addresses
       FROM customers c LEFT JOIN customer_addresses a ON a.customer_id = c.id
       GROUP BY c.id ORDER BY c.legacy_code`,
    );
    assert.deepEqual(rows[0], { legacy_code: '000101', type: 'PJ', document: '11222333000181', notes: null, addresses: 1 });
    assert.equal(rows[1].document, null);
    assert.match(rows[1].notes, /11222333000181 já é de outro cliente/);
  });
});

describe('importação do histórico de vendas', () => {
  it('liga vendas a produto (também pela variação agrupada) e cliente, descarta o que não é venda e reimporta sem duplicar', async () => {
    await legacy.importProducts(ctx.pool, [
      product({ Controle: 901, Codigo: 'H1', Produto: 'AREIA FINA DINHEIRO', PrecoVenda: 10 }),
      product({ Controle: 902, Codigo: 'H2', Produto: 'AREIA FINA 12X', PrecoVenda: 12 }),
    ], { userId });
    await legacy.importCustomers(ctx.pool, [customer({ Controle: 77, Codigo: 'C77', Nome: 'Cliente Histórico' })], { userId });
    const tables = {
      sales: [
        { Controle: 1, Data: '2026-03-02', Hora: '09:15:00', Venda: true, LkTipo: 2, LkVendedor: 5, LkCliente: 77 },
        { Controle: 2, Data: '2026-03-03', Venda: true, LkTipo: 4, LkVendedor: 9, LkCliente: null },
        { Controle: 3, Data: '2026-03-04', Venda: false, LkTipo: 2 }, // orçamento
      ],
      items: [
        { Controle: 11, LkEst3A: 1, LkProduto: 901, Quantidade: 2, TotVenda: 20 },
        { Controle: 12, LkEst3A: 2, LkProduto: 902, Quantidade: 1, TotVenda: 12 },
        { Controle: 13, LkEst3A: 2, LkProduto: 902, Quantidade: 7891000100103, TotVenda: 5 }, // EAN na quantidade
        { Controle: 14, LkEst3A: 3, LkProduto: 901, Quantidade: 1, TotVenda: 10 },
      ],
      products: [{ Controle: 901, Codigo: 'H1' }, { Controle: 902, Codigo: 'H2' }],
      customers: [{ Controle: 77, Codigo: 'C77' }],
      sellers: [{ Controle: 5, Nome: 'JOANA SILVA' }],
    };
    const first = await legacy.importSales(ctx.pool, tables, { userId });
    assert.equal(first.items, 2);
    assert.deepEqual(first.errors.map((e) => e.message), [
      'Não é venda (orçamento, acerto ou sem data)',
      'Quantidade 7891000100103 fora do normal (código de barras na quantidade?)',
    ]);
    await legacy.importSales(ctx.pool, tables, { userId });
    const { rows } = await ctx.pool.query(
      `SELECT s.id, s.seller, c.name AS customer, p.name AS product, i.total::float
         FROM legacy_sales s JOIN legacy_sale_items i ON i.sale_id = s.id JOIN products p ON p.id = i.product_id
         LEFT JOIN customers c ON c.id = s.customer_id ORDER BY s.id`,
    );
    assert.deepEqual(rows.map((r) => ({ ...r, id: Number(r.id) })), [
      { id: 1, seller: 'Joana Silva', customer: 'Cliente Histórico', product: 'AREIA FINA', total: 20 },
      { id: 2, seller: null, customer: null, product: 'AREIA FINA', total: 12 },
    ]);
    const hours = await ctx.pool.query("SELECT sale_key, hour FROM sales_facts ORDER BY sale_key");
    assert.deepEqual(hours.rows, [{ sale_key: 'sic-1', hour: 9 }, { sale_key: 'sic-2', hour: null }]);
  });
});
