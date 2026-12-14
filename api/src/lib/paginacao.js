const POR_PAGINA_PADRAO = 50;
const POR_PAGINA_MAXIMO = 200;

function inteiroPositivo(valor, padrao) {
  const n = Number(valor);
  return Number.isInteger(n) && n >= 1 ? n : padrao;
}

/** Lê ?pagina=&por_pagina= da query. Valores inválidos voltam ao padrão. */
export function lerPaginacao(query = {}) {
  const pagina = inteiroPositivo(query.pagina, 1);
  const porPagina = Math.min(inteiroPositivo(query.por_pagina, POR_PAGINA_PADRAO), POR_PAGINA_MAXIMO);
  return { pagina, porPagina, limite: porPagina, deslocamento: (pagina - 1) * porPagina };
}

export function respostaPaginada({ itens, total }, { pagina, porPagina }) {
  return { itens, total, pagina, por_pagina: porPagina };
}
