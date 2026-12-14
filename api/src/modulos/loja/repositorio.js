const COLUNAS_LOJA = ['nome_fantasia', 'razao_social', 'cnpj', 'endereco', 'telefone', 'whatsapp', 'rodape_notinha', 'formato_notinha'];

export async function buscarLoja(db) {
  return (await db.query('SELECT * FROM loja')).rows[0];
}

export async function atualizarLoja(db, dados) {
  const nomes = Object.keys(dados).filter((c) => COLUNAS_LOJA.includes(c));
  if (!nomes.length) return buscarLoja(db);
  const { rows } = await db.query(
    `UPDATE loja SET ${nomes.map((c, i) => `${c} = $${i + 1}`).join(', ')} RETURNING *`,
    nomes.map((c) => dados[c]),
  );
  return rows[0];
}

export async function listarFormas(db) {
  return (await db.query('SELECT * FROM formas_pagamento ORDER BY codigo')).rows;
}

export async function atualizarForma(db, codigo, dados) {
  const nomes = Object.keys(dados).filter((c) => ['nome', 'taxa_percentual', 'ativo'].includes(c));
  const { rows } = await db.query(
    `UPDATE formas_pagamento SET ${nomes.map((c, i) => `${c} = $${i + 2}`).join(', ') || 'codigo = codigo'}
      WHERE codigo = $1 RETURNING *`,
    [codigo, ...nomes.map((c) => dados[c])],
  );
  return rows[0];
}
