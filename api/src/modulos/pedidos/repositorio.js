import { consultarPagina, criarFiltros } from '../../db/sql.js';

// Fuso da loja: "vendas do dia 10" são as do dia 10 no horário de Brasília, não em UTC.
const DIA_LOCAL = (coluna) => `(${coluna} AT TIME ZONE 'America/Sao_Paulo')::date`;

export function listar(db, { status, cliente_id, usuario_id, de, ate, numero }, paginacao) {
  const f = criarFiltros();
  if (status) f.add('pe.status = ?', status);
  if (cliente_id) f.add('pe.cliente_id = ?', cliente_id);
  if (usuario_id) f.add('pe.usuario_id = ?', usuario_id);
  if (numero) f.add('pe.numero = ?', numero);
  if (de) f.add(`${DIA_LOCAL('pe.criado_em')} >= ?`, de);
  if (ate) f.add(`${DIA_LOCAL('pe.criado_em')} <= ?`, ate);
  return consultarPagina(
    db,
    {
      sql: `SELECT pe.id, pe.numero, pe.status, pe.total, pe.criado_em, pe.finalizado_em,
                   c.nome AS cliente, u.nome AS vendedor,
                   (SELECT count(*) FROM pedido_itens i WHERE i.pedido_id = pe.id) AS itens
              FROM pedidos pe
              LEFT JOIN clientes c ON c.id = pe.cliente_id
              JOIN usuarios u ON u.id = pe.usuario_id
            ${f.where}`,
      params: f.params,
      ordem: 'criado_em DESC',
    },
    paginacao,
  );
}

export async function buscar(db, id, { travar } = {}) {
  const { rows } = await db.query(
    `SELECT pe.*, u.nome AS vendedor, cp.nome AS cancelado_por_nome
       FROM pedidos pe
       JOIN usuarios u ON u.id = pe.usuario_id
       LEFT JOIN usuarios cp ON cp.id = pe.cancelado_por
      WHERE pe.id = $1 ${travar ? 'FOR UPDATE OF pe' : ''}`,
    [id],
  );
  return rows[0];
}

/** Dados do cliente que a venda e a notinha mostram, com o endereço principal. */
export async function clienteDoPedido(db, clienteId) {
  if (!clienteId) return null;
  const { rows } = await db.query(
    `SELECT c.id, c.tipo, c.nome, c.documento, c.telefone, c.celular,
            to_jsonb(e) - 'cliente_id' - 'criado_em' - 'atualizado_em' AS endereco
       FROM clientes c
       LEFT JOIN clientes_enderecos e ON e.cliente_id = c.id AND e.principal
      WHERE c.id = $1`,
    [clienteId],
  );
  return rows[0];
}

export async function itens(db, pedidoId) {
  const { rows } = await db.query(
    `SELECT i.*, p.sku, p.ean, p.nome, p.unidade
       FROM pedido_itens i JOIN produtos p ON p.id = i.produto_id
      WHERE i.pedido_id = $1 ORDER BY i.id`,
    [pedidoId],
  );
  return rows;
}

export async function pagamentos(db, pedidoId) {
  const { rows } = await db.query(
    `SELECT pp.*, f.nome AS forma_nome
       FROM pedido_pagamentos pp JOIN formas_pagamento f ON f.codigo = pp.forma
      WHERE pp.pedido_id = $1 ORDER BY pp.id`,
    [pedidoId],
  );
  return rows;
}

export async function margemDosItens(db, pedidoId) {
  return (await db.query('SELECT * FROM pedido_itens_margem WHERE pedido_id = $1 ORDER BY item_id', [pedidoId])).rows;
}

export async function criar(db, { usuarioId, clienteId, observacoes }) {
  const { rows } = await db.query(
    'INSERT INTO pedidos (usuario_id, cliente_id, observacoes) VALUES ($1, $2, $3) RETURNING id',
    [usuarioId, clienteId, observacoes],
  );
  return rows[0].id;
}

export async function atualizarCabecalho(db, id, dados) {
  const nomes = Object.keys(dados).filter((c) => ['cliente_id', 'observacoes'].includes(c));
  if (!nomes.length) return;
  await db.query(`UPDATE pedidos SET ${nomes.map((c, i) => `${c} = $${i + 2}`).join(', ')} WHERE id = $1`, [id, ...nomes.map((c) => dados[c])]);
}

export async function salvarTotais(db, id, { subtotal, desconto, total }) {
  await db.query('UPDATE pedidos SET subtotal = $2, desconto = $3, total = $4 WHERE id = $1', [id, subtotal, desconto, total]);
}

export async function inserirItem(db, { pedidoId, produto, quantidade, desconto }) {
  await db.query(
    `INSERT INTO pedido_itens (pedido_id, produto_id, quantidade, preco_unitario, custo_unitario, desconto, total)
     VALUES ($1, $2, $3, $4, $5, $6, 0)`,
    [pedidoId, produto.id, quantidade, produto.preco, produto.custo, desconto],
  );
}

export async function atualizarItem(db, itemId, { quantidade, desconto, total, desconto_rateado }) {
  await db.query(
    `UPDATE pedido_itens
        SET quantidade = coalesce($2, quantidade), desconto = coalesce($3, desconto),
            total = coalesce($4, total), desconto_rateado = coalesce($5, desconto_rateado)
      WHERE id = $1`,
    [itemId, quantidade, desconto, total, desconto_rateado],
  );
}

export async function removerItem(db, itemId) {
  await db.query('DELETE FROM pedido_itens WHERE id = $1', [itemId]);
}

export async function inserirPagamento(db, pedidoId, p) {
  await db.query(
    `INSERT INTO pedido_pagamentos (pedido_id, forma, valor, taxa_percentual, valor_recebido, troco)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [pedidoId, p.forma, p.valor, p.taxa_percentual, p.valor_recebido ?? null, p.troco ?? null],
  );
}

export async function finalizar(db, id, { forcado, motivo }) {
  await db.query(
    `UPDATE pedidos SET status = 'finalizado', finalizado_em = now(), forcado = $2, motivo_forcado = $3 WHERE id = $1`,
    [id, forcado, motivo],
  );
}

export async function cancelar(db, id, { usuarioId, motivo }) {
  await db.query(
    `UPDATE pedidos SET status = 'cancelado', cancelado_em = now(), cancelado_por = $2, motivo_cancelamento = $3 WHERE id = $1`,
    [id, usuarioId, motivo],
  );
}

/** Pedidos finalizados no período (datas locais, inclusivas), com a margem somada de cada um. */
export async function margemPorPedido(db, de, ate) {
  const { rows } = await db.query(
    `SELECT pe.id, pe.numero, pe.finalizado_em, c.nome AS cliente, u.nome AS vendedor,
            sum(m.receita) AS receita, sum(m.custo) AS custo, sum(m.taxa) AS taxa, sum(m.margem) AS margem,
            bool_or(m.sem_custo) AS sem_custo
       FROM pedidos pe
       JOIN pedido_itens_margem m ON m.pedido_id = pe.id
       LEFT JOIN clientes c ON c.id = pe.cliente_id
       JOIN usuarios u ON u.id = pe.usuario_id
      WHERE pe.status = 'finalizado' AND ${DIA_LOCAL('pe.finalizado_em')} BETWEEN $1 AND $2
      GROUP BY pe.id, c.nome, u.nome
      ORDER BY pe.finalizado_em`,
    [de, ate],
  );
  return rows;
}
