import { api } from '../api/client.js';

// Usuários lembrados neste aparelho (tela de Entrar): só login, nome, loja e a chave de lembrança
// que a API entrega ao entrar. Nunca senha nem token de sessão. No máximo 6, o mais recente primeiro.
const KEY = 'rv_remembered';
const MAX = 6;

export function readRemembered() {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(list) ? list.filter((u) => u && typeof u.login === 'string') : [];
  } catch {
    return [];
  }
}

const write = (list) => localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX)));

export function remember(user, key) {
  if (!key) return;
  const entry = { login: user.login, name: user.name, branch_name: user.branch_name, key };
  write([entry, ...readRemembered().filter((u) => u.login !== user.login)]);
}

export function forget(login) {
  if (login) write(readRemembered().filter((u) => u.login !== login));
  else localStorage.removeItem(KEY);
}

/** Tira da lista quem trocou de senha ou foi desativado. Sem resposta da API, fica como está. */
export async function pruneRemembered() {
  const list = readRemembered();
  if (!list.length) return list;
  try {
    const { valid } = await api.post('/auth/remembered', { users: list.map(({ login, key }) => ({ login, key })) });
    const kept = list.filter((u) => valid.includes(u.login));
    write(kept);
    return kept;
  } catch {
    return list;
  }
}
