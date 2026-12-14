// Validação de entrada. Cada campo é lido e convertido por um método do validador; os erros se
// acumulam por campo e viram um 422 só, com todos os campos de uma vez.
//
//   const v = createValidator(req.body, { partial: true });   // partial: PATCH
//   v.text('name', { required: true, max: 120 });
//   v.decimal('price', { min: 0, places: 2 });
//   const data = v.finish();                                 // lança 422 se houver erro
//
// Os métodos aceitam número ou texto ("12,5", "sim"). Campo ausente fica fora de `data`; campo
// vazio vira null.

import { invalidData } from './errors.js';
import { decimalPlaces, parseDecimal } from './numbers.js';

/** GTIN (EAN-8, UPC-12, EAN-13, GTIN-14 e afins): 8 a 14 dígitos, o último é o verificador. */
export function isValidGtin(code) {
  if (!/^\d{8,14}$/.test(code)) return false;
  const digits = [...code].map(Number);
  const check = digits.pop();
  // Da direita para a esquerda, os pesos alternam 3, 1, 3, 1...
  const sum = digits.reverse().reduce((total, d, i) => total + d * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === check;
}

const allSame = (s) => /^(.)\1*$/.test(s);

export function isValidCpf(cpf) {
  if (!/^\d{11}$/.test(cpf) || allSame(cpf)) return false;
  const d = [...cpf].map(Number);
  const dv = (n) => ((d.slice(0, n).reduce((s, x, i) => s + x * (n + 1 - i), 0) * 10) % 11) % 10;
  return dv(9) === d[9] && dv(10) === d[10];
}

/**
 * CNPJ numérico ou alfanumérico (Receita Federal, desde julho de 2026): 12 caracteres [0-9A-Z]
 * e 2 dígitos verificadores. Cada caractere vale o código ASCII menos 48, então para dígitos
 * o cálculo é o mesmo do CNPJ antigo.
 */
export function isValidCnpj(cnpj) {
  if (!/^[0-9A-Z]{12}\d{2}$/.test(cnpj) || allSame(cnpj)) return false;
  const v = [...cnpj].map((c) => c.charCodeAt(0) - 48);
  const WEIGHTS = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  // 1º dígito: 12 caracteres com os pesos 5..2,9..2. 2º dígito: 13 caracteres com 6..2,9..2.
  const dv = (n) => {
    const weights = WEIGHTS.slice(13 - n);
    const sum = v.slice(0, n).reduce((s, x, i) => s + x * weights[i], 0);
    return sum % 11 < 2 ? 0 : 11 - (sum % 11);
  };
  return dv(12) === v[12] && dv(13) === v[13];
}

const isEmpty = (v) => v === undefined || v === null || (typeof v === 'string' && v.trim() === '');
const onlyDigits = (v) => String(v).replace(/[\s.\-/()]/g, '');

export function createValidator(input, { partial = false } = {}) {
  const body = input && typeof input === 'object' ? input : {};
  const errors = {};
  const data = {};

  function field(name, { required = false, fallback } = {}, convert = (v) => v) {
    const present = Object.hasOwn(body, name);
    const value = body[name];
    if (isEmpty(value)) {
      if (required && (!partial || present)) errors[name] = 'Obrigatório';
      else if (present) data[name] = null;
      else if (!partial && fallback !== undefined) data[name] = fallback;
      return data[name];
    }
    try {
      data[name] = convert(value);
    } catch (error) {
      errors[name] = error.message;
    }
    return data[name];
  }

  const api = {
    text(name, options = {}) {
      return field(name, options, (v) => {
        if (typeof v === 'object') throw new Error('Deve ser texto');
        let s = String(v).trim();
        if (options.uppercase) s = s.toUpperCase();
        if (options.lowercase) s = s.toLowerCase();
        if (options.min && s.length < options.min) throw new Error(`Mínimo de ${options.min} caracteres`);
        if (options.max && s.length > options.max) throw new Error(`Máximo de ${options.max} caracteres`);
        if (options.format && !options.format.test(s)) throw new Error(options.formatMessage ?? 'Formato inválido');
        return s;
      });
    },

    email(name, options = {}) {
      return field(name, options, (v) => {
        const s = String(v).trim().toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) || s.length > 200) throw new Error('E-mail inválido');
        return s;
      });
    },

    /** Só dígitos, aceitando máscara (pontos, traços, barras, espaços, parênteses). */
    digits(name, { lengths, ...options } = {}) {
      return field(name, options, (v) => {
        const s = onlyDigits(v);
        if (!/^\d+$/.test(s)) throw new Error('Deve conter só números');
        if (lengths && !lengths.includes(s.length)) {
          throw new Error(`Deve ter ${lengths.join(' ou ')} dígitos`);
        }
        if (options.check && !options.check(s)) throw new Error(options.checkMessage ?? 'Inválido');
        return s;
      });
    },

    integer(name, options = {}) {
      return field(name, options, (v) => {
        const n = typeof v === 'number' ? v : Number(String(v).trim());
        if (!Number.isInteger(n)) throw new Error('Deve ser um número inteiro');
        if (options.min !== undefined && n < options.min) throw new Error(`Mínimo ${options.min}`);
        if (options.max !== undefined && n > options.max) throw new Error(`Máximo ${options.max}`);
        return n;
      });
    },

    id(name, options = {}) {
      return api.integer(name, { min: 1, ...options });
    },

    decimal(name, options = {}) {
      return field(name, options, (v) => {
        const n = parseDecimal(v);
        if (options.places !== undefined && decimalPlaces(n) > options.places) {
          throw new Error(`No máximo ${options.places} casas decimais`);
        }
        if (options.min !== undefined && n < options.min) throw new Error(`Mínimo ${options.min}`);
        if (options.greaterThan !== undefined && n <= options.greaterThan) throw new Error(`Deve ser maior que ${options.greaterThan}`);
        if (options.max !== undefined && n > options.max) throw new Error(`Máximo ${options.max}`);
        if (options.nonZero && n === 0) throw new Error('Não pode ser zero');
        return n;
      });
    },

    boolean(name, options = {}) {
      return field(name, options, (v) => {
        if (typeof v === 'boolean') return v;
        const s = String(v).trim().toLowerCase();
        if (['true', '1', 'sim', 's'].includes(s)) return true;
        if (['false', '0', 'nao', 'não', 'n'].includes(s)) return false;
        throw new Error('Deve ser verdadeiro ou falso');
      });
    },

    option(name, values, options = {}) {
      return field(name, options, (v) => {
        const s = options.uppercase ? String(v).trim().toUpperCase() : String(v).trim();
        if (!values.includes(s)) throw new Error(`Use um destes: ${(options.labels ?? values).join(', ')}`);
        return s;
      });
    },

    /** Data no formato AAAA-MM-DD. */
    date(name, options = {}) {
      return field(name, options, (v) => {
        const s = String(v).trim();
        const d = new Date(`${s}T00:00:00Z`);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s) {
          throw new Error('Data inválida (use AAAA-MM-DD)');
        }
        return s;
      });
    },

    error(name, message) {
      errors[name] = message;
    },

    data,
    errors,

    /** Devolve os dados ou lança 422 com todos os erros. */
    finish() {
      if (Object.keys(errors).length) throw invalidData(errors);
      return data;
    },
  };
  return api;
}

/**
 * Valida cada item de uma lista com `validateItem` (que lança 422) e junta os erros num 422 só,
 * com os campos prefixados: { 'addresses.0.postal_code': '...' }.
 */
export function validateList(list, prefix, validateItem) {
  const errors = {};
  const items = (Array.isArray(list) ? list : []).map((item, i) => {
    try {
      return validateItem(item);
    } catch (error) {
      if (!error.fields) throw error;
      for (const [field, msg] of Object.entries(error.fields)) errors[`${prefix}.${i}.${field}`] = msg;
    }
  });
  if (Object.keys(errors).length) throw invalidData(errors);
  return items;
}
