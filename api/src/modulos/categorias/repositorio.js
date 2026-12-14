import { atualizarPorId, inserir } from '../../db/sql.js';

export async function listar(db) {
  const { rows } = await db.query(
    `SELECT c.id, c.nome, count(p.id) FILTER (WHERE p.ativo) AS produtos
       FROM categorias c LEFT JOIN produtos p ON p.categoria_id = c.id
      GROUP BY c.id ORDER BY c.nome`,
  );
  return rows;
}

export const criar = (db, dados) => inserir(db, 'categorias', dados, ['nome']);
export const atualizar = (db, id, dados) => atualizarPorId(db, 'categorias', id, dados, ['nome']);

/** A FK de produtos impede apagar categoria em uso (vira 409 no tratador de erros). */
export async function remover(db, id) {
  return (await db.query('DELETE FROM categorias WHERE id = $1', [id])).rowCount;
}
