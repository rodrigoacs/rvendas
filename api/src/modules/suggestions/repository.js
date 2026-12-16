// Tabela e coluna de cada campo com sugestões. Os nomes vêm só desta lista, nunca da requisição.
export const SOURCES = {
  brand: ['products', 'brand', 'active'],
  unit: ['products', 'unit', 'active'],
  city: ['customer_addresses', 'city', 'true'],
  district: ['customer_addresses', 'district', 'true'],
};

/** Valores já cadastrados num campo, os mais usados primeiro. */
export async function list(db, field) {
  const [table, column, filter] = SOURCES[field];
  const { rows } = await db.query(
    `SELECT btrim(${column}) AS value
       FROM ${table}
      WHERE ${filter} AND btrim(coalesce(${column}, '')) <> ''
      GROUP BY 1
      ORDER BY count(*) DESC, 1
      LIMIT $1`,
    // shortcut: a lista vai inteira para o navegador filtrar (hoje ~600 marcas); passando de 2000, filtrar no servidor.
    [2000],
  );
  return rows.map((r) => r.value);
}
