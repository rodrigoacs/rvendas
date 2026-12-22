// Cliente único da API. Toda chamada passa por aqui: manda o cookie de sessão, fala JSON e
// transforma erros no formato { error: { code, message, fields } } em ApiError.

export class ApiError extends Error {
  constructor(status, { code, message, fields } = {}) {
    super(message ?? `Erro ${status}`);
    this.status = status;
    this.code = code ?? 'unknown_error';
    this.fields = fields; // só existe quando a API aponta campos; as telas usam isso para escolher onde mostrar o erro
  }
}

let handleUnauthenticated = () => {};
let handleTiming = () => {};
/** Avisa quanto cada chamada levou (ms), ou `null` quando não houve conexão. Usado pelo ConnectionStatus. */
export function onRequestTime(fn) {
  handleTiming = fn;
}
export function onUnauthenticated(fn) {
  handleUnauthenticated = fn;
}

/** Endereço de um recurso da API com parâmetros, para link direto (ex.: baixar um CSV). */
export const apiUrl = (path, params = {}) => `/api${path}?${new URLSearchParams(params)}`;

/** Endereço da foto de um produto, inteira ou em miniatura. */
export const imageUrl = (file, { thumb = false } = {}) => `/api/images/${file}${thumb ? '-thumb' : ''}.jpg`;

async function request(method, path, body) {
  const isFile = body instanceof Blob; // foto: o corpo é o próprio arquivo
  let response;
  const started = performance.now();
  try {
    response = await fetch(`/api${path}`, {
      method,
      credentials: 'include',
      headers: body === undefined ? {} : { 'content-type': isFile ? body.type : 'application/json' },
      body: body === undefined || isFile ? body : JSON.stringify(body),
    });
    handleTiming(performance.now() - started);
  } catch {
    handleTiming(null);
    throw new ApiError(0, { code: 'no_connection', message: 'Sem conexão com o servidor' });
  }

  const text = await response.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    // Resposta que não é JSON vem do proxy (502/504 quando a API demora demais), não da API.
    throw new ApiError(response.status, {
      code: 'no_response',
      message: `O servidor demorou demais para responder (erro ${response.status}). Confira se a mudança entrou antes de repetir.`,
    });
  }

  // /auth/* trata o 401 na própria tela (senha errada, checagem de sessão na abertura).
  if (response.status === 401 && !path.startsWith('/auth/')) handleUnauthenticated();
  if (!response.ok) throw new ApiError(response.status, data?.error);
  return data;
}

export const api = {
  get: (path) => request('GET', path),
  post: (path, body) => request('POST', path, body),
  put: (path, body) => request('PUT', path, body),
  patch: (path, body) => request('PATCH', path, body),
  delete: (path, body) => request('DELETE', path, body),
};
