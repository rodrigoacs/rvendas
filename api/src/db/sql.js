// Helpers de SQL compartilhados pelos repositórios. Valores sempre vão como parâmetro ($n).
// Nomes de tabela e de coluna vêm só do código (listas fixas), nunca da requisição.

// Fuso da loja: "vendas do dia 10" são as do dia 10 no horário de Brasília, não em UTC.
export const LOCAL_DAY = (column) => `(${column} AT TIME ZONE 'America/Sao_Paulo')::date`;

/**
 * Acumula condições de WHERE com parâmetros numerados automaticamente.
 *   const f = createFilters();
 *   f.add('p.category_id = ?', id);
 *   f.add('(p.name ILIKE ? OR p.sku = ?)', term, sku);
 *   db.query(`SELECT ... ${f.where}`, f.params)
 */
export function createFilters(initialParams = []) {
  const conditions = [];
  const params = [...initialParams];
  return {
    params,
    /** Adiciona um parâmetro e devolve o seu marcador ($n), para usar fora do WHERE. */
    param(value) {
      params.push(value);
      return `$${params.length}`;
    },
    add(condition, ...values) {
      let sql = condition;
      for (const value of values) {
        params.push(value);
        sql = sql.replace('?', `$${params.length}`);
      }
      conditions.push(sql);
    },
    get where() {
      return conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    },
  };
}

/**
 * Roda uma consulta paginada. `order` refere-se às colunas da consulta base.
 * Devolve { items, total }.
 */
export async function queryPage(db, { sql, params = [], order }, { limit, offset }) {
  const n = params.length;
  const { rows } = await db.query(
    `SELECT x.*, count(*) OVER () AS total__ FROM (${sql}) x ORDER BY ${order} LIMIT $${n + 1} OFFSET $${n + 2}`,
    [...params, limit, offset],
  );
  let total = rows[0]?.total__ ?? 0;
  if (!rows.length && offset > 0) {
    total = (await db.query(`SELECT count(*) AS total FROM (${sql}) x`, params)).rows[0].total;
  }
  return { items: rows.map(({ total__, ...rest }) => rest), total };
}

/** Só as chaves de `data` que estão em `columns` e não são undefined. */
function pickColumns(data, columns) {
  return Object.keys(data).filter((c) => columns.includes(c) && data[c] !== undefined);
}

/** INSERT com as colunas permitidas presentes em `data`. Devolve a linha inserida. */
export async function insert(db, table, data, columns) {
  const names = pickColumns(data, columns);
  const placeholders = names.map((_, i) => `$${i + 1}`);
  const { rows } = await db.query(
    `INSERT INTO ${table} (${names.join(', ')}) VALUES (${placeholders.join(', ')}) RETURNING *`,
    names.map((c) => data[c]),
  );
  return rows[0];
}

/**
 * UPDATE por id com as colunas permitidas presentes em `data`.
 * Devolve a linha atualizada, ou undefined se o id não existe.
 */
export async function updateById(db, table, id, data, columns) {
  const names = pickColumns(data, columns);
  if (!names.length) {
    return (await db.query(`SELECT * FROM ${table} WHERE id = $1`, [id])).rows[0];
  }
  const sets = names.map((c, i) => `${c} = $${i + 2}`);
  const { rows } = await db.query(
    `UPDATE ${table} SET ${sets.join(', ')} WHERE id = $1 RETURNING *`,
    [id, ...names.map((c) => data[c])],
  );
  return rows[0];
}
