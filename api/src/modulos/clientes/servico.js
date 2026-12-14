import { emTransacao, pool } from '../../db/pool.js';
import { conflito, dadosInvalidos, naoEncontrado } from '../../lib/erros.js';
import { lerPaginacao, respostaPaginada } from '../../lib/paginacao.js';
import { cnpjValido, cpfValido, criarValidador } from '../../lib/validacao.js';
import * as repo from './repositorio.js';

const UFS = 'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' ');

/** "123.456.789-09" → "***.456.789-**". CNPJ é dado público da empresa e não é mascarado. */
const mascararCpf = (c) => (c.tipo === 'PF' && c.documento ? { ...c, documento: `***.${c.documento.slice(3, 6)}.${c.documento.slice(6, 9)}-**` } : c);

/**
 * Também usada pela importação, que manda texto de CSV. `atual` é o cliente antes da mudança
 * (no PATCH), para conferir o documento contra o tipo que vai ficar valendo.
 */
export function validarCliente(corpo, { parcial, atual = {} }) {
  const v = criarValidador(corpo, { parcial });
  v.opcao('tipo', ['PF', 'PJ'], { obrigatorio: true, maiusculas: true });
  const documento = v.texto('documento', { max: 20 });
  v.texto('nome', { obrigatorio: true, max: 200 });
  v.texto('nome_fantasia', { max: 200 });
  const ie = v.texto('inscricao_estadual', { maiusculas: true, max: 20 })?.replace(/[\s.\-/]/g, '');
  if (ie && !/^(\d{2,14}|ISENTO)$/.test(ie)) v.erro('inscricao_estadual', 'Use só números ou ISENTO');
  else if (ie) v.dados.inscricao_estadual = ie;
  v.email('email');
  for (const c of ['telefone', 'celular']) v.digitos(c, { tamanhos: [10, 11] });
  v.texto('observacoes', { max: 2000 });
  v.texto('legado_codigo', { max: 60 });
  v.booleano('aceita_marketing');
  v.booleano('ativo');

  const tipo = v.dados.tipo ?? atual.tipo;
  if (documento) {
    const doc = documento.replace(/[\s.\-/]/g, '').toUpperCase();
    if (tipo === 'PF' && !cpfValido(doc)) v.erro('documento', 'CPF inválido');
    else if (tipo === 'PJ' && !cnpjValido(doc)) v.erro('documento', 'CNPJ inválido');
    else v.dados.documento = doc;
  }
  const documentoFinal = documento === undefined ? atual.documento : v.dados.documento;
  if (tipo === 'PJ' && !documentoFinal && !v.erros.documento) v.erro('documento', 'Obrigatório para PJ');
  return v.finalizar();
}

export function validarEndereco(corpo, { parcial }) {
  const v = criarValidador(corpo, { parcial });
  v.digitos('cep', { tamanhos: [8] });
  v.texto('logradouro', { obrigatorio: true, max: 200 });
  v.texto('numero', { max: 20 });
  v.texto('complemento', { max: 100 });
  v.texto('bairro', { max: 100 });
  v.texto('cidade', { obrigatorio: true, max: 100 });
  v.opcao('uf', UFS, { obrigatorio: true, maiusculas: true });
  v.digitos('codigo_ibge', { tamanhos: [7] });
  v.texto('referencia', { max: 200 });
  v.booleano('principal');
  return v.finalizar();
}

/** O consentimento de marketing guarda quando foi dado; desmarcar apaga a data. */
function comDataDoConsentimento(dados, atual = {}) {
  if (dados.aceita_marketing === undefined) return dados;
  const desde = dados.aceita_marketing ? (atual.aceita_marketing_em ?? new Date()) : null;
  return { ...dados, aceita_marketing: Boolean(dados.aceita_marketing), aceita_marketing_em: desde };
}

async function exigirDocumentoLivre(db, documento, id) {
  if (!documento) return;
  const dono = await repo.buscarPorDocumento(db, documento);
  if (dono && Number(dono.id) !== Number(id)) {
    throw conflito(`Documento já cadastrado para ${dono.nome} (cliente nº ${dono.id})`, { documento: `Já cadastrado: ${dono.nome}` });
  }
}

async function exigirEditavel(db, id) {
  const cliente = await repo.buscar(db, id, { travar: true });
  if (!cliente) throw naoEncontrado('Cliente não encontrado');
  if (cliente.anonimizado_em) throw conflito('Cliente anonimizado não pode ser alterado');
  return cliente;
}

export async function listar(query) {
  const pag = lerPaginacao(query);
  const pagina = await repo.listar(pool, query, pag);
  return respostaPaginada({ ...pagina, itens: pagina.itens.map(mascararCpf) }, pag);
}

export async function detalhe(id) {
  const cliente = await repo.buscar(pool, id);
  if (!cliente) throw naoEncontrado('Cliente não encontrado');
  return { ...cliente, enderecos: await repo.enderecos(pool, id), ultimos_pedidos: await repo.pedidos(pool, id, { limite: 10 }) };
}

export async function criar(corpo) {
  const dados = comDataDoConsentimento(validarCliente(corpo, { parcial: false }));
  const listaEnderecos = Array.isArray(corpo?.enderecos) ? corpo.enderecos : [];
  const enderecos = [];
  const erros = {};
  listaEnderecos.forEach((e, i) => {
    try {
      enderecos.push(validarEndereco(e, { parcial: false }));
    } catch (erro) {
      for (const [campo, msg] of Object.entries(erro.campos ?? {})) erros[`enderecos.${i}.${campo}`] = msg;
    }
  });
  if (Object.keys(erros).length) throw dadosInvalidos(erros);

  return emTransacao(async (db) => {
    await exigirDocumentoLivre(db, dados.documento);
    const cliente = await repo.criar(db, dados);
    // Só o primeiro marcado (ou, sem marcação, o primeiro da lista) fica como principal.
    const principal = Math.max(enderecos.findIndex((e) => e.principal), 0);
    for (const [i, e] of enderecos.entries()) {
      await repo.criarEndereco(db, { ...e, cliente_id: cliente.id, principal: i === principal });
    }
    return { ...cliente, enderecos: await repo.enderecos(db, cliente.id) };
  });
}

export async function atualizar(id, corpo) {
  return emTransacao(async (db) => {
    const atual = await exigirEditavel(db, id);
    const dados = comDataDoConsentimento(validarCliente(corpo, { parcial: true, atual }), atual);
    await exigirDocumentoLivre(db, dados.documento, id);
    return repo.atualizar(db, id, dados);
  });
}

export async function criarEndereco(clienteId, corpo) {
  const dados = validarEndereco(corpo, { parcial: false });
  return emTransacao(async (db) => {
    await exigirEditavel(db, clienteId);
    if (dados.principal) await repo.desmarcarPrincipal(db, clienteId);
    const endereco = await repo.criarEndereco(db, { ...dados, principal: Boolean(dados.principal), cliente_id: clienteId });
    await repo.garantirPrincipal(db, clienteId);
    return repo.buscarEndereco(db, clienteId, endereco.id);
  });
}

export async function atualizarEndereco(clienteId, enderecoId, corpo) {
  const dados = validarEndereco(corpo, { parcial: true });
  return emTransacao(async (db) => {
    await exigirEditavel(db, clienteId);
    if (!(await repo.buscarEndereco(db, clienteId, enderecoId))) throw naoEncontrado('Endereço não encontrado');
    if (dados.principal) await repo.desmarcarPrincipal(db, clienteId);
    await repo.atualizarEndereco(db, enderecoId, dados);
    await repo.garantirPrincipal(db, clienteId);
    return repo.buscarEndereco(db, clienteId, enderecoId);
  });
}

export async function removerEndereco(clienteId, enderecoId) {
  await emTransacao(async (db) => {
    await exigirEditavel(db, clienteId);
    if (!(await repo.buscarEndereco(db, clienteId, enderecoId))) throw naoEncontrado('Endereço não encontrado');
    await repo.removerEndereco(db, enderecoId);
    await repo.garantirPrincipal(db, clienteId);
  });
}

/** LGPD, direito de acesso e portabilidade: tudo que a loja guarda do cliente. */
export async function exportar(id) {
  const cliente = await repo.buscar(pool, id);
  if (!cliente) throw naoEncontrado('Cliente não encontrado');
  return {
    exportado_em: new Date().toISOString(),
    cliente,
    enderecos: await repo.enderecos(pool, id),
    pedidos: await repo.pedidos(pool, id, { comItens: true }),
  };
}

/** LGPD, a pedido do titular: apaga os dados pessoais e mantém os pedidos. Não tem volta. */
export async function anonimizar(id) {
  return emTransacao(async (db) => {
    await exigirEditavel(db, id);
    return repo.anonimizar(db, id);
  });
}
