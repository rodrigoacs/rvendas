/**
 * Conta falhas por chave numa janela de tempo, em memória.
 * Some quando a app reinicia, o que é aceitável para o limite de login de uma loja.
 */
export function createLimiter({ max, windowMs, now = () => Date.now() }) {
  const failures = new Map();

  function recent(key) {
    const threshold = now() - windowMs;
    const list = (failures.get(key) ?? []).filter((t) => t > threshold);
    if (list.length) failures.set(key, list);
    else failures.delete(key);
    return list;
  }

  return {
    /** Segundos até poder tentar de novo, ou 0 se não está bloqueado. */
    blockedFor(key) {
      const list = recent(key);
      if (list.length < max) return 0;
      return Math.ceil((list[0] + windowMs - now()) / 1000);
    },
    recordFailure(key) {
      failures.set(key, [...recent(key), now()]);
      if (failures.size > 10_000) for (const k of failures.keys()) recent(k);
    },
    clear(key) {
      failures.delete(key);
    },
  };
}
