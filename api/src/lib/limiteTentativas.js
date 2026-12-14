/**
 * Conta falhas por chave numa janela de tempo, em memória.
 * Some quando a app reinicia, o que é aceitável para o limite de login de uma loja.
 */
export function criarLimitador({ maximo, janelaMs, agora = () => Date.now() }) {
  const falhas = new Map();

  function recentes(chave) {
    const limite = agora() - janelaMs;
    const lista = (falhas.get(chave) ?? []).filter((t) => t > limite);
    if (lista.length) falhas.set(chave, lista);
    else falhas.delete(chave);
    return lista;
  }

  return {
    /** Segundos até poder tentar de novo, ou 0 se não está bloqueado. */
    bloqueadoPor(chave) {
      const lista = recentes(chave);
      if (lista.length < maximo) return 0;
      return Math.ceil((lista[0] + janelaMs - agora()) / 1000);
    },
    registrarFalha(chave) {
      falhas.set(chave, [...recentes(chave), agora()]);
      if (falhas.size > 10_000) for (const c of falhas.keys()) recentes(c);
    },
    limpar(chave) {
      falhas.delete(chave);
    },
  };
}
