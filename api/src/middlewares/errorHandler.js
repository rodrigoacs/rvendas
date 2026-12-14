import { ApiError, notFound } from '../lib/errors.js';

// Códigos de erro do PostgreSQL que são culpa da requisição, não do servidor.
const PG_ERRORS = {
  23505: [409, 'conflict', 'Registro duplicado'],
  23503: [409, 'conflict', 'Registro relacionado não existe ou está em uso'],
  23514: [422, 'invalid_data', 'Dados inválidos'],
  23502: [422, 'invalid_data', 'Campo obrigatório não informado'],
  '22P02': [400, 'bad_request', 'Valor em formato inválido'],
  22003: [400, 'bad_request', 'Número fora do intervalo permitido'],
};

function send(res, status, code, message, fields) {
  res.status(status).json({ error: { code, message, ...(fields && { fields }) } });
}

// "Key (sku)=(CIM-50) already exists." → { sku: 'Já está em uso' }
function duplicateFields(detail) {
  const column = /^Key \((\w+)\)=/.exec(detail ?? '')?.[1];
  return column ? { [column]: 'Já está em uso' } : undefined;
}

export function routeNotFound(req, _res, next) {
  next(notFound(`Rota não encontrada: ${req.method} ${req.path}`));
}

// O Express só reconhece o tratador de erros pelos 4 parâmetros, por isso o _next.
export function errorHandler(error, req, res, _next) {
  if (error instanceof ApiError) {
    return send(res, error.status, error.code, error.message, error.fields);
  }
  if (error.type === 'entity.parse.failed') {
    return send(res, 400, 'bad_request', 'JSON inválido no corpo da requisição');
  }
  if (error.type === 'entity.too.large') {
    return send(res, 413, 'payload_too_large', 'Corpo da requisição grande demais');
  }
  const pg = PG_ERRORS[error.code];
  if (pg) {
    const [status, code, message] = pg;
    const fields =
      (error.code === '23505' && duplicateFields(error.detail)) ||
      (error.constraint ? { constraint: error.constraint } : undefined);
    return send(res, status, code, message, fields);
  }
  console.error(`[error] ${req.method} ${req.originalUrl}`, error);
  return send(res, 500, 'internal_error', 'Erro interno do servidor');
}
