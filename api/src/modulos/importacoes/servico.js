// Importação em 2 passos (SPEC, seção 4): o upload só valida e grava em importacao_linhas;
// aplicar grava de verdade, numa transação, só as linhas ok.

import { emTransacao, pool } from '../../db/pool.js';
import { decodificar, lerCsv } from '../../lib/csv.js';
import { ErroApi, conflito, dadosInvalidos, naoEncontrado } from '../../lib/erros.js';
import { lerPaginacao, respostaPaginada } from '../../lib/paginacao.js';
import { criarValidador } from '../../lib/validacao.js';
import * as clientesRepo from '../clientes/repositorio.js';
import { validarCliente, validarEndereco } from '../clientes/servico.js';
import { inserirMovimentacao, travarComSaldo } from '../estoque/repositorio.js';
import * as inventariosRepo from '../inventarios/repositorio.js';
import * as produtosRepo from '../produtos/repositorio.js';
import { validarProduto } from '../produtos/servico.js';
import * as repo from './repositorio.js';

// Cabeçalho do arquivo (sem acento, minúsculo, com _) → campo do rvendas.
const SINONIMOS = {
  produtos: {
    legado_codigo: ['codigo', 'cod', 'cod_produto', 'codigo_produto', 'codproduto', 'codigo_erp', 'id_erp', 'legado_codigo'],
    sku: ['sku', 'referencia', 'ref', 'codigo_interno'],
    ean: ['ean', 'ean13', 'gtin', 'codigo_barras', 'codigo_de_barras', 'cod_barras', 'codbarras'],
    nome: ['nome', 'descricao', 'produto', 'desc', 'descricao_produto', 'nome_produto'],
    descricao: ['descricao_longa', 'detalhes'],
    marca: ['marca', 'fabricante'],
    unidade: ['unidade', 'un', 'und', 'unid', 'unidade_medida'],
    ncm: ['ncm', 'classificacao_fiscal'],
    preco: ['preco', 'preco_venda', 'preco_de_venda', 'valor', 'valor_venda', 'pv'],
    custo: ['custo', 'preco_custo', 'preco_de_custo', 'valor_custo', 'custo_unitario', 'pc'],
    quantidade: ['quantidade', 'qtd', 'qtde', 'estoque', 'estoque_atual', 'saldo', 'qtd_estoque'],
    peso_kg: ['peso', 'peso_kg', 'peso_bruto'],
    altura_cm: ['altura', 'altura_cm'],
    largura_cm: ['largura', 'largura_cm'],
    comprimento_cm: ['comprimento', 'comprimento_cm', 'profundidade'],
    estoque_reserva_balcao: ['reserva', 'reserva_balcao'],
    categoria: ['categoria', 'grupo', 'departamento', 'secao'],
  },
  contagem: {
    codigo: ['codigo', 'cod', 'codigo_barras', 'cod_barras'],
    sku: ['sku', 'referencia'],
    ean: ['ean', 'gtin'],
    quantidade: ['quantidade', 'qtd', 'qtde', 'contado', 'contagem'],
    setor: ['setor', 'local', 'corredor'],
  },
  clientes: {
    legado_codigo: ['codigo', 'cod', 'cod_cliente', 'codigo_cliente', 'id_erp', 'legado_codigo'],
    tipo: ['tipo', 'tipo_pessoa', 'pessoa'],
    documento: ['documento', 'cpf', 'cnpj', 'cpf_cnpj', 'cnpj_cpf'],
    nome: ['nome', 'razao_social', 'cliente', 'nome_cliente'],
    nome_fantasia: ['fantasia', 'nome_fantasia'],
    inscricao_estadual: ['ie', 'inscricao_estadual', 'insc_estadual'],
    email: ['email', 'e_mail'],
    telefone: ['telefone', 'fone', 'tel'],
    celular: ['celular', 'cel', 'whatsapp'],
    observacoes: ['observacoes', 'obs'],
    cep: ['cep'],
    logradouro: ['logradouro', 'endereco', 'rua'],
    numero: ['numero', 'num', 'nro'],
    complemento: ['complemento'],
    bairro: ['bairro'],
    cidade: ['cidade', 'municipio'],
    uf: ['uf', 'estado'],
  },
};
const CAMPOS_ENDERECO = ['cep', 'logradouro', 'numero', 'complemento', 'bairro', 'cidade', 'uf'];

const normalizarCabecalho = (h) =>
  h.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');

/** { reconhecidas: { 'Preço': 'preco' }, ignoradas: ['Obs interna'] } */
function mapearColunas(cabecalhos, origem) {
  const indice = new Map(Object.entries(SINONIMOS[origem]).flatMap(([campo, nomes]) => nomes.map((n) => [n, campo])));
  const reconhecidas = {};
  const ignoradas = [];
  for (const h of cabecalhos) {
    const campo = indice.get(normalizarCabecalho(h));
    if (campo && !Object.values(reconhecidas).includes(campo)) reconhecidas[h] = campo;
    else if (h.trim()) ignoradas.push(h);
  }
  return { reconhecidas, ignoradas };
}

/** Roda as validações e junta os erros de todas, em vez de parar na primeira. */
function coletarErros(...validacoes) {
  const erros = {};
  const resultados = validacoes.map((fn) => {
    try {
      return fn();
    } catch (erro) {
      if (!(erro instanceof ErroApi)) throw erro;
      Object.assign(erros, erro.campos ?? { linha: erro.message });
    }
  });
  if (Object.keys(erros).length) throw dadosInvalidos(erros);
  return resultados;
}

/** Marca chaves repetidas dentro do mesmo arquivo. */
function criarVistos() {
  const vistos = new Map();
  return (campo, valor, numero) => {
    if (!valor) return;
    const chave = `${campo}:${valor}`;
    if (vistos.has(chave)) throw dadosInvalidos({ [campo]: `Repetido no arquivo (linha ${vistos.get(chave)})` });
    vistos.set(chave, numero);
  };
}

const indexar = (linhas, campo) => new Map(linhas.filter((l) => l[campo]).map((l) => [l[campo], l]));
const somenteDocumento = (d) => d?.replace(/[\s.\-/]/g, '').toUpperCase();

// Cada origem: `preparar` carrega o que a validação precisa do banco; `validar` devolve os dados
// normalizados de uma linha (ou lança 422); `aplicar` grava uma linha ok.
const ORIGENS = {
  produtos: {
    async preparar(db) {
      const chaves = await repo.chavesDeProdutos(db);
      return { porLegado: indexar(chaves, 'legado_codigo'), porSku: indexar(chaves, 'sku'), porEan: indexar(chaves, 'ean'), visto: criarVistos() };
    },
    validar({ quantidade, categoria, ...campos }, ctx, numero) {
      const existente = ctx.porLegado.get(campos.legado_codigo) ?? ctx.porSku.get(campos.sku);
      if (!campos.sku && !existente && campos.legado_codigo) campos.sku = `LEG-${campos.legado_codigo}`;
      const [dados, extras] = coletarErros(
        () => validarProduto(campos, { parcial: Boolean(existente) }),
        () => {
          const v = criarValidador({ quantidade, categoria });
          v.decimal('quantidade', { casas: 3, min: -999_999_999, max: 999_999_999 });
          v.texto('categoria', { max: 80 });
          return v.finalizar();
        },
        () => {
          const donoEan = ctx.porEan.get(campos.ean);
          if (donoEan && donoEan.id !== existente?.id) throw dadosInvalidos({ ean: `Já usado por ${donoEan.sku}` });
          ctx.visto('legado_codigo', campos.legado_codigo, numero);
          ctx.visto('sku', campos.sku, numero);
          ctx.visto('ean', campos.ean, numero);
        },
      );
      return { ...dados, ...extras };
    },
    async aplicar(db, { quantidade, categoria, ...campos }, { importacaoId, usuarioId }) {
      if (categoria) campos.categoria_id = await repo.categoriaPorNome(db, categoria);
      const { rows } = await db.query('SELECT id FROM produtos WHERE legado_codigo = $1 OR sku = $2 ORDER BY (legado_codigo = $1) DESC LIMIT 1', [campos.legado_codigo ?? null, campos.sku ?? null]);
      const { id } = rows[0] ? await produtosRepo.atualizar(db, rows[0].id, campos) : await produtosRepo.criar(db, campos);
      if (quantidade === undefined) return;
      const { saldo } = (await travarComSaldo(db, [Number(id)])).get(Number(id));
      const diferenca = Math.round((quantidade - saldo) * 1000) / 1000;
      if (diferenca) {
        await inserirMovimentacao(db, { produto_id: id, tipo: 'importacao', quantidade: diferenca, importacao_id: importacaoId, usuario_id: usuarioId });
      }
    },
  },

  contagem: {
    async preparar(db) {
      const inventario = await inventariosRepo.buscarAberto(db);
      if (!inventario) throw dadosInvalidos({ origem: 'Abra um inventário antes de importar a contagem' });
      const ativos = (await repo.chavesDeProdutos(db)).filter((p) => p.ativo);
      return { inventario, porSku: indexar(ativos, 'sku'), porEan: indexar(ativos, 'ean'), visto: criarVistos() };
    },
    validar({ codigo, sku, ean, ...resto }, ctx, numero) {
      const v = criarValidador(resto);
      const busca = ean ?? sku ?? codigo;
      const produto = busca && (ctx.porEan.get(busca) ?? ctx.porSku.get(busca));
      if (!busca) v.erro('codigo', 'Informe o SKU ou o EAN');
      else if (!produto) v.erro('codigo', `Produto ${busca} não encontrado ou inativo`);
      v.decimal('quantidade', { obrigatorio: true, min: 0, casas: 3, max: 999_999_999 });
      v.texto('setor', { max: 60 });
      const dados = v.finalizar();
      ctx.visto('codigo', String(produto.id), numero);
      return { produto_id: produto.id, ...dados };
    },
    async aplicar(db, dados, { inventarioId, usuarioId }) {
      await inventariosRepo.contar(db, { inventarioId, produtoId: dados.produto_id, quantidade: dados.quantidade, setor: dados.setor ?? null, usuarioId });
    },
  },

  clientes: {
    async preparar(db) {
      const chaves = (await repo.chavesDeClientes(db)).filter((c) => !c.anonimizado_em);
      return { porLegado: indexar(chaves, 'legado_codigo'), porDocumento: indexar(chaves, 'documento'), visto: criarVistos() };
    },
    validar(linha, ctx, numero) {
      const endereco = Object.fromEntries(CAMPOS_ENDERECO.filter((c) => linha[c]).map((c) => [c, linha[c]]));
      const campos = Object.fromEntries(Object.entries(linha).filter(([c]) => !CAMPOS_ENDERECO.includes(c)));
      const documento = somenteDocumento(campos.documento);
      const existente = ctx.porLegado.get(campos.legado_codigo) ?? ctx.porDocumento.get(documento);
      // ERP costuma mandar F/J ou Física/Jurídica. Sem tipo, deduz pelo documento; sem os dois,
      // mantém o tipo do cliente que já existe.
      const tipo = { F: 'PF', J: 'PJ' }[campos.tipo?.trim().toUpperCase()[0]];
      campos.tipo = tipo ?? (documento ? (documento.length === 14 ? 'PJ' : 'PF') : (existente?.tipo ?? 'PF'));
      const [dados, end] = coletarErros(
        () => validarCliente(campos, { parcial: Boolean(existente), atual: existente }),
        () => (Object.keys(endereco).length ? validarEndereco(endereco, { parcial: false }) : undefined),
        () => {
          ctx.visto('legado_codigo', campos.legado_codigo, numero);
          ctx.visto('documento', documento, numero);
        },
      );
      return { ...dados, ...(end && { endereco: end }) };
    },
    async aplicar(db, { endereco, ...dados }) {
      const { rows } = await db.query(
        'SELECT id FROM clientes WHERE (legado_codigo = $1 OR documento = $2) AND anonimizado_em IS NULL ORDER BY (legado_codigo = $1) DESC LIMIT 1',
        [dados.legado_codigo ?? null, dados.documento ?? null],
      );
      const { id } = rows[0] ? await clientesRepo.atualizar(db, rows[0].id, dados) : await clientesRepo.criar(db, dados);
      if (!endereco) return;
      const principal = (await clientesRepo.enderecos(db, id)).find((e) => e.principal);
      if (principal) await clientesRepo.atualizarEndereco(db, principal.id, endereco);
      else await clientesRepo.criarEndereco(db, { ...endereco, cliente_id: id, principal: true });
    },
  },
};

async function resumo(db, id) {
  const importacao = await repo.buscar(db, id);
  if (!importacao) throw naoEncontrado('Importação não encontrada');
  const primeira = await repo.primeiraLinha(db, id);
  return {
    ...importacao,
    colunas: mapearColunas(Object.keys(primeira?.dados_originais ?? {}), importacao.origem),
    erros: await repo.linhas(db, id, 'erro', 500),
    amostra: await repo.linhas(db, id, 'ok', 10),
  };
}

export async function listar(query) {
  const pag = lerPaginacao(query);
  return respostaPaginada(await repo.listar(pool, pag), pag);
}

export const buscar = (id) => resumo(pool, id);

/** Passo 1: lê, normaliza e valida. Não toca em produtos, clientes nem estoque. */
export async function importar(buffer, { origem, arquivo }, usuario) {
  if (!ORIGENS[origem]) throw dadosInvalidos({ origem: `Use um destes: ${Object.keys(ORIGENS).join(', ')}` });
  if (!buffer?.length) throw dadosInvalidos({ arquivo: 'Envie o arquivo CSV no corpo da requisição' });

  const { texto, codificacao } = decodificar(buffer);
  const { separador, linhas: [cabecalhos = [], ...registros] } = lerCsv(texto);
  const { reconhecidas } = mapearColunas(cabecalhos, origem);
  if (!Object.keys(reconhecidas).length) throw dadosInvalidos({ arquivo: 'Nenhuma coluna do cabeçalho foi reconhecida' });

  const config = ORIGENS[origem];
  const ctx = await config.preparar(pool);
  const linhas = registros.map((celulas, i) => {
    const numero = i + 2; // a linha 1 é o cabeçalho, como o usuário vê na planilha
    const dados_originais = Object.fromEntries(cabecalhos.map((h, k) => [h, celulas[k] ?? '']));
    const linha = {};
    cabecalhos.forEach((h, k) => {
      const valor = celulas[k]?.trim();
      if (reconhecidas[h] && valor) linha[reconhecidas[h]] = valor;
    });
    if (!Object.keys(linha).length) return { numero, status: 'ignorada', dados_originais };
    try {
      return { numero, status: 'ok', dados_originais, dados: config.validar(linha, ctx, numero) };
    } catch (erro) {
      if (!(erro instanceof ErroApi)) throw erro;
      return { numero, status: 'erro', dados_originais, erros: erro.campos ?? { linha: erro.message } };
    }
  });

  const contar = (status) => linhas.filter((l) => l.status === status).length;
  return emTransacao(async (db) => {
    const id = await repo.criar(db, {
      origem, arquivo_nome: arquivo ?? null, codificacao, separador, inventario_id: ctx.inventario?.id ?? null,
      total_linhas: linhas.length, linhas_ok: contar('ok'), linhas_erro: contar('erro'), linhas_ignoradas: contar('ignorada'),
      usuario_id: usuario.id,
    });
    if (linhas.length) await repo.inserirLinhas(db, id, linhas);
    return resumo(db, id);
  });
}

/** Passo 2: grava as linhas ok numa transação. Qualquer falha desfaz tudo e diz a linha. */
export async function aplicar(id, usuario) {
  return emTransacao(async (db) => {
    const importacao = await repo.buscar(db, id, { travar: true });
    if (!importacao) throw naoEncontrado('Importação não encontrada');
    if (importacao.status !== 'validada') throw conflito('Esta importação já foi aplicada');
    if (importacao.inventario_id) {
      const inventario = await inventariosRepo.buscar(db, importacao.inventario_id, { travar: 'ler' });
      if (inventario.status !== 'aberto') throw conflito(`O inventário nº ${inventario.id} não está mais aberto`);
    }
    const contexto = { importacaoId: importacao.id, inventarioId: importacao.inventario_id, usuarioId: usuario.id };
    for (const linha of await repo.linhas(db, id, 'ok')) {
      try {
        await ORIGENS[importacao.origem].aplicar(db, linha.dados, contexto);
      } catch (erro) {
        const motivo = erro.detail ?? erro.message;
        throw conflito(`Linha ${linha.numero}: ${motivo}. Nada foi gravado.`, erro.campos);
      }
    }
    await repo.marcarAplicada(db, id, usuario.id);
    return resumo(db, id);
  });
}
