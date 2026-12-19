import { computed, ref } from 'vue';
import { api } from '../api/client.js';
import { remember } from './rememberedUsers.js';

const user = ref(null);
const greeting = ref(''); // "Bom dia, Ana · Loja Centro", mostrado no topo logo depois de entrar
let checked = false;

export function useSession() {
  return {
    user,
    greeting,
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
      const r = await api.post('/auth/login', { login, password });
      user.value = r.user;
      remember(r.user, r.remember_key);
      const hour = new Date().getHours();
      const hello = hour < 12 ? 'Bom dia' : hour < 18 ? 'Boa tarde' : 'Boa noite';
      greeting.value = `${hello}, ${r.user.name} · Loja ${r.user.branch_name}`;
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
