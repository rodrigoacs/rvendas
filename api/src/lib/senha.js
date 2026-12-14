import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(scrypt);

// Parâmetros gravados junto com o hash: dá para endurecer no futuro sem invalidar senhas antigas.
const PADRAO = { N: 2 ** 15, r: 8, p: 1 };
const TAMANHO = 64;
const memoria = ({ N, r }) => 128 * N * r * 2;

/** Formato: scrypt$N$r$p$sal$hash (sal e hash em base64url). */
export async function gerarHashSenha(senha) {
  const sal = randomBytes(16);
  const hash = await scryptAsync(senha, sal, TAMANHO, { ...PADRAO, maxmem: memoria(PADRAO) });
  const { N, r, p } = PADRAO;
  return ['scrypt', N, r, p, sal.toString('base64url'), hash.toString('base64url')].join('$');
}

export async function verificarSenha(senha, armazenado) {
  const partes = String(armazenado ?? '').split('$');
  if (partes.length !== 6 || partes[0] !== 'scrypt') return false;
  const [, N, r, p, sal, hash] = partes;
  const params = { N: Number(N), r: Number(r), p: Number(p) };
  const esperado = Buffer.from(hash, 'base64url');
  const calculado = await scryptAsync(senha, Buffer.from(sal, 'base64url'), esperado.length, {
    ...params,
    maxmem: memoria(params),
  });
  return timingSafeEqual(calculado, esperado);
}

// Hash de uma senha qualquer, para gastar o mesmo tempo quando o e-mail não existe e não
// revelar pelo tempo de resposta quais e-mails estão cadastrados.
export const HASH_FALSO = await gerarHashSenha(randomBytes(16).toString('hex'));
