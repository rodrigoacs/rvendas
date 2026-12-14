import { config } from '../../config.js';
import { emTransacao, pool } from '../../db/pool.js';
import { conflito, dadosInvalidos, naoEncontrado, proibido } from '../../lib/erros.js';
import { centavos, reais } from '../../lib/numeros.js';
import { lerPaginacao, respostaPaginada } from '../../lib/paginacao.js';
import { criarValidador, validarLista } from '../../lib/validacao.js';
import { buscar as buscarCliente } from '../clientes/repositorio.js';
import { inserirMovimentacao, travarComSaldo } from '../estoque/repositorio.js';
import { listarFormas } from '../loja/repositorio.js';
import { buscarPorId as buscarProduto } from '../produtos/repositorio.js';
import * as repo from './repositorio.js';

const ehAdmin = (usuario) => usuario.papel === 'admin';

/** Soma receita, custo, taxa e margem de várias linhas (itens ou pedidos) em centavos. */
function resumirMargem(linhas) {
  const soma = (campo) => reais(linhas.reduce((t, l) => t + centavos(l[campo]), 0));
  const receita = soma('receita');
  const margem = soma('margem');
  return {
    receita,
    custo: soma('custo'),
    taxa: soma('taxa'),
    margem,
    margem_percentual: receita ? Math.round((margem / receita) * 1000) / 10 : null,
    sem_custo: linhas.some((l) => l.sem_custo),
  };
}

/** Pedido completo. O operador não recebe custo nem margem. */
async function detalhe(db, id, usuario) {
  const pedido = await repo.buscar(db, id);
  if (!pedido) throw naoEncontrado('Pedido não encontrado');
  const itens = await repo.itens(db, id);
  const completo = {
    ...pedido,
    cliente: await repo.clienteDoPedido(db, pedido.cliente_id),
    itens,
    pagamentos: await repo.pagamentos(db, id),
  };
  if (!ehAdmin(usuario)) {
    return { ...completo, itens: itens.map(({ custo_unitario, desconto_rateado, ...item }) => item) };
  }
  const margemItens = await repo.margemDosItens(db, id);
  return { ...completo, margem: { ...resumirMargem(margemItens), itens: margemItens } };
}

/** Trava o pedido e garante que ainda dá para mexer nele. */
async function travarAberto(db, id) {
  const pedido = await repo.buscar(db, id, { travar: true });
  if (!pedido) throw naoEncontrado('Pedido não encontrado');
  if (pedido.status !== 'aberto') throw conflito(`O pedido nº ${pedido.numero} está ${pedido.status} e não pode mudar`);
  return pedido;
}

/**
 * Recalcula totais e o rateio do desconto do pedido, tudo em centavos, e confere o limite de
 * desconto do operador. Chamar depois de qualquer mudança em itens ou no desconto.
 */
async function recalcular(db, pedidoId, usuario, descontoNovo) {
  const pedido = await repo.buscar(db, pedidoId);
  const itens = (await repo.itens(db, pedidoId)).map((i) => {
    const bruto = Math.round((Math.round(i.quantidade * 1000) * centavos(i.preco_unitario)) / 1000);
    return { id: i.id, sku: i.sku, bruto, total: bruto - centavos(i.desconto) };
  });

  const erros = {};
  for (const i of itens) if (i.total < 0) erros[`itens.${i.id}.desconto`] = `Desconto maior que o valor de ${i.sku}`;
  const subtotal = itens.reduce((t, i) => t + i.total, 0);
  const descontoPedido = centavos(descontoNovo ?? pedido.desconto);
  if (descontoPedido > subtotal) erros.desconto = 'Desconto maior que o subtotal';
  if (Object.keys(erros).length) throw dadosInvalidos(erros);

  const bruto = itens.reduce((t, i) => t + i.bruto, 0);
  const descontoTotal = bruto - subtotal + descontoPedido;
  if (!ehAdmin(usuario) && descontoTotal * 100 > bruto * config.descontoMaxOperador) {
    throw proibido(`O desconto passa de ${config.descontoMaxOperador}% do valor: só o admin pode dar.`);
  }

  // Rateio proporcional ao total de cada item; os centavos que sobram do arredondamento vão
  // para o maior item, para a soma bater exatamente com o desconto do pedido.
  const rateio = itens.map((i) => (subtotal ? Math.floor((descontoPedido * i.total) / subtotal) : 0));
  if (itens.length) {
    const maior = itens.reduce((m, i, k) => (i.total > itens[m].total ? k : m), 0);
    rateio[maior] += descontoPedido - rateio.reduce((t, r) => t + r, 0);
  }
  for (const [k, i] of itens.entries()) {
    await repo.atualizarItem(db, i.id, { total: reais(i.total), desconto_rateado: reais(rateio[k]) });
  }
  await repo.salvarTotais(db, pedidoId, { subtotal: reais(subtotal), desconto: reais(descontoPedido), total: reais(subtotal - descontoPedido) });
}

/**
 * Roda `fn` com o pedido travado e aberto, recalcula e devolve o pedido atualizado.
 * O desconto do pedido não é gravado por `fn`: o CHECK total = subtotal − desconto exige que os
 * três mudem juntos, no recálculo.
 */
function alterar(id, usuario, fn, descontoNovo) {
  return emTransacao(async (db) => {
    const pedido = await travarAberto(db, id);
    await fn(db, pedido);
    await recalcular(db, id, usuario, descontoNovo);
    return detalhe(db, id, usuario);
  });
}

async function exigirClienteValido(db, clienteId) {
  if (!clienteId) return;
  const cliente = await buscarCliente(db, clienteId);
  if (!cliente || !cliente.ativo) throw dadosInvalidos({ cliente_id: 'Cliente não encontrado ou inativo' });
}

function validarCabecalho(corpo) {
  const v = criarValidador(corpo, { parcial: true });
  v.id('cliente_id');
  v.decimal('desconto', { min: 0, casas: 2, max: 9_999_999_999 });
  v.texto('observacoes', { max: 1000 });
  return v.finalizar();
}

function validarItem(corpo, { parcial }) {
  const v = criarValidador(corpo, { parcial });
  if (!parcial) v.id('produto_id', { obrigatorio: true });
  v.decimal('quantidade', { obrigatorio: true, maiorQue: 0, casas: 3, max: 999_999 });
  v.decimal('desconto', { min: 0, casas: 2, max: 9_999_999_999 });
  return v.finalizar();
}

export async function listar(query) {
  const pag = lerPaginacao(query);
  return respostaPaginada(await repo.listar(pool, query, pag), pag);
}

export const buscar = (id, usuario) => detalhe(pool, id, usuario);

export async function abrir(corpo, usuario) {
  const dados = validarCabecalho(corpo);
  return emTransacao(async (db) => {
    await exigirClienteValido(db, dados.cliente_id);
    const id = await repo.criar(db, { usuarioId: usuario.id, clienteId: dados.cliente_id ?? null, observacoes: dados.observacoes ?? null });
    return detalhe(db, id, usuario);
  });
}

export function atualizar(id, corpo, usuario) {
  const dados = validarCabecalho(corpo);
  const { desconto, ...cabecalho } = dados;
  return alterar(
    id,
    usuario,
    async (db) => {
      await exigirClienteValido(db, cabecalho.cliente_id);
      await repo.atualizarCabecalho(db, id, cabecalho);
    },
    desconto === null ? 0 : desconto,
  );
}

/** O mesmo produto adicionado de novo soma na linha que já existe. */
export function adicionarItem(id, corpo, usuario) {
  const dados = validarItem(corpo, { parcial: false });
  return alterar(id, usuario, async (db) => {
    const existente = (await repo.itens(db, id)).find((i) => Number(i.produto_id) === dados.produto_id);
    if (existente) {
      return repo.atualizarItem(db, existente.id, { quantidade: existente.quantidade + dados.quantidade, desconto: dados.desconto });
    }
    const produto = await buscarProduto(db, dados.produto_id);
    if (!produto || !produto.ativo) throw dadosInvalidos({ produto_id: 'Produto não encontrado ou inativo' });
    if (produto.preco === null) throw dadosInvalidos({ produto_id: `${produto.sku} está sem preço` });
    await repo.inserirItem(db, { pedidoId: id, produto, quantidade: dados.quantidade, desconto: dados.desconto ?? 0 });
  });
}

async function exigirItem(db, pedidoId, itemId) {
  const item = (await repo.itens(db, pedidoId)).find((i) => String(i.id) === String(itemId));
  if (!item) throw naoEncontrado('Item não encontrado neste pedido');
  return item;
}

export function atualizarItem(id, itemId, corpo, usuario) {
  const dados = validarItem(corpo, { parcial: true });
  return alterar(id, usuario, async (db) => {
    await exigirItem(db, id, itemId);
    await repo.atualizarItem(db, itemId, { ...dados, ...(dados.desconto === null && { desconto: 0 }) });
  });
}

export function removerItem(id, itemId, usuario) {
  return alterar(id, usuario, async (db) => {
    await exigirItem(db, id, itemId);
    await repo.removerItem(db, itemId);
  });
}

function validarFinalizacao(corpo, usuario, formas) {
  const v = criarValidador(corpo);
  v.booleano('forcar', { padrao: false });
  v.texto('motivo', { max: 500 });
  const { forcar, motivo } = v.finalizar();
  if (forcar && !ehAdmin(usuario)) throw proibido('Só o admin pode vender sem saldo');
  if (forcar && !motivo) throw dadosInvalidos({ motivo: 'Obrigatório para vender sem saldo' });

  const ativas = new Map(formas.filter((f) => f.ativo).map((f) => [f.codigo, f]));
  const pagamentos = validarLista(corpo?.pagamentos, 'pagamentos', (p) => {
    const pv = criarValidador(p);
    pv.opcao('forma', [...ativas.keys()], { obrigatorio: true });
    pv.decimal('valor', { obrigatorio: true, maiorQue: 0, casas: 2, max: 9_999_999_999 });
    pv.decimal('valor_recebido', { min: 0, casas: 2, max: 9_999_999_999 });
    const dados = pv.finalizar();
    if (dados.valor_recebido != null) {
      if (dados.forma !== 'dinheiro') pv.erro('valor_recebido', 'Só vale para dinheiro');
      else if (centavos(dados.valor_recebido) < centavos(dados.valor)) pv.erro('valor_recebido', 'Menor que o valor pago');
      pv.finalizar();
    }
    return { ...dados, taxa_percentual: ativas.get(dados.forma).taxa_percentual };
  });
  return { forcar, motivo, pagamentos };
}

export async function finalizar(id, corpo, usuario) {
  const { forcar, motivo, pagamentos } = validarFinalizacao(corpo, usuario, await listarFormas(pool));
  return emTransacao(async (db) => {
    const pedido = await travarAberto(db, id);
    const itens = await repo.itens(db, id);
    if (!itens.length) throw dadosInvalidos({ itens: 'O pedido não tem itens' });

    const pago = pagamentos.reduce((t, p) => t + centavos(p.valor), 0);
    if (pago !== centavos(pedido.total)) {
      throw dadosInvalidos({ pagamentos: `Os pagamentos somam ${reais(pago).toFixed(2)} e o total é ${pedido.total.toFixed(2)}` });
    }

    const produtos = await travarComSaldo(db, itens.map((i) => Number(i.produto_id)));
    const semSaldo = itens.filter((i) => produtos.get(Number(i.produto_id)).saldo < i.quantidade);
    if (semSaldo.length && !forcar) {
      throw conflito(
        'Saldo insuficiente para finalizar',
        Object.fromEntries(semSaldo.map((i) => [i.sku, `Há ${produtos.get(Number(i.produto_id)).saldo}, o pedido tem ${i.quantidade}`])),
      );
    }

    for (const p of pagamentos) {
      const troco = p.valor_recebido != null ? reais(centavos(p.valor_recebido) - centavos(p.valor)) : null;
      await repo.inserirPagamento(db, id, { ...p, troco });
    }
    for (const i of itens) {
      const forcado = semSaldo.includes(i);
      await inserirMovimentacao(db, {
        produto_id: i.produto_id, tipo: 'venda', quantidade: -i.quantidade, pedido_id: id,
        usuario_id: usuario.id, forcado, motivo: forcado ? motivo : null,
      });
    }
    await repo.finalizar(db, id, { forcado: semSaldo.length > 0, motivo: semSaldo.length ? motivo : null });
    return detalhe(db, id, usuario);
  });
}

/** Pedido aberto: qualquer vendedor cancela. Finalizado: só o admin, com motivo, e o estoque volta. */
export async function cancelar(id, corpo, usuario) {
  const v = criarValidador(corpo);
  const motivo = v.texto('motivo', { max: 500 });
  v.finalizar();
  return emTransacao(async (db) => {
    const pedido = await repo.buscar(db, id, { travar: true });
    if (!pedido) throw naoEncontrado('Pedido não encontrado');
    if (pedido.status === 'cancelado') throw conflito(`O pedido nº ${pedido.numero} já está cancelado`);
    if (pedido.status === 'finalizado') {
      if (!ehAdmin(usuario)) throw proibido('Só o admin cancela venda finalizada');
      if (!motivo) throw dadosInvalidos({ motivo: 'Obrigatório para cancelar venda finalizada' });
      const itens = await repo.itens(db, id);
      await travarComSaldo(db, itens.map((i) => Number(i.produto_id)));
      for (const i of itens) {
        await inserirMovimentacao(db, {
          produto_id: i.produto_id, tipo: 'cancelamento_venda', quantidade: i.quantidade, pedido_id: id,
          usuario_id: usuario.id, motivo,
        });
      }
    }
    await repo.cancelar(db, id, { usuarioId: usuario.id, motivo: motivo ?? null });
    return detalhe(db, id, usuario);
  });
}

/** Pedidos finalizados no período, cada um com a sua margem, e o total. Padrão: mês corrente. */
export async function relatorioMargem(query) {
  const v = criarValidador(query);
  const hoje = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
  const de = v.data('de', { padrao: `${hoje.slice(0, 8)}01` });
  const ate = v.data('ate', { padrao: hoje });
  v.finalizar();
  const pedidos = (await repo.margemPorPedido(pool, de, ate)).map((p) => ({ ...p, ...resumirMargem([p]) }));
  return { de, ate, total: { ...resumirMargem(pedidos), pedidos: pedidos.length }, pedidos };
}
