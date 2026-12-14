import { ErroApi, naoEncontrado } from '../lib/erros.js';

// Códigos de erro do PostgreSQL que são culpa da requisição, não do servidor.
const ERROS_PG = {
  23505: [409, 'conflito', 'Registro duplicado'],
  23503: [409, 'conflito', 'Registro relacionado não existe ou está em uso'],
  23514: [422, 'dados_invalidos', 'Dados inválidos'],
  23502: [422, 'dados_invalidos', 'Campo obrigatório não informado'],
  '22P02': [400, 'requisicao_invalida', 'Valor em formato inválido'],
  22003: [400, 'requisicao_invalida', 'Número fora do intervalo permitido'],
};

function enviar(res, status, codigo, mensagem, campos) {
  res.status(status).json({ erro: { codigo, mensagem, ...(campos && { campos }) } });
}

// "Key (sku)=(CIM-50) already exists." → { sku: 'Já está em uso' }
function camposDuplicados(detalhe) {
  const coluna = /^Key \((\w+)\)=/.exec(detalhe ?? '')?.[1];
  return coluna ? { [coluna]: 'Já está em uso' } : undefined;
}

export function rotaNaoEncontrada(req, _res, next) {
  next(naoEncontrado(`Rota não encontrada: ${req.method} ${req.path}`));
}

// O Express só reconhece o tratador de erros pelos 4 parâmetros, por isso o _next.
export function tratarErros(erro, req, res, _next) {
  if (erro instanceof ErroApi) {
    return enviar(res, erro.status, erro.codigo, erro.message, erro.campos);
  }
  if (erro.type === 'entity.parse.failed') {
    return enviar(res, 400, 'requisicao_invalida', 'JSON inválido no corpo da requisição');
  }
  if (erro.type === 'entity.too.large') {
    return enviar(res, 413, 'requisicao_grande_demais', 'Corpo da requisição grande demais');
  }
  const pg = ERROS_PG[erro.code];
  if (pg) {
    const [status, codigo, mensagem] = pg;
    const campos =
      (erro.code === '23505' && camposDuplicados(erro.detail)) ||
      (erro.constraint ? { restricao: erro.constraint } : undefined);
    return enviar(res, status, codigo, mensagem, campos);
  }
  console.error(`[erro] ${req.method} ${req.originalUrl}`, erro);
  return enviar(res, 500, 'erro_interno', 'Erro interno do servidor');
}
