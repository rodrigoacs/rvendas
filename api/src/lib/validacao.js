// Validação de entrada. Cada campo é lido e convertido por um método do validador; os erros se
// acumulam por campo e viram um 422 só, com todos os campos de uma vez.
//
//   const v = criarValidador(req.body, { parcial: true });   // parcial: PATCH
//   v.texto('nome', { obrigatorio: true, max: 120 });
//   v.decimal('preco', { min: 0, casas: 2 });
//   const dados = v.finalizar();                            // lança 422 se houver erro
//
// Os mesmos métodos aceitam texto de CSV ("12,5", "sim"), então a importação reaproveita as
// validações dos cadastros. Campo ausente fica fora de `dados`; campo vazio vira null.

import { dadosInvalidos } from './erros.js';
import { casasDecimais, lerDecimal } from './numeros.js';

/** GTIN (EAN-8, UPC-12, EAN-13, GTIN-14 e afins): 8 a 14 dígitos, o último é o verificador. */
export function gtinValido(codigo) {
  if (!/^\d{8,14}$/.test(codigo)) return false;
  const digitos = [...codigo].map(Number);
  const verificador = digitos.pop();
  // Da direita para a esquerda, os pesos alternam 3, 1, 3, 1...
  const soma = digitos.reverse().reduce((total, d, i) => total + d * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (soma % 10)) % 10 === verificador;
}

const todosIguais = (s) => /^(.)\1*$/.test(s);

export function cpfValido(cpf) {
  if (!/^\d{11}$/.test(cpf) || todosIguais(cpf)) return false;
  const d = [...cpf].map(Number);
  const dv = (n) => ((d.slice(0, n).reduce((s, x, i) => s + x * (n + 1 - i), 0) * 10) % 11) % 10;
  return dv(9) === d[9] && dv(10) === d[10];
}

/**
 * CNPJ numérico ou alfanumérico (Receita Federal, desde julho de 2026): 12 caracteres [0-9A-Z]
 * e 2 dígitos verificadores. Cada caractere vale o código ASCII menos 48, então para dígitos
 * o cálculo é o mesmo do CNPJ antigo.
 */
export function cnpjValido(cnpj) {
  if (!/^[0-9A-Z]{12}\d{2}$/.test(cnpj) || todosIguais(cnpj)) return false;
  const v = [...cnpj].map((c) => c.charCodeAt(0) - 48);
  const PESOS = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  // 1º dígito: 12 caracteres com os pesos 5..2,9..2. 2º dígito: 13 caracteres com 6..2,9..2.
  const dv = (n) => {
    const pesos = PESOS.slice(13 - n);
    const soma = v.slice(0, n).reduce((s, x, i) => s + x * pesos[i], 0);
    return soma % 11 < 2 ? 0 : 11 - (soma % 11);
  };
  return dv(12) === v[12] && dv(13) === v[13];
}

const vazio = (v) => v === undefined || v === null || (typeof v === 'string' && v.trim() === '');
const apenasDigitos = (v) => String(v).replace(/[\s.\-/()]/g, '');

export function criarValidador(entrada, { parcial = false } = {}) {
  const corpo = entrada && typeof entrada === 'object' ? entrada : {};
  const erros = {};
  const dados = {};

  function campo(nome, { obrigatorio = false, padrao } = {}, converter = (v) => v) {
    const presente = Object.hasOwn(corpo, nome);
    const valor = corpo[nome];
    if (vazio(valor)) {
      if (obrigatorio && (!parcial || presente)) erros[nome] = 'Obrigatório';
      else if (presente) dados[nome] = null;
      else if (!parcial && padrao !== undefined) dados[nome] = padrao;
      return dados[nome];
    }
    try {
      dados[nome] = converter(valor);
    } catch (erro) {
      erros[nome] = erro.message;
    }
    return dados[nome];
  }

  const api = {
    texto(nome, opcoes = {}) {
      return campo(nome, opcoes, (v) => {
        if (typeof v === 'object') throw new Error('Deve ser texto');
        let s = String(v).trim();
        if (opcoes.maiusculas) s = s.toUpperCase();
        if (opcoes.minusculas) s = s.toLowerCase();
        if (opcoes.min && s.length < opcoes.min) throw new Error(`Mínimo de ${opcoes.min} caracteres`);
        if (opcoes.max && s.length > opcoes.max) throw new Error(`Máximo de ${opcoes.max} caracteres`);
        if (opcoes.formato && !opcoes.formato.test(s)) throw new Error(opcoes.mensagemFormato ?? 'Formato inválido');
        return s;
      });
    },

    email(nome, opcoes = {}) {
      return campo(nome, opcoes, (v) => {
        const s = String(v).trim().toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) || s.length > 200) throw new Error('E-mail inválido');
        return s;
      });
    },

    /** Só dígitos, aceitando máscara (pontos, traços, barras, espaços, parênteses). */
    digitos(nome, { tamanhos, ...opcoes } = {}) {
      return campo(nome, opcoes, (v) => {
        const s = apenasDigitos(v);
        if (!/^\d+$/.test(s)) throw new Error('Deve conter só números');
        if (tamanhos && !tamanhos.includes(s.length)) {
          throw new Error(`Deve ter ${tamanhos.join(' ou ')} dígitos`);
        }
        if (opcoes.verificar && !opcoes.verificar(s)) throw new Error(opcoes.mensagemVerificacao ?? 'Inválido');
        return s;
      });
    },

    inteiro(nome, opcoes = {}) {
      return campo(nome, opcoes, (v) => {
        const n = typeof v === 'number' ? v : Number(String(v).trim());
        if (!Number.isInteger(n)) throw new Error('Deve ser um número inteiro');
        if (opcoes.min !== undefined && n < opcoes.min) throw new Error(`Mínimo ${opcoes.min}`);
        if (opcoes.max !== undefined && n > opcoes.max) throw new Error(`Máximo ${opcoes.max}`);
        return n;
      });
    },

    id(nome, opcoes = {}) {
      return api.inteiro(nome, { min: 1, ...opcoes });
    },

    decimal(nome, opcoes = {}) {
      return campo(nome, opcoes, (v) => {
        const n = lerDecimal(v);
        if (opcoes.casas !== undefined && casasDecimais(n) > opcoes.casas) {
          throw new Error(`No máximo ${opcoes.casas} casas decimais`);
        }
        if (opcoes.min !== undefined && n < opcoes.min) throw new Error(`Mínimo ${opcoes.min}`);
        if (opcoes.maiorQue !== undefined && n <= opcoes.maiorQue) throw new Error(`Deve ser maior que ${opcoes.maiorQue}`);
        if (opcoes.max !== undefined && n > opcoes.max) throw new Error(`Máximo ${opcoes.max}`);
        if (opcoes.diferenteDeZero && n === 0) throw new Error('Não pode ser zero');
        return n;
      });
    },

    booleano(nome, opcoes = {}) {
      return campo(nome, opcoes, (v) => {
        if (typeof v === 'boolean') return v;
        const s = String(v).trim().toLowerCase();
        if (['true', '1', 'sim', 's'].includes(s)) return true;
        if (['false', '0', 'nao', 'não', 'n'].includes(s)) return false;
        throw new Error('Deve ser verdadeiro ou falso');
      });
    },

    opcao(nome, valores, opcoes = {}) {
      return campo(nome, opcoes, (v) => {
        const s = opcoes.maiusculas ? String(v).trim().toUpperCase() : String(v).trim();
        if (!valores.includes(s)) throw new Error(`Use um destes: ${valores.join(', ')}`);
        return s;
      });
    },

    /** Data no formato AAAA-MM-DD. */
    data(nome, opcoes = {}) {
      return campo(nome, opcoes, (v) => {
        const s = String(v).trim();
        const d = new Date(`${s}T00:00:00Z`);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s) {
          throw new Error('Data inválida (use AAAA-MM-DD)');
        }
        return s;
      });
    },

    erro(nome, mensagem) {
      erros[nome] = mensagem;
    },

    dados,
    erros,

    /** Devolve os dados ou lança 422 com todos os erros. */
    finalizar() {
      if (Object.keys(erros).length) throw dadosInvalidos(erros);
      return dados;
    },
  };
  return api;
}

/**
 * Valida cada item de uma lista com `validarItem` (que lança 422) e junta os erros num 422 só,
 * com os campos prefixados: { 'enderecos.0.cep': '...' }.
 */
export function validarLista(lista, prefixo, validarItem) {
  const erros = {};
  const itens = (Array.isArray(lista) ? lista : []).map((item, i) => {
    try {
      return validarItem(item);
    } catch (erro) {
      if (!erro.campos) throw erro;
      for (const [campo, msg] of Object.entries(erro.campos)) erros[`${prefixo}.${i}.${campo}`] = msg;
    }
  });
  if (Object.keys(erros).length) throw dadosInvalidos(erros);
  return itens;
}
