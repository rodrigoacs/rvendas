import { consultarPagina } from '../../db/sql.js';

export async function criar(db, cab) {
  const { rows } = await db.query(
    `INSERT INTO importacoes (origem, arquivo_nome, codificacao, separador, inventario_id, total_linhas,
                              linhas_ok, linhas_erro, linhas_ignoradas, usuario_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id`,
    [cab.origem, cab.arquivo_nome, cab.codificacao, cab.separador, cab.inventario_id, cab.total_linhas,
      cab.linhas_ok, cab.linhas_erro, cab.linhas_ignoradas, cab.usuario_id],
  );
  return rows[0].id;
}

/** Um INSERT só para o arquivo inteiro. */
export async function inserirLinhas(db, importacaoId, linhas) {
  await db.query(
    `INSERT INTO importacao_linhas (importacao_id, numero, status, dados_originais, dados, erros)
     SELECT $1, * FROM unnest($2::int[], $3::text[], $4::jsonb[], $5::jsonb[], $6::jsonb[])`,
    [
      importacaoId,
      linhas.map((l) => l.numero),
      linhas.map((l) => l.status),
      linhas.map((l) => JSON.stringify(l.dados_originais)),
      linhas.map((l) => (l.dados ? JSON.stringify(l.dados) : null)),
      linhas.map((l) => (l.erros ? JSON.stringify(l.erros) : null)),
    ],
  );
}

export async function buscar(db, id, { travar } = {}) {
  const { rows } = await db.query(
    `SELECT i.*, u.nome AS usuario, a.nome AS aplicado_por_nome
       FROM importacoes i JOIN usuarios u ON u.id = i.usuario_id LEFT JOIN usuarios a ON a.id = i.aplicado_por
      WHERE i.id = $1 ${travar ? 'FOR UPDATE OF i' : ''}`,
    [id],
  );
  return rows[0];
}

export function listar(db, paginacao) {
  return consultarPagina(
    db,
    { sql: 'SELECT i.*, u.nome AS usuario FROM importacoes i JOIN usuarios u ON u.id = i.usuario_id', ordem: 'criado_em DESC' },
    paginacao,
  );
}

export async function linhas(db, importacaoId, status, limite = null) {
  const { rows } = await db.query(
    'SELECT numero, status, dados_originais, dados, erros FROM importacao_linhas WHERE importacao_id = $1 AND status = $2 ORDER BY numero LIMIT $3',
    [importacaoId, status, limite],
  );
  return rows;
}

export async function primeiraLinha(db, importacaoId) {
  return (await db.query('SELECT dados_originais FROM importacao_linhas WHERE importacao_id = $1 ORDER BY numero LIMIT 1', [importacaoId])).rows[0];
}

export async function marcarAplicada(db, id, usuarioId) {
  await db.query(`UPDATE importacoes SET status = 'aplicada', aplicado_por = $2, aplicado_em = now() WHERE id = $1`, [id, usuarioId]);
}

export async function categoriaPorNome(db, nome) {
  const { rows } = await db.query(
    `WITH achada AS (SELECT id FROM categorias WHERE normalizar_busca(nome) = normalizar_busca($1)),
          nova AS (INSERT INTO categorias (nome) SELECT $1 WHERE NOT EXISTS (SELECT 1 FROM achada) RETURNING id)
     SELECT id FROM achada UNION ALL SELECT id FROM nova`,
    [nome],
  );
  return rows[0].id;
}

/** Para casar linha do arquivo com cadastro existente. */
export async function chavesDeProdutos(db) {
  return (await db.query('SELECT id, sku, ean, legado_codigo, ativo FROM produtos')).rows;
}

export async function chavesDeClientes(db) {
  return (await db.query('SELECT id, tipo, documento, legado_codigo, anonimizado_em FROM clientes')).rows;
}
