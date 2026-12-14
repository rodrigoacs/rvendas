// Cliente único da API. Toda chamada passa por aqui: manda o cookie de sessão, fala JSON e
// transforma erros no formato { erro: { codigo, mensagem, campos } } em ErroApi.

export class ErroApi extends Error {
  constructor(status, { codigo, mensagem, campos } = {}) {
    super(mensagem ?? `Erro ${status}`);
    this.status = status;
    this.codigo = codigo ?? 'erro_desconhecido';
    this.campos = campos ?? {};
  }
}

let tratarNaoAutenticado = () => {};
export function aoNaoAutenticado(fn) {
  tratarNaoAutenticado = fn;
}

async function requisitar(metodo, caminho, corpo) {
  let resposta;
  try {
    resposta = await fetch(`/api${caminho}`, {
      method: metodo,
      credentials: 'include',
      headers: corpo === undefined ? {} : { 'content-type': 'application/json' },
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
    });
  } catch {
    throw new ErroApi(0, { codigo: 'sem_conexao', mensagem: 'Sem conexão com o servidor' });
  }

  const texto = await resposta.text();
  const dados = texto ? JSON.parse(texto) : null;

  if (resposta.status === 401) tratarNaoAutenticado();
  if (!resposta.ok) throw new ErroApi(resposta.status, dados?.erro);
  return dados;
}

export const api = {
  get: (caminho) => requisitar('GET', caminho),
  post: (caminho, corpo) => requisitar('POST', caminho, corpo),
  put: (caminho, corpo) => requisitar('PUT', caminho, corpo),
  patch: (caminho, corpo) => requisitar('PATCH', caminho, corpo),
  delete: (caminho) => requisitar('DELETE', caminho),
};
