/** Erro de negócio que vira resposta `{ error: { code, message, fields } }`. */
export class ApiError extends Error {
  constructor(status, code, message, fields) {
    super(message);
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

export const badRequest = (message, fields) => new ApiError(400, 'bad_request', message, fields);
export const unauthenticated = (message = 'Faça login para continuar') =>
  new ApiError(401, 'unauthenticated', message);
export const forbidden = (message = 'Você não tem permissão para esta ação') =>
  new ApiError(403, 'forbidden', message);
export const notFound = (message = 'Não encontrado') => new ApiError(404, 'not_found', message);
export const conflict = (message, fields) => new ApiError(409, 'conflict', message, fields);
export const tooManyAttempts = (message) => new ApiError(429, 'too_many_attempts', message);
export const invalidData = (fields, message = 'Dados inválidos') =>
  new ApiError(422, 'invalid_data', message, fields);
