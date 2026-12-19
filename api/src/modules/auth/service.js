import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { config } from '../../config.js';
import { pool } from '../../db/pool.js';
import { tooManyAttempts, unauthenticated } from '../../lib/errors.js';
import { DUMMY_HASH, verifyPassword } from '../../lib/password.js';
import { createLimiter } from '../../lib/rateLimit.js';
import { createValidator } from '../../lib/validation.js';
import * as users from '../users/repository.js';
import * as sessions from './repository.js';

export const COOKIE_NAME = 'rv_session';

const limiter = createLimiter({ max: 5, windowMs: 15 * 60 * 1000 });

export const hashToken = (token) => createHash('sha256').update(token).digest();

export async function login(body, { ip, userAgent }) {
  const v = createValidator(body);
  const loginName = v.text('login', { required: true, lowercase: true, max: 40 });
  if (typeof body?.password !== 'string' || !body.password) v.error('password', 'Obrigatório');
  v.finish();

  const key = `${ip}|${loginName}`;
  const wait = limiter.blockedFor(key);
  if (wait) throw tooManyAttempts(`Muitas tentativas. Tente de novo em ${Math.ceil(wait / 60)} min.`);

  const user = await users.findByLoginWithPassword(pool, loginName);
  // Com login inexistente, compara com um hash falso: o tempo de resposta não entrega quem existe.
  const passwordOk = await verifyPassword(body.password, user?.password_hash ?? DUMMY_HASH);
  if (!passwordOk || !user.active) {
    limiter.recordFailure(key);
    throw unauthenticated('Usuário ou senha incorretos');
  }
  limiter.clear(key);

  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + config.sessionHours * 3600 * 1000);
  await sessions.create(pool, { userId: user.id, tokenHash: hashToken(token), ip, userAgent, expiresAt });
  const { id, name, role, permissions, branch_id, branch_name } = user;
  return { token, expiresAt, rememberKey: rememberKey(user), user: { id, name, login: loginName, role, permissions, branch_id, branch_name } };
}

// Chave de "usuário lembrado neste aparelho" (tela de Entrar). Sai do hash da senha, que já tem sal
// aleatório: ninguém de fora monta a chave, e ela deixa de valer sozinha quando a senha muda.
const rememberKey = (user) => createHash('sha256').update(`${user.id}:${user.password_hash}`).digest('base64url');

/** Dos usuários lembrados no aparelho ([{ login, key }]), devolve os logins que ainda valem. */
export async function checkRemembered(body) {
  const list = Array.isArray(body?.users) ? body.users.slice(0, 6) : [];
  const valid = [];
  for (const { login, key } of list) {
    if (typeof login !== 'string' || typeof key !== 'string') continue;
    const user = await users.findByLoginWithPassword(pool, login.trim().toLowerCase());
    const expected = Buffer.from(user ? rememberKey(user) : '');
    const given = Buffer.from(key);
    if (user?.active && expected.length === given.length && timingSafeEqual(expected, given)) valid.push(user.login);
  }
  return { valid };
}

export const logout = (sessionId) => sessions.remove(pool, sessionId);
