import { atualizarPorId, consultarPagina, criarFiltros, inserir } from '../../db/sql.js';

export const COLUNAS = [
  'tipo', 'documento', 'nome', 'nome_fantasia', 'inscricao_estadual', 'email', 'telefone', 'celular',
  'observacoes', 'aceita_marketing', 'aceita_marketing_em', 'legado_codigo', 'ativo',
];
export const COLUNAS_ENDERECO = [
  'cliente_id', 'principal', 'cep', 'logradouro', 'numero', 'complemento', 'bairro', 'cidade', 'uf', 'codigo_ibge', 'referencia',
];

/** Filtros: q (nome sem acento, e-mail, ou dígitos de documento/telefone) e ativo (padrão: só ativos). */
export function listar(db, { q, ativo }, paginacao) {
  const f = criarFiltros();
  let similaridade = ', 0 AS similaridade';
  if (q) {
    const termo = f.param(q);
    const digitos = f.param(q.replace(/[\s.\-/()]/g, '').toUpperCase());
    similaridade = `, word_similarity(normalizar_busca(${termo}), normalizar_busca(nome)) AS similaridade`;
    f.add(`(normalizar_busca(nome) LIKE '%' || normalizar_busca(${termo}) || '%'
            OR normalizar_busca(${termo}) <% normalizar_busca(nome)
            OR email ILIKE ${termo} || '%'
            OR (${digitos} ~ '^[0-9A-Z]{3,}$' AND (documento LIKE ${digitos} || '%'
                OR telefone LIKE '%' || ${digitos} || '%' OR celular LIKE '%' || ${digitos} || '%')))`);
  }
  f.add('ativo = ?', ativo !== 'false');
  return consultarPagina(
    db,
    { sql: `SELECT id, tipo, documento, nome, nome_fantasia, email, telefone, celular, ativo${similaridade} FROM clientes ${f.where}`, params: f.params, ordem: 'similaridade DESC, nome' },
    paginacao,
  );
}

export async function buscar(db, id, { travar } = {}) {
  return (await db.query(`SELECT * FROM clientes WHERE id = $1 ${travar ? 'FOR UPDATE' : ''}`, [id])).rows[0];
}

export async function buscarPorDocumento(db, documento) {
  return (await db.query('SELECT id, nome FROM clientes WHERE documento = $1', [documento])).rows[0];
}

export const criar = (db, dados) => inserir(db, 'clientes', dados, COLUNAS);
export const atualizar = (db, id, dados) => atualizarPorId(db, 'clientes', id, dados, COLUNAS);

export async function enderecos(db, clienteId) {
  const { rows } = await db.query('SELECT * FROM clientes_enderecos WHERE cliente_id = $1 ORDER BY principal DESC, id', [clienteId]);
  return rows;
}

export async function buscarEndereco(db, clienteId, id) {
  return (await db.query('SELECT * FROM clientes_enderecos WHERE cliente_id = $1 AND id = $2', [clienteId, id])).rows[0];
}

export const criarEndereco = (db, dados) => inserir(db, 'clientes_enderecos', dados, COLUNAS_ENDERECO);
export const atualizarEndereco = (db, id, dados) => atualizarPorId(db, 'clientes_enderecos', id, dados, COLUNAS_ENDERECO);

export async function removerEndereco(db, id) {
  await db.query('DELETE FROM clientes_enderecos WHERE id = $1', [id]);
}

/** O índice único só deixa um principal: desmarca os outros antes de marcar um. */
export async function desmarcarPrincipal(db, clienteId) {
  await db.query('UPDATE clientes_enderecos SET principal = false WHERE cliente_id = $1 AND principal', [clienteId]);
}

/** Se o cliente ficou sem endereço principal, o mais antigo vira o principal. */
export async function garantirPrincipal(db, clienteId) {
  await db.query(
    `UPDATE clientes_enderecos SET principal = true
      WHERE id = (SELECT id FROM clientes_enderecos WHERE cliente_id = $1 ORDER BY id LIMIT 1)
        AND NOT EXISTS (SELECT 1 FROM clientes_enderecos WHERE cliente_id = $1 AND principal)`,
    [clienteId],
  );
}

export async function pedidos(db, clienteId, { limite = null, comItens = false } = {}) {
  const itens = comItens
    ? `, (SELECT json_agg(json_build_object('produto', p.nome, 'sku', p.sku, 'quantidade', i.quantidade,
                 'preco_unitario', i.preco_unitario, 'desconto', i.desconto, 'total', i.total) ORDER BY i.id)
            FROM pedido_itens i JOIN produtos p ON p.id = i.produto_id WHERE i.pedido_id = pe.id) AS itens`
    : '';
  const { rows } = await db.query(
    `SELECT pe.id, pe.numero, pe.status, pe.total, pe.criado_em, pe.finalizado_em${itens}
       FROM pedidos pe WHERE pe.cliente_id = $1 ORDER BY pe.criado_em DESC LIMIT $2`,
    [clienteId, limite],
  );
  return rows;
}

export async function anonimizar(db, id) {
  await db.query('DELETE FROM clientes_enderecos WHERE cliente_id = $1', [id]);
  const { rows } = await db.query(
    `UPDATE clientes
        SET nome = 'Cliente anonimizado #' || id, documento = NULL, nome_fantasia = NULL,
            inscricao_estadual = NULL, email = NULL, telefone = NULL, celular = NULL, observacoes = NULL,
            aceita_marketing = false, aceita_marketing_em = NULL, legado_codigo = NULL,
            ativo = false, anonimizado_em = now()
      WHERE id = $1 RETURNING *`,
    [id],
  );
  return rows[0];
}
