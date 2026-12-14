import { consultarPagina, criarFiltros } from '../../db/sql.js';

/**
 * Trava as linhas dos produtos (FOR UPDATE, em ordem de id para duas transações com os mesmos
 * produtos não se travarem uma à outra) e devolve um Map id → { id, sku, nome, saldo }.
 * Usar dentro de emTransacao, antes de conferir saldo e lançar movimentação.
 */
export async function travarComSaldo(db, ids) {
  const { rows } = await db.query(
    `SELECT p.id, p.sku, p.nome, s.saldo
       FROM produtos p JOIN estoque_saldos s ON s.produto_id = p.id
      WHERE p.id = ANY($1::bigint[])
      ORDER BY p.id
        FOR UPDATE OF p`,
    [ids],
  );
  return new Map(rows.map((r) => [Number(r.id), r]));
}

export async function inserirMovimentacao(db, m) {
  const { rows } = await db.query(
    `INSERT INTO movimentacoes_estoque
       (produto_id, tipo, quantidade, motivo, forcado, usuario_id, pedido_id, inventario_id, importacao_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING *`,
    [m.produto_id, m.tipo, m.quantidade, m.motivo ?? null, m.forcado ?? false, m.usuario_id,
      m.pedido_id ?? null, m.inventario_id ?? null, m.importacao_id ?? null],
  );
  return rows[0];
}

export function listarMovimentacoes(db, { produto_id, pedido_id }, paginacao) {
  const f = criarFiltros();
  if (produto_id) f.add('m.produto_id = ?', produto_id);
  if (pedido_id) f.add('m.pedido_id = ?', pedido_id);
  return consultarPagina(
    db,
    {
      sql: `SELECT m.*, p.sku, p.nome AS produto, u.nome AS usuario
              FROM movimentacoes_estoque m
              JOIN produtos p ON p.id = m.produto_id
              JOIN usuarios u ON u.id = m.usuario_id
            ${f.where}`,
      params: f.params,
      ordem: 'criado_em DESC, id DESC',
    },
    paginacao,
  );
}
