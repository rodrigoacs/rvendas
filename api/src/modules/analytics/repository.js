import { LOCAL_DAY, createFilters, queryPage } from '../../db/sql.js';

// Vendas do período com os filtros do painel; cada consulta abaixo agrega em cima dela.
// legacyOnly, saleNumber e customer servem à aba "Sistema antigo" da tela Vendas.
function facts({ from, to, seller, brand, productId, customerId, branchId, source, legacyOnly, saleNumber, customer }) {
  const f = createFilters();
  if (legacyOnly) f.add("sf.sale_key LIKE 'sic-%'");
  if (saleNumber) f.add("sf.sale_key = 'sic-' || ?", saleNumber);
  if (customer) f.add(`sf.customer_id IN (SELECT id FROM customers WHERE normalize_search(name) LIKE '%' || normalize_search(?) || '%')`, customer);
  if (from) f.add('sf.sold_on >= ?', from);
  f.add('sf.sold_on <= ?', to);
  if (seller) f.add('sf.seller = ?', seller);
  if (brand) f.add('p.brand = ?', brand);
  if (productId) f.add('sf.product_id = ?', productId);
  if (customerId) f.add('sf.customer_id = ?', customerId);
  if (branchId) f.add('sf.branch_id = ?', branchId);
  // Origem: sic (sistema antigo) ou rv (RVendas); a chave da venda começa com ela.
  if (source) f.add("sf.sale_key LIKE ? || '-%'", source);
  return {
    params: f.params,
    cte: `WITH f AS MATERIALIZED (
            SELECT sf.*, p.name AS product, p.brand, p.unit
              FROM sales_facts sf JOIN products p ON p.id = sf.product_id ${f.where})`,
  };
}

const TOTALS = `json_build_object(
  'revenue', coalesce(sum(revenue), 0), 'sales', count(DISTINCT sale_key),
  'items', count(*), 'customers', count(DISTINCT customer_id))`;

// Margem bruta (faturamento − custo) das vendas do RVendas que têm custo. O sistema antigo não
// guardou custo, então fica de fora; `missing_cost` conta as vendas do RVendas sem custo.
const MARGIN = `(SELECT json_build_object(
    'revenue', coalesce(sum(m.revenue) FILTER (WHERE NOT m.missing_cost), 0),
    'cost', coalesce(sum(m.cost) FILTER (WHERE NOT m.missing_cost), 0),
    'missing_cost', count(DISTINCT m.order_id) FILTER (WHERE m.missing_cost))
  FROM order_item_margins m
 WHERE ('rv-' || m.order_id, m.product_id) IN (SELECT sale_key, product_id FROM f))`;

/** Só os totais e a margem: para o período anterior, na comparação. */
export async function totals(db, filters) {
  const { cte, params } = facts(filters);
  const { rows } = await db.query(`${cte} SELECT ${TOTALS} AS totals, ${MARGIN} AS margin FROM f`, params);
  return { ...rows[0].totals, margin: rows[0].margin };
}

// Lista agregada em JSON, já ordenada e cortada.
const top = (select, rest, limit) =>
  `(SELECT coalesce(json_agg(x), '[]') FROM (SELECT ${select} FROM f ${rest} LIMIT ${limit}) x)`;

/**
 * Tudo o que o painel mostra, numa consulta. `granularity` vem do service (day, week, month ou year),
 * nunca da requisição.
 */
export async function breakdown(db, filters, granularity) {
  const { cte, params } = facts(filters);
  const n = params.length;
  const { rows } = await db.query(
    `${cte}
     SELECT (SELECT ${TOTALS} FROM f) AS totals, ${MARGIN} AS margin,
       (SELECT coalesce(json_agg(x ORDER BY x.period), '[]') FROM (
          SELECT g::date AS period, coalesce(a.revenue, 0) AS revenue, coalesce(a.sales, 0) AS sales
            FROM generate_series(date_trunc('${granularity}', $${n + 1}::date), $${n + 2}::date, interval '1 ${granularity}') g
            LEFT JOIN (SELECT date_trunc('${granularity}', sold_on) AS period, sum(revenue) AS revenue,
                              count(DISTINCT sale_key) AS sales
                         FROM f GROUP BY 1) a ON a.period = g) x) AS series,
       ${top('product_id AS id, product AS name, brand, unit, sum(revenue) AS revenue, sum(quantity) AS quantity',
             'GROUP BY product_id, product, brand, unit ORDER BY revenue DESC', 12)} AS products,
       ${top('brand AS name, sum(revenue) AS revenue, count(DISTINCT product_id) AS products',
             'WHERE brand IS NOT NULL GROUP BY brand ORDER BY revenue DESC', 10)} AS brands,
       ${top('seller AS name, sum(revenue) AS revenue, count(DISTINCT sale_key) AS sales',
             'GROUP BY seller ORDER BY revenue DESC', 20)} AS sellers,
       (SELECT coalesce(json_agg(x ORDER BY x.day), '[]') FROM (
          SELECT extract(isodow FROM sold_on)::int AS day, sum(revenue) AS revenue, count(DISTINCT sale_key) AS sales
            FROM f GROUP BY 1) x) AS weekdays,
       (SELECT coalesce(json_agg(x ORDER BY x.hour), '[]') FROM (
          SELECT hour, sum(revenue) AS revenue, count(DISTINCT sale_key) AS sales
            FROM f WHERE hour IS NOT NULL GROUP BY 1) x) AS hours,
       -- Matriz dia da semana × hora: onde o movimento se concentra.
       (SELECT coalesce(json_agg(x), '[]') FROM (
          SELECT extract(isodow FROM sold_on)::int AS day, hour, sum(revenue) AS revenue, count(DISTINCT sale_key) AS sales
            FROM f WHERE hour IS NOT NULL GROUP BY 1, 2) x) AS matrix,
       (SELECT coalesce(json_agg(x ORDER BY x.month), '[]') FROM (
          SELECT to_char(date_trunc('month', sold_on), 'YYYY-MM') AS month, sum(revenue) AS revenue,
                 count(DISTINCT sale_key) AS sales, count(DISTINCT sold_on) AS days, count(DISTINCT customer_id) AS customers
            FROM f GROUP BY 1) x) AS months,
       (SELECT coalesce(json_agg(x), '[]') FROM (
          SELECT c.id, c.name, sum(f.revenue) AS revenue, count(DISTINCT f.sale_key) AS sales, max(f.sold_on) AS last_sale
            FROM f JOIN customers c ON c.id = f.customer_id
           GROUP BY c.id ORDER BY revenue DESC LIMIT 10) x) AS customers,
       (SELECT json_build_object('products_sold', count(*), 'products_80', count(*) FILTER (WHERE before < 0.8 * total))
          FROM (SELECT sum(sum(revenue)) OVER (ORDER BY sum(revenue) DESC, product_id ROWS UNBOUNDED PRECEDING) - sum(revenue) AS before,
                       sum(sum(revenue)) OVER () AS total
                  FROM f GROUP BY product_id) x) AS abc,
       -- Formas de pagamento: só as vendas do RVendas (o SIC não guardou o pagamento da maioria).
       (SELECT coalesce(json_agg(x ORDER BY x.revenue DESC), '[]') FROM (
          SELECT m.name, sum(p.amount) AS revenue, count(DISTINCT p.order_id) AS sales
            FROM order_payments p JOIN payment_methods m ON m.code = p.method
           WHERE 'rv-' || p.order_id IN (SELECT sale_key FROM f)
           GROUP BY m.name) x) AS payments,
       -- Clientes cuja primeira compra (em todo o histórico) caiu no período.
       (SELECT count(*) FROM (SELECT DISTINCT customer_id FROM f WHERE customer_id IS NOT NULL) c
         WHERE NOT EXISTS (SELECT 1 FROM sales_facts s WHERE s.customer_id = c.customer_id AND s.sold_on < $${n + 1}::date))::int
         AS new_customers`,
    [...params, filters.from, filters.to],
  );
  return rows[0];
}

/**
 * Clientes para reativar: compraram pelo menos 3 vezes, a última entre 3 e 12 meses antes do fim
 * do período. Ordem: quem mais comprou no último ano antes de sumir. Respeita os filtros, menos o
 * início do período.
 */
export async function dormant(db, filters) {
  const { cte, params } = facts({ ...filters, from: null });
  const n = params.length;
  const { rows } = await db.query(
    `${cte}
     SELECT c.id, c.name, count(DISTINCT f.sale_key) AS sales, to_char(max(f.sold_on), 'YYYY-MM-DD') AS last_sale,
            sum(f.revenue) FILTER (WHERE f.sold_on > $${n + 1}::date - 455) AS revenue
       FROM f JOIN customers c ON c.id = f.customer_id
      WHERE c.anonymized_at IS NULL
      GROUP BY c.id
     HAVING count(DISTINCT f.sale_key) >= 3 AND max(f.sold_on) < $${n + 1}::date - 90
        AND max(f.sold_on) >= $${n + 1}::date - 365
      ORDER BY revenue DESC NULLS LAST LIMIT 10`,
    [...params, filters.to],
  );
  return rows;
}

/**
 * Produtos que mais cresceram e mais caíram em faturamento sobre o período anterior
 * (`previousFrom` até a véspera de `filters.from`), com os mesmos filtros.
 */
export async function movers(db, filters, previousFrom) {
  const { cte, params } = facts({ ...filters, from: previousFrom });
  const n = params.length;
  const { rows } = await db.query(
    `${cte}, d AS (
       SELECT product_id AS id, product AS name, brand,
              coalesce(sum(revenue) FILTER (WHERE sold_on >= $${n + 1}::date), 0) AS now,
              coalesce(sum(revenue) FILTER (WHERE sold_on < $${n + 1}::date), 0) AS before
         FROM f GROUP BY product_id, product, brand)
     SELECT (SELECT coalesce(json_agg(x), '[]') FROM (
               SELECT * FROM d WHERE now > before ORDER BY now - before DESC LIMIT 5) x) AS up,
            (SELECT coalesce(json_agg(x), '[]') FROM (
               SELECT * FROM d WHERE before > now ORDER BY before - now DESC LIMIT 5) x) AS down`,
    [...params, filters.from],
  );
  return rows[0];
}

/**
 * Vendas (não itens) com os filtros, a mais recente primeiro: o que um produto ou cliente vendeu.
 * Com filtro de produto ou marca, os itens e o valor são só os que batem com o filtro.
 */
export function sales(db, filters, pagination) {
  const { cte, params } = facts(filters);
  return queryPage(db, {
    sql: `${cte}
          SELECT s.*, c.name AS customer, o.id AS order_id, o.number
            FROM (SELECT sale_key, to_char(min(sold_on), 'YYYY-MM-DD') AS sold_on, min(seller) AS seller, min(customer_id) AS customer_id,
                         sum(revenue) AS revenue, count(*) AS items,
                         string_agg(concat_ws(' ', replace(trim_scale(quantity)::text, '.', ','), unit, product), ' · ' ORDER BY revenue DESC) AS products
                    FROM f GROUP BY sale_key) s
            LEFT JOIN customers c ON c.id = s.customer_id
            LEFT JOIN orders o ON s.sale_key LIKE 'rv-%' AND o.id = substr(s.sale_key, 4)::bigint`,
    params,
    order: 'sold_on DESC, sale_key DESC',
  }, pagination);
}

/** Nomes do produto e do cliente filtrados, para o painel mostrar o filtro ativo. */
export async function filterNames(db, productId, customerId) {
  const { rows } = await db.query(
    `SELECT (SELECT concat_ws(' ', name, brand) FROM products WHERE id = $1) AS product_name,
            (SELECT name FROM customers WHERE id = $2) AS customer_name`,
    [productId, customerId],
  );
  return rows[0];
}

// ---------- Curva ABC ----------

/**
 * Produtos do período em ordem de faturamento: A até 80% do acumulado (o produto que cruza os 80%
 * fica em A), B até 95%, C o resto. O id desempata, para a ordem ser estável.
 */
function abcQuery(filters, abcClass) {
  const { cte, params } = facts(filters);
  const f = createFilters(params);
  if (abcClass) f.add('class = ?', abcClass);
  return {
    params: f.params,
    sql: `${cte}, p AS (
            SELECT product_id AS id, product AS name, brand, unit, sum(revenue) AS revenue, sum(quantity) AS quantity
              FROM f GROUP BY product_id, product, brand, unit
          ), r AS (
            SELECT p.*, row_number() OVER w AS rank, sum(revenue) OVER w AS running, sum(revenue) OVER () AS total
              FROM p WINDOW w AS (ORDER BY revenue DESC, id ROWS UNBOUNDED PRECEDING)
          ), c AS (
            SELECT id, name, brand, unit, revenue, quantity, rank::int,
                   round(revenue / nullif(total, 0), 4) AS share, round(running / nullif(total, 0), 4) AS cumulative,
                   CASE WHEN running - revenue < 0.8 * total THEN 'A'
                        WHEN running - revenue < 0.95 * total THEN 'B' ELSE 'C' END AS class
              FROM r)
          SELECT * FROM c ${f.where}`,
  };
}

export const abcPage = (db, filters, abcClass, pagination) =>
  queryPage(db, { ...abcQuery(filters, abcClass), order: 'rank' }, pagination);

export async function abcAll(db, filters, abcClass) {
  const { sql, params } = abcQuery(filters, abcClass);
  return (await db.query(`${sql} ORDER BY rank`, params)).rows;
}

/** Quantos produtos e quanto faturamento em cada classe. */
export async function abcClasses(db, filters) {
  const { sql, params } = abcQuery(filters, null);
  const { rows } = await db.query(
    `SELECT class, count(*)::int AS products, sum(revenue) AS revenue FROM (${sql}) x GROUP BY class ORDER BY class`,
    params,
  );
  return rows;
}

// ---------- Estoque ----------
// O estoque é o de hoje (soma das movimentações): marca e produto filtram; período, vendedor e
// cliente não se aplicam a ele.

/** As três listas do bloco de estoque; `today.idle` é o número de dias sem venda dos parados. */
const STOCK_WHERE = {
  below_min: { where: 'min_stock IS NOT NULL AND stock <= min_stock', order: 'min_stock - stock DESC, name' },
  idle: {
    where: 'stock > 0 AND (last_sale IS NULL OR last_sale::date <= today.d - today.idle)',
    order: 'stock * coalesce(cost, 0) DESC, name',
  },
  coverage: { where: 'stock > 0 AND sold_30 > 0 AND stock / (sold_30 / 30) < 15', order: 'stock / (sold_30 / 30), name' },
};
export const STOCK_LISTS = Object.keys(STOCK_WHERE);

function stockBase({ brand, productId }, idleDays) {
  const f = createFilters();
  f.add('p.active');
  if (brand) f.add('p.brand = ?', brand);
  if (productId) f.add('p.id = ?', productId);
  const idle = f.param(idleDays);
  return {
    params: f.params,
    lists: STOCK_WHERE,
    // sold_30: quantidade vendida nos últimos 30 dias (base da cobertura); last_sale, em todo o histórico.
    sql: `WITH today AS (SELECT (now() AT TIME ZONE 'America/Sao_Paulo')::date AS d, ${idle}::int AS idle),
          s AS MATERIALIZED (
            SELECT p.id, p.name, p.brand, p.unit, p.cost, p.min_stock, sl.stock, a.sold_30, a.last_sale
              FROM products p
              JOIN stock_levels sl ON sl.product_id = p.id
              LEFT JOIN (
                SELECT product_id, sum(quantity) FILTER (WHERE sold_on > today.d - 30) AS sold_30,
                       to_char(max(sold_on), 'YYYY-MM-DD') AS last_sale
                  FROM sales_facts, today GROUP BY product_id) a ON a.product_id = p.id
             ${f.where})`,
  };
}

/** Uma lista do bloco de estoque: inteira (CSV) ou as primeiras `limit` linhas. */
export async function stockList(db, filters, list, idleDays, limit = null) {
  const { sql, params, lists } = stockBase(filters, idleDays);
  const { rows } = await db.query(
    `${sql}
     SELECT id, name, brand, unit, cost, min_stock, stock, sold_30, last_sale,
            round(stock * cost, 2) AS stock_value, round(stock / nullif(sold_30 / 30, 0), 1) AS coverage_days
       FROM s, today WHERE ${lists[list].where}
      ORDER BY ${lists[list].order} ${limit ? `LIMIT ${Number(limit)}` : ''}`,
    params,
  );
  return rows;
}

/** Números do topo do bloco: estoque a custo e o tamanho de cada lista. */
export async function stockSummary(db, filters, idleDays) {
  const { sql, params, lists } = stockBase(filters, idleDays);
  const { rows } = await db.query(
    `${sql}
     SELECT coalesce(sum(stock * cost) FILTER (WHERE stock > 0), 0) AS value,
            count(*) FILTER (WHERE stock > 0)::int AS in_stock,
            count(*) FILTER (WHERE stock > 0 AND cost IS NULL)::int AS in_stock_without_cost,
            count(*) FILTER (WHERE min_stock IS NOT NULL)::int AS with_min_stock,
            count(*) FILTER (WHERE ${lists.below_min.where})::int AS below_min,
            count(*) FILTER (WHERE ${lists.idle.where})::int AS idle,
            count(*) FILTER (WHERE ${lists.coverage.where})::int AS coverage,
            coalesce(sum(stock * cost) FILTER (WHERE ${lists.idle.where}), 0) AS idle_value
       FROM s, today`,
    params,
  );
  return rows[0];
}

/**
 * Giro do período: custo do que saiu vendido ÷ estoque médio a custo. O estoque de cada dia sai da
 * soma das movimentações (imutáveis), então não precisa de foto diária. Os dois lados usam o custo
 * atual do produto e contam só a partir do primeiro dia com movimentação, quando o estoque passou
 * a existir no RVendas.
 */
export async function turnover(db, { from, to, brand, productId }) {
  const f = createFilters([from, to]);
  f.add('p.cost IS NOT NULL');
  if (brand) f.add('p.brand = ?', brand);
  if (productId) f.add('p.id = ?', productId);
  const { rows } = await db.query(
    `WITH win AS (
       SELECT greatest($1::date, min((created_at AT TIME ZONE 'America/Sao_Paulo')::date)) AS a, $2::date AS b
         FROM stock_movements),
     moves AS (
       SELECT (m.created_at AT TIME ZONE 'America/Sao_Paulo')::date AS day, sum(m.quantity * p.cost) AS value
         FROM stock_movements m JOIN products p ON p.id = m.product_id ${f.where}
        GROUP BY 1),
     days AS (
       SELECT g::date AS day, (SELECT coalesce(sum(value), 0) FROM moves WHERE moves.day <= g::date) AS value
         FROM win, generate_series(win.a, win.b, interval '1 day') g)
     SELECT to_char(win.a, 'YYYY-MM-DD') AS from, to_char(win.b, 'YYYY-MM-DD') AS to,
            (SELECT round(avg(value), 2) FROM days) AS average_stock,
            (SELECT coalesce(sum(sf.quantity * p.cost), 0)
               FROM sales_facts sf JOIN products p ON p.id = sf.product_id
              ${f.where} AND sf.sold_on BETWEEN win.a AND win.b) AS cost_of_sales
       FROM win`,
    f.params,
  );
  return rows[0];
}

// ---------- Contagem ----------

/**
 * Divergência do último inventário fechado. No fechamento, cada produto com diferença ganhou uma
 * movimentação de inventário com contado − sistema; os outros contados bateram.
 */
export async function lastCount(db) {
  const { rows } = await db.query(
    `WITH i AS (SELECT * FROM inventories WHERE status = 'closed' ORDER BY closed_at DESC LIMIT 1),
     d AS (
       SELECT p.id, p.name, p.brand, p.unit, p.cost, ii.quantity AS counted, m.quantity AS difference,
              ii.quantity - m.quantity AS expected, round(m.quantity * p.cost, 2) AS value
         FROM i JOIN stock_movements m ON m.inventory_id = i.id AND m.type = 'inventory'
         JOIN products p ON p.id = m.product_id
         LEFT JOIN inventory_items ii ON ii.inventory_id = i.id AND ii.product_id = p.id)
     SELECT i.id, i.description, i.closed_at,
            (SELECT count(*) FROM inventory_items WHERE inventory_id = i.id)::int AS counted_items,
            (SELECT count(*) FROM d)::int AS divergent_items,
            (SELECT coalesce(sum(value) FILTER (WHERE value < 0), 0) FROM d) AS losses,
            (SELECT coalesce(sum(value) FILTER (WHERE value > 0), 0) FROM d) AS surplus,
            (SELECT count(*) FROM d WHERE cost IS NULL)::int AS without_cost,
            (SELECT coalesce(json_agg(x), '[]') FROM (
               SELECT * FROM d ORDER BY abs(coalesce(value, 0)) DESC, abs(difference) DESC LIMIT 15) x) AS items
       FROM i`,
  );
  return rows[0] ?? null;
}

/** Primeiro e último dia com venda, para os atalhos de período. */
export async function bounds(db) {
  return (await db.query(
    "SELECT to_char(min(sold_on), 'YYYY-MM-DD') AS first, to_char(max(sold_on), 'YYYY-MM-DD') AS last FROM sales_facts",
  )).rows[0];
}

// ---------- Vendedores, clientes, compras, metas e plano ----------

/** Faturamento e vendas por vendedor: para comparar com o período anterior. */
export async function sellers(db, filters) {
  const { cte, params } = facts(filters);
  const { rows } = await db.query(
    `${cte} SELECT seller AS name, sum(revenue) AS revenue, count(DISTINCT sale_key) AS sales FROM f GROUP BY seller`,
    params,
  );
  return rows;
}

/**
 * Entradas de estoque lançadas por pessoa (só o tipo Entrada: ajuste, contagem e venda cancelada não
 * contam). A movimentação não guarda a loja, então o filtro de loja usa a de quem lançou.
 */
export async function stockEntries(db, { from, to, seller, brand, productId, branchId }) {
  const f = createFilters();
  f.add("m.type = 'in'");
  f.add(`${LOCAL_DAY('m.created_at')} BETWEEN ? AND ?`, from, to);
  if (seller) f.add('u.name = ?', seller);
  if (brand) f.add('p.brand = ?', brand);
  if (productId) f.add('p.id = ?', productId);
  if (branchId) f.add('u.branch_id = ?', branchId);
  const { rows } = await db.query(
    `SELECT u.name, count(*) AS entries, count(DISTINCT p.id) AS products
       FROM stock_movements m JOIN users u ON u.id = m.user_id JOIN products p ON p.id = m.product_id ${f.where}
      GROUP BY u.id ORDER BY entries DESC, u.name`,
    f.params,
  );
  return rows;
}

/**
 * Clientes que compraram nos 12 meses até o fim do período, pela última compra: ativos (até 30 dias),
 * atenção (31 a 90) e sem compra recente (mais de 90).
 */
export async function customerStatus(db, filters) {
  const { cte, params } = facts({ ...filters, from: null });
  const n = params.length;
  const { rows } = await db.query(
    `${cte}, last AS (
       SELECT customer_id, $${n + 1}::date - max(sold_on) AS idle FROM f
        WHERE customer_id IS NOT NULL AND sold_on > $${n + 1}::date - 365 GROUP BY customer_id)
     SELECT count(*) FILTER (WHERE idle <= 30)::int AS active,
            count(*) FILTER (WHERE idle BETWEEN 31 AND 90)::int AS attention,
            count(*) FILTER (WHERE idle > 90)::int AS inactive
       FROM last`,
    [...params, filters.to],
  );
  return rows[0];
}

/**
 * Quanto comprar: cada produto vendido no período, com a venda por dia (quantidade ÷ dias do
 * período), o estoque de hoje, a cobertura (estoque ÷ venda por dia; sem estoque, zero) e a compra
 * para cobrir `days` dias (venda por dia × dias − estoque positivo).
 */
export function purchase(db, filters, days, pagination) {
  const { cte, params } = facts(filters);
  const n = params.length;
  return queryPage(db, {
    sql: `${cte}, v AS (
            SELECT product_id, product, brand, unit, sum(quantity) AS sold,
                   sum(quantity) / ($${n + 2}::date - $${n + 1}::date + 1) AS per_day
              FROM f GROUP BY product_id, product, brand, unit)
          SELECT v.product_id AS id, v.product AS name, v.brand, v.unit, v.sold, round(v.per_day, 2) AS per_day,
                 sl.stock, round(greatest(sl.stock, 0) / nullif(v.per_day, 0), 0) AS coverage_days,
                 ceil(greatest(v.per_day * $${n + 3} - greatest(sl.stock, 0), 0)) AS buy
            FROM v JOIN stock_levels sl ON sl.product_id = v.product_id`,
    params: [...params, filters.from, filters.to, days],
    order: 'buy DESC, sold DESC, id',
  }, pagination);
}

/** Metas do mês: vendedores com venda no mês ou com meta, com o realizado. */
export async function goals(db, month, branchId) {
  const end = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).toISOString().slice(0, 10);
  const { cte, params } = facts({ from: `${month}-01`, to: end, branchId });
  const n = params.length;
  const { rows } = await db.query(
    `${cte}, done AS (SELECT seller, sum(revenue) AS revenue, count(DISTINCT sale_key) AS sales FROM f WHERE seller IS NOT NULL GROUP BY seller)
     SELECT coalesce(d.seller, g.seller) AS seller, g.amount AS goal,
            coalesce(d.revenue, 0) AS revenue, coalesce(d.sales, 0) AS sales
       FROM done d FULL JOIN (SELECT * FROM seller_goals WHERE month = $${n + 1}::date) g ON g.seller = d.seller
      ORDER BY revenue DESC, 1`,
    [...params, `${month}-01`],
  );
  return rows;
}

export async function saveGoal(db, { seller, month, amount }, userId) {
  if (amount === null) {
    await db.query('DELETE FROM seller_goals WHERE seller = $1 AND month = $2', [seller, `${month}-01`]);
    return;
  }
  await db.query(
    `INSERT INTO seller_goals (seller, month, amount, updated_by) VALUES ($1, $2, $3, $4)
     ON CONFLICT (seller, month) DO UPDATE SET amount = $3, updated_by = $4, updated_at = now()`,
    [seller, `${month}-01`, amount, userId],
  );
}

export async function plan(db, month) {
  const { rows } = await db.query(
    `SELECT p.body, p.updated_at, u.name AS updated_by FROM action_plans p JOIN users u ON u.id = p.updated_by WHERE p.month = $1`,
    [`${month}-01`],
  );
  return rows[0] ?? null;
}

export async function savePlan(db, month, body, userId) {
  await db.query(
    `INSERT INTO action_plans (month, body, updated_by) VALUES ($1, $2, $3)
     ON CONFLICT (month) DO UPDATE SET body = $2, updated_by = $3, updated_at = now()`,
    [`${month}-01`, body, userId],
  );
}
