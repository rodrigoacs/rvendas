import { emTransacao, pool } from '../../db/pool.js';
import { conflito, naoEncontrado } from '../../lib/erros.js';
import { lerPaginacao, respostaPaginada } from '../../lib/paginacao.js';
import { criarValidador } from '../../lib/validacao.js';
import { inserirMovimentacao, travarComSaldo } from '../estoque/repositorio.js';
import * as repo from './repositorio.js';

async function exigirAberto(db, id, travar) {
  const inventario = await repo.buscar(db, id, { travar });
  if (!inventario) throw naoEncontrado('Inventário não encontrado');
  if (inventario.status !== 'aberto') throw conflito(`O inventário está ${inventario.status}`);
  return inventario;
}

export async function listar(query) {
  const pag = lerPaginacao(query);
  return respostaPaginada(await repo.listar(pool, query, pag), pag);
}

export async function detalhe(id) {
  const inventario = await repo.buscar(pool, id);
  if (!inventario) throw naoEncontrado('Inventário não encontrado');
  const itens = await repo.previa(pool, id);
  return { ...inventario, itens, com_diferenca: itens.filter((i) => i.diferenca !== 0).length };
}

export async function abrir(corpo, usuario) {
  const v = criarValidador(corpo);
  const descricao = v.texto('descricao', { max: 200 });
  v.finalizar();
  const aberto = await repo.buscarAberto(pool);
  if (aberto) throw conflito(`Já existe um inventário aberto (nº ${aberto.id}). Feche ou cancele antes de abrir outro.`);
  return repo.abrir(pool, { descricao, usuarioId: usuario.id });
}

export async function contar(id, produtoId, corpo, usuario) {
  const v = criarValidador(corpo);
  v.decimal('quantidade', { obrigatorio: true, min: 0, casas: 3, max: 999_999_999 });
  v.texto('setor', { max: 60 });
  const { quantidade, setor = null } = v.finalizar();
  return emTransacao(async (db) => {
    // FOR SHARE: a contagem espera um fechamento em andamento e depois vê o status novo.
    await exigirAberto(db, id, 'ler');
    if (!(await travarComSaldo(db, [Number(produtoId)])).size) throw naoEncontrado('Produto não encontrado');
    return repo.contar(db, { inventarioId: id, produtoId, quantidade, setor, usuarioId: usuario.id });
  });
}

/** Lança uma movimentação `inventario` com a diferença de cada item contado. Não contado não muda. */
export async function fechar(id, usuario) {
  return emTransacao(async (db) => {
    await exigirAberto(db, id, 'atualizar');
    await travarComSaldo(db, await repo.produtosContados(db, id));
    const ajustes = (await repo.previa(db, id)).filter((i) => i.diferenca !== 0);
    for (const item of ajustes) {
      await inserirMovimentacao(db, {
        produto_id: item.produto_id,
        tipo: 'inventario',
        quantidade: item.diferenca,
        inventario_id: id,
        usuario_id: usuario.id,
      });
    }
    return { ...(await repo.encerrar(db, id, 'fechado', usuario.id)), ajustes: ajustes.length };
  });
}

export async function cancelar(id, usuario) {
  return emTransacao(async (db) => {
    await exigirAberto(db, id, 'atualizar');
    return repo.encerrar(db, id, 'cancelado', usuario.id);
  });
}
