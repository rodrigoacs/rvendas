const DEFAULT_PER_PAGE = 50;
const MAX_PER_PAGE = 200;

function positiveInt(value, fallback) {
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 ? n : fallback;
}

/** Lê ?page=&per_page= da query. Valores inválidos voltam ao padrão. */
export function parsePagination(query = {}) {
  const page = positiveInt(query.page, 1);
  const perPage = Math.min(positiveInt(query.per_page, DEFAULT_PER_PAGE), MAX_PER_PAGE);
  return { page, perPage, limit: perPage, offset: (page - 1) * perPage };
}

export function pagedResponse({ items, total }, { page, perPage }) {
  return { items, total, page, per_page: perPage };
}
