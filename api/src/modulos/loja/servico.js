import { pool } from '../../db/pool.js';
import { naoEncontrado } from '../../lib/erros.js';
import { cnpjValido, criarValidador } from '../../lib/validacao.js';
import * as repo from './repositorio.js';

export const buscarLoja = () => repo.buscarLoja(pool);
export const listarFormas = () => repo.listarFormas(pool);

export function atualizarLoja(corpo) {
  const v = criarValidador(corpo, { parcial: true });
  v.texto('nome_fantasia', { obrigatorio: true, max: 120 });
  v.texto('razao_social', { max: 200 });
  const cnpj = v.texto('cnpj', { max: 20 })?.replace(/[\s.\-/]/g, '').toUpperCase();
  if (cnpj && !cnpjValido(cnpj)) v.erro('cnpj', 'CNPJ inválido');
  else if (cnpj) v.dados.cnpj = cnpj;
  v.texto('endereco', { max: 300 });
  for (const c of ['telefone', 'whatsapp']) v.texto(c, { max: 30 });
  v.texto('rodape_notinha', { max: 500 });
  v.opcao('formato_notinha', ['80mm', 'a4']);
  return repo.atualizarLoja(pool, v.finalizar());
}

export async function atualizarForma(codigo, corpo) {
  const v = criarValidador(corpo, { parcial: true });
  v.texto('nome', { obrigatorio: true, max: 60 });
  v.decimal('taxa_percentual', { obrigatorio: true, min: 0, max: 100, casas: 2 });
  v.booleano('ativo', { obrigatorio: true });
  const forma = await repo.atualizarForma(pool, codigo, v.finalizar());
  if (!forma) throw naoEncontrado('Forma de pagamento não encontrada');
  return forma;
}
