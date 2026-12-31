import { inTransaction, pool } from '../../db/pool.js';
import { invalidData, notFound } from '../../lib/errors.js';
import { pagedResponse, parsePagination } from '../../lib/pagination.js';
import { hashPassword } from '../../lib/password.js';
import { PERMISSION_CODES } from '../../lib/permissions.js';
import { createValidator } from '../../lib/validation.js';
import * as sessions from '../auth/repository.js';
import * as repo from './repository.js';

function validate(body, { partial }) {
  const v = createValidator(body, { partial });
  v.text('name', { required: true, max: 120 });
  v.text('login', {
    required: true,
    lowercase: true,
    format: /^[a-z0-9._-]{3,40}$/,
    formatMessage: 'Use de 3 a 40 letras sem acento, números, ponto, hífen ou _',
  });
  v.option('role', ['admin', 'operator'], { required: true, labels: ['administrador', 'operador'] });
  v.id('branch_id'); // sem loja, o banco põe o usuário na primeira
  // Lista de códigos; sem ela, o operador novo fica com as permissões padrão do banco.
  if (body?.permissions !== undefined) {
    const list = body.permissions;
    if (!Array.isArray(list) || list.some((p) => !PERMISSION_CODES.includes(p))) v.error('permissions', 'Permissão desconhecida');
    else v.data.permissions = [...new Set(list)];
  }
  if (partial) v.boolean('active', { required: true });
  // Senha não passa por v.text: espaços no começo e no fim fazem parte dela.
  if (!partial || body?.password !== undefined) {
    const password = body?.password;
    if (typeof password !== 'string' || password.length < 8 || password.length > 200) {
      v.error('password', 'Use de 8 a 200 caracteres');
    } else v.data.password = password;
  }
  return v.finish();
}

async function requireBranch(branchId) {
  if (branchId === undefined) return;
  const { rowCount } = await pool.query('SELECT 1 FROM branches WHERE id = $1', [branchId]);
  if (!rowCount) throw invalidData({ branch_id: 'Loja não encontrada' });
}

async function withPasswordHash({ password, ...data }) {
  return password === undefined ? data : { ...data, password_hash: await hashPassword(password) };
}

export async function list(query) {
  const page = parsePagination(query);
  return pagedResponse(await repo.list(pool, { q: query.q }, page), page);
}

export async function find(id) {
  const user = await repo.findById(pool, id);
  if (!user) throw notFound('Usuário não encontrado');
  return user;
}

export async function create(body) {
  const data = validate(body, { partial: false });
  await requireBranch(data.branch_id);
  const withHash = await withPasswordHash(data);
  return inTransaction((db) => repo.create(db, withHash));
}

/** `actor` é o usuário logado e `sessionId` a sessão dele, que nunca é derrubada aqui. */
export async function update(id, body, { actor, sessionId }) {
  const data = validate(body, { partial: true });
  if (Number(id) === actor.id) {
    if (data.active === false) throw invalidData({ active: 'Você não pode desativar o próprio usuário' });
    if (data.role === 'operator') throw invalidData({ role: 'Você não pode tirar o próprio acesso de admin' });
  }
  await requireBranch(data.branch_id);
  const withHash = await withPasswordHash(data);
  return inTransaction(async (db) => {
    const user = await repo.update(db, id, withHash);
    if (!user) throw notFound('Usuário não encontrado');
    // Senha nova, desativação ou troca de papel valem na hora: as outras sessões caem. Permissão
    // não precisa: a sessão lê as permissões do banco a cada requisição.
    if (data.password !== undefined || data.active === false || data.role !== undefined) {
      await sessions.removeForUser(db, user.id, sessionId);
    }
    return user;
  });
}
