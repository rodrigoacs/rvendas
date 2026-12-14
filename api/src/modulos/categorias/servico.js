import { pool } from '../../db/pool.js';
import { naoEncontrado } from '../../lib/erros.js';
import { criarValidador } from '../../lib/validacao.js';
import * as repo from './repositorio.js';

function validar(corpo) {
  const v = criarValidador(corpo);
  v.texto('nome', { obrigatorio: true, max: 80 });
  return v.finalizar();
}

export const listar = () => repo.listar(pool);
export const criar = (corpo) => repo.criar(pool, validar(corpo));

export async function atualizar(id, corpo) {
  const categoria = await repo.atualizar(pool, id, validar(corpo));
  if (!categoria) throw naoEncontrado('Categoria não encontrada');
  return categoria;
}

export async function remover(id) {
  if (!(await repo.remover(pool, id))) throw naoEncontrado('Categoria não encontrada');
}
