import { ref, watch } from 'vue';

/**
 * Carrega dados com estado de carregando e de erro (toda tela que mostra dados tem os três).
 * `fonte` é uma função assíncrona; `observar` (opcional) recarrega quando muda.
 * Com `atraso`, espera o usuário parar de digitar antes de buscar.
 */
export function useCarga(fonte, { observar, atraso = 0, imediato = true } = {}) {
  const dados = ref(null);
  const carregando = ref(false);
  const erro = ref(null);
  let ultima = 0;
  let temporizador;

  async function recarregar() {
    const minha = ++ultima;
    carregando.value = true;
    erro.value = null;
    try {
      const resultado = await fonte();
      if (minha === ultima) dados.value = resultado;
    } catch (e) {
      if (minha === ultima) erro.value = e;
    } finally {
      if (minha === ultima) carregando.value = false;
    }
  }

  if (observar) {
    watch(observar, () => {
      clearTimeout(temporizador);
      temporizador = setTimeout(recarregar, atraso);
    }, { deep: true });
  }
  if (imediato) recarregar();
  return { dados, carregando, erro, recarregar };
}
