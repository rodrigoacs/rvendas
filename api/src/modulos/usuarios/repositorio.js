import { atualizarPorId, consultarPagina, criarFiltros, inserir } from '../../db/sql.js';

const COLUNAS = ['nome', 'login', 'senha_hash', 'papel', 'ativo'];
const PUBLICAS = 'id, nome, login, papel, ativo, criado_em, atualizado_em';

/** Tira o hash da senha de tudo que sai do repositório para a API. */
const publico = (u) => u && Object.fromEntries(Object.entries(u).filter(([c]) => c !== 'senha_hash'));

export async function buscarPorLoginComSenha(db, login) {
  return (await db.query('SELECT * FROM usuarios WHERE login = $1', [login])).rows[0];
}

export async function buscarPorId(db, id) {
  return (await db.query(`SELECT ${PUBLICAS} FROM usuarios WHERE id = $1`, [id])).rows[0];
}

export function listar(db, { q }, paginacao) {
  const f = criarFiltros();
  if (q) f.add('(nome ILIKE ? OR login ILIKE ?)', `%${q}%`, `%${q}%`);
  return consultarPagina(db, { sql: `SELECT ${PUBLICAS} FROM usuarios ${f.where}`, params: f.params, ordem: 'nome' }, paginacao);
}

export async function criar(db, dados) {
  return publico(await inserir(db, 'usuarios', dados, COLUNAS));
}

export async function atualizar(db, id, dados) {
  return publico(await atualizarPorId(db, 'usuarios', id, dados, COLUNAS));
}
