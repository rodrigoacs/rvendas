// Cliente único da API. Toda chamada passa por aqui: manda o cookie de sessão, fala JSON e
// transforma erros no formato { erro: { codigo, mensagem, campos } } em ErroApi.

export class ErroApi extends Error {
  constructor(status, { codigo, mensagem, campos } = {}) {
    super(mensagem ?? `Erro ${status}`);
    this.status = status;
    this.codigo = codigo ?? 'erro_desconhecido';
    this.campos = campos; // só existe quando a API aponta campos; as telas usam isso para escolher onde mostrar o erro
  }
}

let tratarNaoAutenticado = () => {};
export function aoNaoAutenticado(fn) {
  tratarNaoAutenticado = fn;
}

async function requisitar(metodo, caminho, corpo, { arquivo } = {}) {
  let resposta;
  try {
    resposta = await fetch(`/api${caminho}`, {
      method: metodo,
      credentials: 'include',
      headers: arquivo ? { 'content-type': 'text/csv' } : corpo === undefined ? {} : { 'content-type': 'application/json' },
      body: arquivo ?? (corpo === undefined ? undefined : JSON.stringify(corpo)),
    });
  } catch {
    throw new ErroApi(0, { codigo: 'sem_conexao', mensagem: 'Sem conexão com o servidor' });
  }

  const texto = await resposta.text();
  const dados = texto ? JSON.parse(texto) : null;

  // /auth/* trata o 401 na própria tela (senha errada, checagem de sessão na abertura).
  if (resposta.status === 401 && !caminho.startsWith('/auth/')) tratarNaoAutenticado();
  if (!resposta.ok) throw new ErroApi(resposta.status, dados?.erro);
  return dados;
}

export const api = {
  get: (caminho) => requisitar('GET', caminho),
  post: (caminho, corpo) => requisitar('POST', caminho, corpo),
  put: (caminho, corpo) => requisitar('PUT', caminho, corpo),
  patch: (caminho, corpo) => requisitar('PATCH', caminho, corpo),
  delete: (caminho) => requisitar('DELETE', caminho),
  /** Manda o arquivo cru no corpo: a API detecta a codificação (UTF-8 ou Latin-1). */
  enviarArquivo: (caminho, arquivo) => requisitar('POST', caminho, undefined, { arquivo }),
};
