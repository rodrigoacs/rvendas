import { pool } from '../db/pool.js';
import { parseCookies } from '../lib/cookies.js';
import { unauthenticated } from '../lib/errors.js';
import { findValid } from '../modules/auth/repository.js';
import { COOKIE_NAME, hashToken } from '../modules/auth/service.js';

/** Exige sessão válida e põe o usuário em req.user e a sessão em req.sessionId. */
export async function authenticate(req, _res, next) {
  const token = parseCookies(req.headers.cookie)[COOKIE_NAME];
  const session = token && (await findValid(pool, hashToken(token)));
  if (!session) throw unauthenticated();
  const { session_id, ...user } = session;
  req.user = user;
  req.sessionId = session_id;
  next();
}
