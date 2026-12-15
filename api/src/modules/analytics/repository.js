import { createFilters } from '../../db/sql.js';

// Vendas do período com os filtros do painel; cada consulta abaixo agrega em cima dela.
function facts({ from, to, seller, brand, productId, customerId }) {
  const f = createFilters();
  if (from) f.add('sf.sold_on >= ?', from);
  f.add('sf.sold_on <= ?', to);
  if (seller) f.add('sf.seller = ?', seller);
  if (brand) f.add('p.brand = ?', brand);
  if (productId) f.add('sf.product_id = ?', productId);
  if (customerId) f.add('sf.customer_id = ?', customerId);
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

/** Só os totais: para o período anterior, na comparação. */
export async function totals(db, filters) {
  const { cte, params } = facts(filters);
  return (await db.query(`${cte} SELECT ${TOTALS} AS totals FROM f`, params)).rows[0].totals;
}

// Lista agregada em JSON, já ordenada e cortada.
const top = (select, rest, limit) =>
  `(SELECT coalesce(json_agg(x), '[]') FROM (SELECT ${select} FROM f ${rest} LIMIT ${limit}) x)`;

/**
 * Tudo o que o painel mostra, numa consulta. `granularity` vem do service (day, month ou year),
 * nunca da requisição.
 */
export async function breakdown(db, filters, granularity) {
  const { cte, params } = facts(filters);
  const n = params.length;
  const { rows } = await db.query(
    `${cte}
     SELECT (SELECT ${TOTALS} FROM f) AS totals,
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
       (SELECT coalesce(json_agg(x), '[]') FROM (
          SELECT c.id, c.name, sum(f.revenue) AS revenue, count(DISTINCT f.sale_key) AS sales, max(f.sold_on) AS last_sale
            FROM f JOIN customers c ON c.id = f.customer_id
           GROUP BY c.id ORDER BY revenue DESC LIMIT 10) x) AS customers,
       (SELECT json_build_object('products_sold', count(*), 'products_80', count(*) FILTER (WHERE before < 0.8 * total))
          FROM (SELECT sum(sum(revenue)) OVER (ORDER BY sum(revenue) DESC, product_id ROWS UNBOUNDED PRECEDING) - sum(revenue) AS before,
                       sum(sum(revenue)) OVER () AS total
                  FROM f GROUP BY product_id) x) AS abc`,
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

/** Nomes do produto e do cliente filtrados, para o painel mostrar o filtro ativo. */
export async function filterNames(db, productId, customerId) {
  const { rows } = await db.query(
    `SELECT (SELECT concat_ws(' ', name, brand) FROM products WHERE id = $1) AS product_name,
            (SELECT name FROM customers WHERE id = $2) AS customer_name`,
    [productId, customerId],
  );
  return rows[0];
}

/** Primeiro e último dia com venda, para os atalhos de período. */
export async function bounds(db) {
  return (await db.query(
    "SELECT to_char(min(sold_on), 'YYYY-MM-DD') AS first, to_char(max(sold_on), 'YYYY-MM-DD') AS last FROM sales_facts",
  )).rows[0];
}
