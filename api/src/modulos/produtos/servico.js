import { pool } from '../../db/pool.js';
import { dadosInvalidos, naoEncontrado } from '../../lib/erros.js';
import { lerPaginacao, respostaPaginada } from '../../lib/paginacao.js';
import { criarValidador, gtinValido } from '../../lib/validacao.js';
import * as repo from './repositorio.js';

const DADOS_ONLINE = ['preco', 'peso_kg', 'altura_cm', 'largura_cm', 'comprimento_cm'];

/** Também usada pela importação, que manda texto de CSV. */
export function validarProduto(corpo, { parcial }) {
  const v = criarValidador(corpo, { parcial });
  v.texto('sku', { obrigatorio: true, max: 60 });
  v.digitos('ean', { verificar: gtinValido, mensagemVerificacao: 'EAN inválido: confira os dígitos' });
  v.texto('legado_codigo', { max: 60 });
  v.texto('nome', { obrigatorio: true, max: 200 });
  v.texto('descricao', { max: 5000 });
  v.texto('marca', { max: 100 });
  v.id('categoria_id');
  v.texto('unidade', { padrao: 'UN', maiusculas: true, formato: /^[A-Z0-9]{1,6}$/, mensagemFormato: 'Use até 6 letras ou números (UN, M, KG, SC...)' });
  v.digitos('ncm', { tamanhos: [8] });
  for (const c of ['preco', 'custo']) v.decimal(c, { min: 0, casas: 2, max: 9_999_999_999 });
  v.decimal('peso_kg', { maiorQue: 0, casas: 3, max: 9_999_999 });
  for (const c of ['altura_cm', 'largura_cm', 'comprimento_cm']) v.decimal(c, { maiorQue: 0, casas: 2, max: 99_999_999 });
  v.decimal('estoque_reserva_balcao', { min: 0, casas: 3, max: 999_999_999 });
  v.booleano('vender_online');
  v.booleano('ativo');
  return v.finalizar();
}

/** Para vender online o produto precisa de preço, peso e medidas (já somando o que mudou). */
function exigirDadosOnline(produto) {
  if (!produto.vender_online) return;
  const faltando = DADOS_ONLINE.filter((c) => produto[c] === null || produto[c] === undefined);
  if (faltando.length) {
    throw dadosInvalidos(
      Object.fromEntries(faltando.map((c) => [c, 'Obrigatório para vender online'])),
      'Faltam dados para vender online',
    );
  }
}

export async function listar(query) {
  const pag = lerPaginacao(query);
  return respostaPaginada(await repo.listar(pool, query, pag), pag);
}

export async function buscar(id) {
  const produto = await repo.buscarPorId(pool, id);
  if (!produto) throw naoEncontrado('Produto não encontrado');
  return produto;
}

export async function buscarPorCodigo(codigo) {
  const produto = await repo.buscarPorCodigo(pool, codigo.trim());
  if (!produto) throw naoEncontrado(`Nenhum produto ativo com o código ${codigo}`);
  return produto;
}

export async function criar(corpo) {
  const dados = validarProduto(corpo, { parcial: false });
  exigirDadosOnline(dados);
  const { id } = await repo.criar(pool, dados);
  return repo.buscarPorId(pool, id);
}

export async function atualizar(id, corpo) {
  const dados = validarProduto(corpo, { parcial: true });
  exigirDadosOnline({ ...(await buscar(id)), ...dados });
  await repo.atualizar(pool, id, dados);
  return repo.buscarPorId(pool, id);
}
