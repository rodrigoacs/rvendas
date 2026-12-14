export async function criar(db, { usuarioId, tokenHash, ip, userAgent, expiraEm }) {
  await db.query(
    'INSERT INTO sessoes (usuario_id, token_hash, ip, user_agent, expira_em) VALUES ($1, $2, $3, $4, $5)',
    [usuarioId, tokenHash, ip, userAgent, expiraEm],
  );
}

/** Sessão não expirada de um usuário ativo, com os dados do usuário. */
export async function buscarValida(db, tokenHash) {
  const { rows } = await db.query(
    `SELECT s.id AS sessao_id, u.id, u.nome, u.email, u.papel
       FROM sessoes s JOIN usuarios u ON u.id = s.usuario_id
      WHERE s.token_hash = $1 AND s.expira_em > now() AND u.ativo`,
    [tokenHash],
  );
  return rows[0];
}

export async function apagar(db, sessaoId) {
  await db.query('DELETE FROM sessoes WHERE id = $1', [sessaoId]);
}

/** Derruba as sessões de um usuário, menos a sessão `exceto` (a de quem está fazendo a mudança). */
export async function apagarDoUsuario(db, usuarioId, exceto = null) {
  await db.query('DELETE FROM sessoes WHERE usuario_id = $1 AND id IS DISTINCT FROM $2', [usuarioId, exceto]);
}

export async function apagarExpiradas(db) {
  return (await db.query('DELETE FROM sessoes WHERE expira_em <= now()')).rowCount;
}
