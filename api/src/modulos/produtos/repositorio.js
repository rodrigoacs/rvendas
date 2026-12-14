import { atualizarPorId, consultarPagina, criarFiltros, inserir } from '../../db/sql.js';

export const COLUNAS = [
  'sku', 'ean', 'legado_codigo', 'nome', 'descricao', 'marca', 'categoria_id', 'unidade', 'ncm',
  'preco', 'custo', 'peso_kg', 'altura_cm', 'largura_cm', 'comprimento_cm',
  'estoque_reserva_balcao', 'vender_online', 'ativo',
];

// shortcut: a view estoque_saldos soma as movimentações de todos os produtos a cada consulta;
// basta para o catálogo de uma loja (milhares de itens). Se ficar lento, troque por uma tabela de saldos.
const selecionar = (extras = '') => `
  SELECT p.*, c.nome AS categoria, s.saldo, s.disponivel_online${extras},
         (p.peso_kg IS NULL OR p.altura_cm IS NULL OR p.largura_cm IS NULL OR p.comprimento_cm IS NULL)
           AS falta_dado_envio
    FROM produtos p
    LEFT JOIN categorias c ON c.id = p.categoria_id
    JOIN estoque_saldos s ON s.produto_id = p.id`;

export async function buscarPorId(db, id) {
  return (await db.query(`${selecionar()} WHERE p.id = $1`, [id])).rows[0];
}

/** Busca exata por EAN ou SKU, entre os ativos. Se um bater no EAN e outro no SKU, vale o EAN. */
export async function buscarPorCodigo(db, codigo) {
  const { rows } = await db.query(
    `${selecionar()} WHERE (p.ean = $1 OR p.sku = $1) AND p.ativo ORDER BY (p.ean = $1) DESC LIMIT 1`,
    [codigo],
  );
  return rows[0];
}

/**
 * Filtros: q (nome sem acento, por trecho ou parecido; SKU pelo começo; EAN exato), categoria_id,
 * vender_online, sem_dados_envio, ativo (padrão: só ativos), abaixo_de (saldo menor que).
 */
export function listar(db, filtros, paginacao) {
  const f = criarFiltros();
  let similaridade = ', 0 AS similaridade';
  if (filtros.q) {
    const q = f.param(filtros.q);
    similaridade = `, word_similarity(normalizar_busca(${q}), normalizar_busca(p.nome)) AS similaridade`;
    f.add(`(normalizar_busca(p.nome) LIKE '%' || normalizar_busca(${q}) || '%'
            OR normalizar_busca(${q}) <% normalizar_busca(p.nome)
            OR p.sku ILIKE ${q} || '%' OR p.ean = ${q})`);
  }
  if (filtros.categoria_id) f.add('p.categoria_id = ?', filtros.categoria_id);
  if (filtros.vender_online !== undefined) f.add('p.vender_online = ?', filtros.vender_online === 'true');
  if (filtros.sem_dados_envio === 'true') {
    f.add('(p.peso_kg IS NULL OR p.altura_cm IS NULL OR p.largura_cm IS NULL OR p.comprimento_cm IS NULL)');
  }
  f.add('p.ativo = ?', filtros.ativo !== 'false');
  if (filtros.abaixo_de !== undefined) f.add('s.saldo < ?', filtros.abaixo_de);
  return consultarPagina(
    db,
    { sql: `${selecionar(similaridade)} ${f.where}`, params: f.params, ordem: 'similaridade DESC, nome' },
    paginacao,
  );
}

export const criar = (db, dados) => inserir(db, 'produtos', dados, COLUNAS);
export const atualizar = (db, id, dados) => atualizarPorId(db, 'produtos', id, dados, COLUNAS);
