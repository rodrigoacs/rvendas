function obrigatoria(nome) {
  const valor = process.env[nome];
  if (!valor) throw new Error(`Variável de ambiente ${nome} não definida`);
  return valor;
}

function numero(nome, padrao) {
  const valor = process.env[nome];
  if (valor === undefined || valor === '') return padrao;
  const n = Number(valor);
  if (!Number.isFinite(n)) throw new Error(`Variável de ambiente ${nome} não é um número: ${valor}`);
  return n;
}

export const config = {
  porta: numero('PORT', 3000),
  databaseUrl: obrigatoria('DATABASE_URL'),
  sessaoHoras: numero('SESSAO_HORAS', 12),
  cookieSecure: process.env.COOKIE_SECURE === 'true',
  descontoMaxOperador: numero('DESCONTO_MAX_OPERADOR', 5),
};
