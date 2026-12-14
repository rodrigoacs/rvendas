import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { iniciarApp } from '../test-apoio/app.js';

let ctx;
let admin;
before(async () => {
  ctx = await iniciarApp();
  admin = await ctx.entrarComo('admin');
});
after(() => ctx.encerrar());

const fixture = (nome) => readFile(new URL(`fixtures/${nome}`, import.meta.url));

/** Manda o arquivo cru no corpo, como a tela faz com o File. */
async function enviar(origem, corpo, quem = admin) {
  const resposta = await fetch(`${ctx.base}/api/importacoes?origem=${origem}&arquivo=teste.csv`, {
    method: 'POST',
    headers: { cookie: quem.cookie, 'content-type': 'text/csv' },
    body: corpo,
  });
  return { status: resposta.status, corpo: await resposta.json() };
}
const aplicar = (id) => admin.requisitar(`/api/importacoes/${id}/aplicar`, { metodo: 'POST' });
const produtoPorSku = async (sku) => (await admin.requisitar(`/api/produtos/codigo/${sku}`)).corpo;

describe('importação de produtos do ERP', () => {
  let importacao;

  it('só o admin importa', async () => {
    const operador = await ctx.entrarComo('operador');
    assert.equal((await enviar('produtos', await fixture('produtos-erp.csv'), operador)).status, 403);
  });

  it('valida um CSV em Latin-1 com ; e vírgula decimal sem gravar nada', async () => {
    const r = await enviar('produtos', await fixture('produtos-erp.csv'));
    assert.equal(r.status, 201);
    importacao = r.corpo;
    assert.deepEqual(
      [importacao.status, importacao.codificacao, importacao.separador, importacao.linhas_ok, importacao.linhas_erro, importacao.linhas_ignoradas],
      ['validada', 'latin1', ';', 4, 3, 1],
    );
    assert.deepEqual(importacao.colunas.ignoradas, ['Obs interna']);
    assert.equal(importacao.colunas.reconhecidas['Preço Venda'], 'preco');
    assert.deepEqual(
      importacao.erros.map((e) => [e.numero, Object.keys(e.erros).sort().join()]),
      [[6, 'ean'], [7, 'legado_codigo'], [8, 'nome,sku']],
    );
    const tubo = importacao.amostra.find((l) => l.dados.legado_codigo === '1002');
    assert.deepEqual([tubo.dados.nome, tubo.dados.sku, tubo.dados.quantidade], ['Tubo PVC soldável 25mm; barra 6m', 'LEG-1002', 35.5]);
    assert.equal((await admin.requisitar('/api/produtos?q=cimento')).corpo.total, 0);
  });

  it('aplica: cria produtos, categorias e o estoque como movimentação', async () => {
    const r = await aplicar(importacao.id);
    assert.equal(r.status, 200);
    assert.equal(r.corpo.status, 'aplicada');

    const cimento = await produtoPorSku('LEG-1001');
    assert.deepEqual([cimento.nome, cimento.preco, cimento.custo, cimento.saldo, cimento.categoria, cimento.ncm], ['Cimento CP-II 50kg', 38.9, 29.5, 120, 'Cimento e Argamassa', '25232910']);
    assert.equal((await produtoPorSku('LEG-1003')).saldo, 12.25);
    assert.equal((await produtoPorSku('LEG-1005')).saldo, -3);
    const movs = (await admin.requisitar(`/api/estoque/movimentacoes?produto_id=${cimento.id}`)).corpo.itens;
    assert.deepEqual(movs.map((m) => [m.tipo, m.quantidade]), [['importacao', 120]]);

    assert.equal((await aplicar(importacao.id)).status, 409);
  });

  it('reimportar o mesmo arquivo atualiza sem duplicar e só lança a diferença de estoque', async () => {
    const cimento = await produtoPorSku('LEG-1001');
    await admin.requisitar('/api/estoque/movimentacoes', { metodo: 'POST', corpo: { produto_id: cimento.id, tipo: 'saida', quantidade: 20 } });

    const r = await enviar('produtos', await fixture('produtos-erp.csv'));
    assert.equal(r.corpo.linhas_ok, 4);
    await aplicar(r.corpo.id);
    assert.equal((await admin.requisitar('/api/produtos?q=LEG-1001')).corpo.total, 1);
    const movs = (await admin.requisitar(`/api/estoque/movimentacoes?produto_id=${cimento.id}`)).corpo.itens;
    assert.deepEqual(movs.map((m) => [m.tipo, m.quantidade]), [['importacao', 20], ['saida', -20], ['importacao', 120]]);
  });

  it('recusa arquivo vazio, origem inválida e cabeçalho que não reconhece', async () => {
    assert.equal((await enviar('produtos', '')).status, 422);
    assert.equal((await enviar('fornecedores', 'a;b\n1;2')).status, 422);
    const r = await enviar('produtos', 'coluna_x;coluna_y\n1;2');
    assert.equal(r.status, 422);
    assert.match(r.corpo.erro.campos.arquivo, /Nenhuma coluna/);
  });
});

describe('importação de contagem', () => {
  it('exige inventário aberto e lança os itens nele', async () => {
    assert.equal((await enviar('contagem', await fixture('contagem.csv'))).status, 422);

    const inv = (await admin.requisitar('/api/inventarios', { metodo: 'POST', corpo: {} })).corpo.id;
    const r = await enviar('contagem', await fixture('contagem.csv'));
    assert.deepEqual([r.corpo.codificacao, r.corpo.separador, r.corpo.linhas_ok, r.corpo.linhas_erro], ['utf-8', ',', 2, 2]);
    await aplicar(r.corpo.id);

    const itens = (await admin.requisitar(`/api/inventarios/${inv}`)).corpo.itens;
    assert.deepEqual(itens.map((i) => [i.sku, i.contado, i.setor]).sort(), [['LEG-1001', 118, 'Depósito'], ['LEG-1002', 35.5, 'Pátio']]);
  });
});

describe('importação de clientes', () => {
  it('importa PF e PJ com endereço, sem duplicar ao reimportar', async () => {
    const r = await enviar('clientes', await fixture('clientes-erp.csv'));
    assert.deepEqual([r.corpo.linhas_ok, r.corpo.linhas_erro], [3, 2]);
    assert.deepEqual(r.corpo.erros.map((e) => [e.numero, Object.keys(e.erros).sort().join()]), [[5, 'documento'], [6, 'cidade,uf']]);
    await aplicar(r.corpo.id);

    const busca = (await admin.requisitar('/api/clientes?q=Construtora')).corpo.itens[0];
    const pj = (await admin.requisitar(`/api/clientes/${busca.id}`)).corpo;
    assert.deepEqual([pj.tipo, pj.documento, pj.enderecos[0].uf, pj.enderecos[0].principal], ['PJ', '11222333000181', 'MG', true]);
    const maria = (await admin.requisitar('/api/clientes?q=Maria Ficticia')).corpo.itens[0];
    assert.equal(maria.telefone, '3137310000');

    const de_novo = await enviar('clientes', await fixture('clientes-erp.csv'));
    await aplicar(de_novo.corpo.id);
    assert.equal((await admin.requisitar('/api/clientes?q=Construtora')).corpo.total, 1);
    assert.equal((await admin.requisitar(`/api/clientes/${busca.id}`)).corpo.enderecos.length, 1);
  });
});
