import { pool } from '../db/pool.js';
import { lerCookies } from '../lib/cookies.js';
import { naoAutenticado } from '../lib/erros.js';
import { buscarValida } from '../modulos/auth/repositorio.js';
import { NOME_COOKIE, hashToken } from '../modulos/auth/servico.js';

/** Exige sessão válida e põe o usuário em req.usuario e a sessão em req.sessaoId. */
export async function autenticar(req, _res, next) {
  const token = lerCookies(req.headers.cookie)[NOME_COOKIE];
  const sessao = token && (await buscarValida(pool, hashToken(token)));
  if (!sessao) throw naoAutenticado();
  const { sessao_id, ...usuario } = sessao;
  req.usuario = usuario;
  req.sessaoId = sessao_id;
  next();
}
