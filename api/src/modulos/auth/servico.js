import { createHash, randomBytes } from 'node:crypto';
import { config } from '../../config.js';
import { pool } from '../../db/pool.js';
import { muitasTentativas, naoAutenticado } from '../../lib/erros.js';
import { criarLimitador } from '../../lib/limiteTentativas.js';
import { HASH_FALSO, verificarSenha } from '../../lib/senha.js';
import { criarValidador } from '../../lib/validacao.js';
import * as usuarios from '../usuarios/repositorio.js';
import * as sessoes from './repositorio.js';

export const NOME_COOKIE = 'rv_sessao';

const limitador = criarLimitador({ maximo: 5, janelaMs: 15 * 60 * 1000 });

export const hashToken = (token) => createHash('sha256').update(token).digest();

export async function entrar(corpo, { ip, userAgent }) {
  const v = criarValidador(corpo);
  const email = v.email('email', { obrigatorio: true });
  if (typeof corpo?.senha !== 'string' || !corpo.senha) v.erro('senha', 'Obrigatório');
  v.finalizar();

  const chave = `${ip}|${email}`;
  const espera = limitador.bloqueadoPor(chave);
  if (espera) throw muitasTentativas(`Muitas tentativas. Tente de novo em ${Math.ceil(espera / 60)} min.`);

  const usuario = await usuarios.buscarPorEmailComSenha(pool, email);
  // Com e-mail inexistente, compara com um hash falso: o tempo de resposta não entrega quem existe.
  const senhaOk = await verificarSenha(corpo.senha, usuario?.senha_hash ?? HASH_FALSO);
  if (!senhaOk || !usuario.ativo) {
    limitador.registrarFalha(chave);
    throw naoAutenticado('E-mail ou senha incorretos');
  }
  limitador.limpar(chave);

  const token = randomBytes(32).toString('base64url');
  const expiraEm = new Date(Date.now() + config.sessaoHoras * 3600 * 1000);
  await sessoes.criar(pool, { usuarioId: usuario.id, tokenHash: hashToken(token), ip, userAgent, expiraEm });
  const { id, nome, papel } = usuario;
  return { token, expiraEm, usuario: { id, nome, email, papel } };
}

export const sair = (sessaoId) => sessoes.apagar(pool, sessaoId);
