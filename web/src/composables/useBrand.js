import { computed, ref } from 'vue';
import { api } from '../api/client.js';

// Marca da loja (whitelabel): nome fantasia, logo e cores, de Empresa e lojas. Carrega uma vez por
// sessão e põe as cores nas variáveis CSS da raiz; sem cor salva, valem as do RVendas (style.css).
const store = ref(null);

function apply(s) {
  const root = document.documentElement.style;
  for (const [token, value] of [['--primary', s?.brand_color], ['--brand-accent', s?.accent_color]]) {
    if (value) root.setProperty(token, value);
    else root.removeProperty(token);
  }
}

export function useBrand() {
  return {
    name: computed(() => store.value?.trade_name ?? ''),
    logo: computed(() => store.value?.logo ?? null),
    async load({ force = false } = {}) {
      if (store.value && !force) return;
      try {
        store.value = await api.get('/brand');
        apply(store.value);
      } catch {
        // Sem a marca a tela continua com a do RVendas; não vale travar o uso por isso.
      }
    },
    /** Depois de salvar em Empresa e lojas: troca na hora, sem recarregar. */
    set(s) {
      store.value = s;
      apply(s);
    },
  };
}
