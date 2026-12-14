import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(scrypt);

// Parâmetros gravados junto com o hash: dá para endurecer no futuro sem invalidar senhas antigas.
const DEFAULTS = { N: 2 ** 15, r: 8, p: 1 };
const KEY_LENGTH = 64;
const memory = ({ N, r }) => 128 * N * r * 2;

/** Formato: scrypt$N$r$p$sal$hash (sal e hash em base64url). */
export async function hashPassword(password) {
  const salt = randomBytes(16);
  const hash = await scryptAsync(password, salt, KEY_LENGTH, { ...DEFAULTS, maxmem: memory(DEFAULTS) });
  const { N, r, p } = DEFAULTS;
  return ['scrypt', N, r, p, salt.toString('base64url'), hash.toString('base64url')].join('$');
}

export async function verifyPassword(password, stored) {
  const parts = String(stored ?? '').split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const [, N, r, p, salt, hash] = parts;
  const params = { N: Number(N), r: Number(r), p: Number(p) };
  const expected = Buffer.from(hash, 'base64url');
  const actual = await scryptAsync(password, Buffer.from(salt, 'base64url'), expected.length, {
    ...params,
    maxmem: memory(params),
  });
  return timingSafeEqual(actual, expected);
}

// Hash de uma senha qualquer, para gastar o mesmo tempo quando o login não existe e não
// revelar pelo tempo de resposta quais logins estão cadastrados.
export const DUMMY_HASH = await hashPassword(randomBytes(16).toString('hex'));
