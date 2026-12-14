import { ref, watch } from 'vue';

/**
 * Carrega dados com estado de carregando e de erro (toda tela que mostra dados tem os três).
 * `source` é uma função assíncrona; `watchSource` (opcional) recarrega quando muda.
 * Com `delay`, espera o usuário parar de digitar antes de buscar.
 */
export function useLoader(source, { watchSource, delay = 0, immediate = true } = {}) {
  const data = ref(null);
  const loading = ref(false);
  const error = ref(null);
  let latest = 0;
  let timer;

  async function reload() {
    const mine = ++latest;
    loading.value = true;
    error.value = null;
    try {
      const result = await source();
      if (mine === latest) data.value = result;
    } catch (e) {
      if (mine === latest) error.value = e;
    } finally {
      if (mine === latest) loading.value = false;
    }
  }

  if (watchSource) {
    watch(watchSource, () => {
      clearTimeout(timer);
      timer = setTimeout(reload, delay);
    }, { deep: true });
  }
  if (immediate) reload();
  return { data, loading, error, reload };
}
