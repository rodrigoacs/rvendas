import { emTransacao, pool } from '../../db/pool.js';
import { dadosInvalidos, naoEncontrado } from '../../lib/erros.js';
import { lerPaginacao, respostaPaginada } from '../../lib/paginacao.js';
import { gerarHashSenha } from '../../lib/senha.js';
import { criarValidador } from '../../lib/validacao.js';
import * as sessoes from '../auth/repositorio.js';
import * as repo from './repositorio.js';

function validar(corpo, { parcial }) {
  const v = criarValidador(corpo, { parcial });
  v.texto('nome', { obrigatorio: true, max: 120 });
  v.texto('login', {
    obrigatorio: true,
    minusculas: true,
    formato: /^[a-z0-9._-]{3,40}$/,
    mensagemFormato: 'Use de 3 a 40 letras sem acento, números, ponto, hífen ou _',
  });
  v.opcao('papel', ['admin', 'operador'], { obrigatorio: true });
  if (parcial) v.booleano('ativo', { obrigatorio: true });
  // Senha não passa por v.texto: espaços no começo e no fim fazem parte dela.
  if (!parcial || corpo?.senha !== undefined) {
    const senha = corpo?.senha;
    if (typeof senha !== 'string' || senha.length < 8 || senha.length > 200) {
      v.erro('senha', 'Use de 8 a 200 caracteres');
    } else v.dados.senha = senha;
  }
  return v.finalizar();
}

async function comHashDaSenha({ senha, ...dados }) {
  return senha === undefined ? dados : { ...dados, senha_hash: await gerarHashSenha(senha) };
}

export async function listar(query) {
  const pag = lerPaginacao(query);
  return respostaPaginada(await repo.listar(pool, { q: query.q }, pag), pag);
}

export async function buscar(id) {
  const usuario = await repo.buscarPorId(pool, id);
  if (!usuario) throw naoEncontrado('Usuário não encontrado');
  return usuario;
}

export async function criar(corpo) {
  return repo.criar(pool, await comHashDaSenha(validar(corpo, { parcial: false })));
}

/** `quem` é o usuário logado e `sessaoId` a sessão dele, que nunca é derrubada aqui. */
export async function atualizar(id, corpo, { quem, sessaoId }) {
  const dados = validar(corpo, { parcial: true });
  if (Number(id) === quem.id) {
    if (dados.ativo === false) throw dadosInvalidos({ ativo: 'Você não pode desativar o próprio usuário' });
    if (dados.papel === 'operador') throw dadosInvalidos({ papel: 'Você não pode tirar o próprio acesso de admin' });
  }
  const comHash = await comHashDaSenha(dados);
  return emTransacao(async (db) => {
    const usuario = await repo.atualizar(db, id, comHash);
    if (!usuario) throw naoEncontrado('Usuário não encontrado');
    // Senha nova, desativação ou troca de papel valem na hora: as outras sessões caem.
    if (dados.senha !== undefined || dados.ativo === false || dados.papel !== undefined) {
      await sessoes.apagarDoUsuario(db, usuario.id, sessaoId);
    }
    return usuario;
  });
}
