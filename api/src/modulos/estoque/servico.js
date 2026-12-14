import { emTransacao, pool } from '../../db/pool.js';
import { conflito, naoEncontrado, proibido } from '../../lib/erros.js';
import { lerPaginacao, respostaPaginada } from '../../lib/paginacao.js';
import { criarValidador } from '../../lib/validacao.js';
import * as repo from './repositorio.js';

function validar(corpo, usuario) {
  const v = criarValidador(corpo);
  v.id('produto_id', { obrigatorio: true });
  const tipo = v.opcao('tipo', ['entrada', 'saida', 'ajuste'], { obrigatorio: true });
  // Entrada e saída vêm positivas (o sinal sai do tipo); ajuste vem com o sinal da correção.
  v.decimal('quantidade', { obrigatorio: true, casas: 3, max: 999_999_999, ...(tipo === 'ajuste' ? { diferenteDeZero: true, min: -999_999_999 } : { maiorQue: 0 }) });
  v.texto('motivo', { max: 500 });
  v.booleano('forcar', { padrao: false });
  const dados = v.finalizar();

  const admin = usuario.papel === 'admin';
  if (dados.tipo === 'ajuste' && !admin) throw proibido('Só o admin lança ajuste');
  if (dados.forcar && !admin) throw proibido('Só o admin pode forçar saldo negativo');
  if ((dados.tipo === 'ajuste' || dados.forcar) && !dados.motivo) {
    v.erro('motivo', dados.forcar ? 'Obrigatório para forçar saldo negativo' : 'Obrigatório no ajuste');
    v.finalizar();
  }
  return dados;
}

export function exigirSaldo(produto, quantidade, forcar) {
  const saldoFinal = produto.saldo + quantidade;
  if (saldoFinal < 0 && !forcar) {
    throw conflito(`Saldo insuficiente de ${produto.sku}: há ${produto.saldo}, saída de ${-quantidade}`, {
      quantidade: 'Maior que o saldo',
    });
  }
}

export async function lancar(corpo, usuario) {
  const dados = validar(corpo, usuario);
  const quantidade = dados.tipo === 'saida' ? -dados.quantidade : dados.quantidade;
  return emTransacao(async (db) => {
    const produto = (await repo.travarComSaldo(db, [dados.produto_id])).get(dados.produto_id);
    if (!produto) throw naoEncontrado('Produto não encontrado');
    exigirSaldo(produto, quantidade, dados.forcar);
    const movimentacao = await repo.inserirMovimentacao(db, {
      produto_id: produto.id,
      tipo: dados.tipo,
      quantidade,
      motivo: dados.motivo,
      forcado: dados.forcar && produto.saldo + quantidade < 0,
      usuario_id: usuario.id,
    });
    return { movimentacao, saldo: produto.saldo + quantidade };
  });
}

export async function listarMovimentacoes(query) {
  const pag = lerPaginacao(query);
  return respostaPaginada(await repo.listarMovimentacoes(pool, query, pag), pag);
}
