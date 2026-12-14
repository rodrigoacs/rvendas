// Helpers de SQL compartilhados pelos repositórios. Valores sempre vão como parâmetro ($n).
// Nomes de tabela e de coluna vêm só do código (listas fixas), nunca da requisição.

/**
 * Acumula condições de WHERE com parâmetros numerados automaticamente.
 *   const f = criarFiltros();
 *   f.add('p.categoria_id = ?', id);
 *   f.add('(p.nome ILIKE ? OR p.sku = ?)', termo, sku);
 *   db.query(`SELECT ... ${f.where}`, f.params)
 */
export function criarFiltros(paramsIniciais = []) {
  const condicoes = [];
  const params = [...paramsIniciais];
  return {
    params,
    /** Adiciona um parâmetro e devolve o seu marcador ($n), para usar fora do WHERE. */
    param(valor) {
      params.push(valor);
      return `$${params.length}`;
    },
    add(condicao, ...valores) {
      let sql = condicao;
      for (const valor of valores) {
        params.push(valor);
        sql = sql.replace('?', `$${params.length}`);
      }
      condicoes.push(sql);
    },
    get where() {
      return condicoes.length ? `WHERE ${condicoes.join(' AND ')}` : '';
    },
  };
}

/**
 * Roda uma consulta paginada. `ordem` refere-se às colunas da consulta base.
 * Devolve { itens, total }.
 */
export async function consultarPagina(db, { sql, params = [], ordem }, { limite, deslocamento }) {
  const n = params.length;
  const { rows } = await db.query(
    `SELECT x.*, count(*) OVER () AS total__ FROM (${sql}) x ORDER BY ${ordem} LIMIT $${n + 1} OFFSET $${n + 2}`,
    [...params, limite, deslocamento],
  );
  let total = rows[0]?.total__ ?? 0;
  if (!rows.length && deslocamento > 0) {
    total = (await db.query(`SELECT count(*) AS total FROM (${sql}) x`, params)).rows[0].total;
  }
  return { itens: rows.map(({ total__, ...resto }) => resto), total };
}

/** Só as chaves de `dados` que estão em `colunas` e não são undefined. */
function filtrarColunas(dados, colunas) {
  return Object.keys(dados).filter((c) => colunas.includes(c) && dados[c] !== undefined);
}

/** INSERT com as colunas permitidas presentes em `dados`. Devolve a linha inserida. */
export async function inserir(db, tabela, dados, colunas) {
  const nomes = filtrarColunas(dados, colunas);
  const marcadores = nomes.map((_, i) => `$${i + 1}`);
  const { rows } = await db.query(
    `INSERT INTO ${tabela} (${nomes.join(', ')}) VALUES (${marcadores.join(', ')}) RETURNING *`,
    nomes.map((c) => dados[c]),
  );
  return rows[0];
}

/**
 * UPDATE por id com as colunas permitidas presentes em `dados`.
 * Devolve a linha atualizada, ou undefined se o id não existe.
 */
export async function atualizarPorId(db, tabela, id, dados, colunas) {
  const nomes = filtrarColunas(dados, colunas);
  if (!nomes.length) {
    return (await db.query(`SELECT * FROM ${tabela} WHERE id = $1`, [id])).rows[0];
  }
  const sets = nomes.map((c, i) => `${c} = $${i + 2}`);
  const { rows } = await db.query(
    `UPDATE ${tabela} SET ${sets.join(', ')} WHERE id = $1 RETURNING *`,
    [id, ...nomes.map((c) => dados[c])],
  );
  return rows[0];
}
