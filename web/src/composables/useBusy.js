import { ref } from 'vue';

// Trava a ação enquanto a requisição anda: o toque duplo não cadastra nem exclui duas vezes.
// `guard(fn)` devolve fn protegida; `busy` desliga o botão de concluir.
export function useBusy() {
  const busy = ref(false);
  const guard = (fn) => async (...args) => {
    if (busy.value) return;
    busy.value = true;
    try {
      return await fn(...args);
    } finally {
      busy.value = false;
    }
  };
  return { busy, guard };
}
