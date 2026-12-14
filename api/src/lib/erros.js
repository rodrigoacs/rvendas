/** Erro de negócio que vira resposta `{ erro: { codigo, mensagem, campos } }`. */
export class ErroApi extends Error {
  constructor(status, codigo, mensagem, campos) {
    super(mensagem);
    this.status = status;
    this.codigo = codigo;
    this.campos = campos;
  }
}

export const requisicaoInvalida = (mensagem, campos) =>
  new ErroApi(400, 'requisicao_invalida', mensagem, campos);
export const naoAutenticado = (mensagem = 'Faça login para continuar') =>
  new ErroApi(401, 'nao_autenticado', mensagem);
export const proibido = (mensagem = 'Você não tem permissão para esta ação') =>
  new ErroApi(403, 'proibido', mensagem);
export const naoEncontrado = (mensagem = 'Não encontrado') =>
  new ErroApi(404, 'nao_encontrado', mensagem);
export const conflito = (mensagem, campos) => new ErroApi(409, 'conflito', mensagem, campos);
export const muitasTentativas = (mensagem) => new ErroApi(429, 'muitas_tentativas', mensagem);
export const dadosInvalidos = (campos, mensagem = 'Dados inválidos') =>
  new ErroApi(422, 'dados_invalidos', mensagem, campos);
