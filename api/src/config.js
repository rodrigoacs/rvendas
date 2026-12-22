import { resolve } from 'node:path';

function required(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Variável de ambiente ${name} não definida`);
  return value;
}

function number(name, fallback) {
  const value = process.env[name];
  if (value === undefined || value === '') return fallback;
  const n = Number(value);
  if (!Number.isFinite(n)) throw new Error(`Variável de ambiente ${name} não é um número: ${value}`);
  return n;
}

export const config = {
  port: number('PORT', 3000),
  databaseUrl: required('DATABASE_URL'),
  imagesDir: resolve(process.env.IMAGES_DIR || 'images'), // fotos dos produtos
  sessionHours: number('SESSION_HOURS', 12),
  cookieSecure: process.env.COOKIE_SECURE === 'true',
  operatorMaxDiscount: number('OPERATOR_MAX_DISCOUNT', 5),
};
