import { computed, ref } from 'vue';
import { api } from '../api/client.js';

const user = ref(null);
let checked = false;

export function useSession() {
  return {
    user,
    isAdmin: computed(() => user.value?.role === 'admin'),
    /** Permissão da lista do admin (api/src/lib/permissions.js); o admin pode tudo. */
    can: (permission) => user.value?.role === 'admin' || !!user.value?.permissions?.includes(permission),

    /** Pergunta à API quem está logado, uma vez por carga da página (ou de novo, com `force`). */
    async load({ force = false } = {}) {
      if (checked && !force) return user.value;
      try {
        user.value = (await api.get('/auth/me')).user;
      } catch (error) {
        if (error.status !== 401) throw error;
        user.value = null;
      }
      checked = true;
      return user.value;
    },

    async login(login, password) {
      user.value = (await api.post('/auth/login', { login, password })).user;
      checked = true;
    },

    async logout() {
      await api.post('/auth/logout').catch(() => {});
      user.value = null;
    },

    forget() {
      user.value = null;
    },
  };
}
