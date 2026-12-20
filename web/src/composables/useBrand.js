import { computed, ref } from 'vue';
import { api } from '../api/client.js';

// Marca da loja (whitelabel): nome fantasia e logo, de Empresa e lojas. Carrega uma vez por sessão.
// As cores são as do RVendas em toda loja (style.css).
const store = ref(null);

export function useBrand() {
  return {
    name: computed(() => store.value?.trade_name ?? ''),
    logo: computed(() => store.value?.logo ?? null),
    async load({ force = false } = {}) {
      if (store.value && !force) return;
      try {
        store.value = await api.get('/brand');
      } catch {
        // Sem a marca a tela continua com a do RVendas; não vale travar o uso por isso.
      }
    },
    /** Depois de salvar em Empresa e lojas: troca na hora, sem recarregar. */
    set(s) {
      store.value = s;
    },
  };
}
