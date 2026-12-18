export async function create(db, { userId, tokenHash, ip, userAgent, expiresAt }) {
  await db.query(
    'INSERT INTO sessions (user_id, token_hash, ip, user_agent, expires_at) VALUES ($1, $2, $3, $4, $5)',
    [userId, tokenHash, ip, userAgent, expiresAt],
  );
}

/** Sessão não expirada de um usuário ativo, com os dados do usuário. */
export async function findValid(db, tokenHash) {
  const { rows } = await db.query(
    `SELECT s.id AS session_id, u.id, u.name, u.login, u.role, u.permissions, u.branch_id, b.name AS branch_name
       FROM sessions s JOIN users u ON u.id = s.user_id JOIN branches b ON b.id = u.branch_id
      WHERE s.token_hash = $1 AND s.expires_at > now() AND u.active`,
    [tokenHash],
  );
  return rows[0];
}

export async function remove(db, sessionId) {
  await db.query('DELETE FROM sessions WHERE id = $1', [sessionId]);
}

/** Derruba as sessões de um usuário, menos a sessão `except` (a de quem está fazendo a mudança). */
export async function removeForUser(db, userId, except = null) {
  await db.query('DELETE FROM sessions WHERE user_id = $1 AND id IS DISTINCT FROM $2', [userId, except]);
}

export async function deleteExpired(db) {
  return (await db.query('DELETE FROM sessions WHERE expires_at <= now()')).rowCount;
}
