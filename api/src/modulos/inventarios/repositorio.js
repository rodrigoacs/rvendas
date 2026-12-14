import { consultarPagina, criarFiltros } from '../../db/sql.js';

export function listar(db, { status }, paginacao) {
  const f = criarFiltros();
  if (status) f.add('i.status = ?', status);
  return consultarPagina(
    db,
    {
      sql: `SELECT i.*, u.nome AS aberto_por_nome,
                   (SELECT count(*) FROM inventario_itens x WHERE x.inventario_id = i.id) AS itens
              FROM inventarios i JOIN usuarios u ON u.id = i.aberto_por
            ${f.where}`,
      params: f.params,
      ordem: 'aberto_em DESC',
    },
    paginacao,
  );
}

export async function buscar(db, id, { travar } = {}) {
  const lock = { atualizar: 'FOR UPDATE', ler: 'FOR SHARE' }[travar] ?? '';
  return (await db.query(`SELECT * FROM inventarios WHERE id = $1 ${lock}`, [id])).rows[0];
}

export async function buscarAberto(db) {
  return (await db.query(`SELECT * FROM inventarios WHERE status = 'aberto'`)).rows[0];
}

export async function abrir(db, { descricao, usuarioId }) {
  const { rows } = await db.query('INSERT INTO inventarios (descricao, aberto_por) VALUES ($1, $2) RETURNING *', [descricao, usuarioId]);
  return rows[0];
}

/** Recontar sobrescreve a contagem anterior do produto. */
export async function contar(db, { inventarioId, produtoId, quantidade, setor, usuarioId }) {
  const { rows } = await db.query(
    `INSERT INTO inventario_itens (inventario_id, produto_id, quantidade, setor, usuario_id)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (inventario_id, produto_id) DO UPDATE
       SET quantidade = EXCLUDED.quantidade, setor = EXCLUDED.setor,
           usuario_id = EXCLUDED.usuario_id, contado_em = now()
     RETURNING *`,
    [inventarioId, produtoId, quantidade, setor, usuarioId],
  );
  return rows[0];
}

/** Itens contados com o saldo atual e a diferença (calculada no banco, sem erro de ponto flutuante). */
export async function previa(db, inventarioId) {
  const { rows } = await db.query(
    `SELECT it.produto_id, p.sku, p.ean, p.nome, p.unidade, it.setor, it.contado_em, u.nome AS contado_por,
            it.quantidade AS contado, s.saldo AS saldo_atual, it.quantidade - s.saldo AS diferenca
       FROM inventario_itens it
       JOIN produtos p ON p.id = it.produto_id
       JOIN estoque_saldos s ON s.produto_id = it.produto_id
       JOIN usuarios u ON u.id = it.usuario_id
      WHERE it.inventario_id = $1
      ORDER BY it.contado_em DESC`,
    [inventarioId],
  );
  return rows;
}

export async function produtosContados(db, inventarioId) {
  const { rows } = await db.query('SELECT produto_id FROM inventario_itens WHERE inventario_id = $1', [inventarioId]);
  return rows.map((r) => Number(r.produto_id));
}

export async function encerrar(db, id, status, usuarioId) {
  const [por, em] = status === 'fechado' ? ['fechado_por', 'fechado_em'] : ['cancelado_por', 'cancelado_em'];
  const { rows } = await db.query(`UPDATE inventarios SET status = $2, ${por} = $3, ${em} = now() WHERE id = $1 RETURNING *`, [id, status, usuarioId]);
  return rows[0];
}
