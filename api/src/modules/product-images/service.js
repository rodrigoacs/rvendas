import { createHash, randomUUID } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { config } from '../../config.js';
import { inTransaction, pool } from '../../db/pool.js';
import { conflict, invalidData, notFound } from '../../lib/errors.js';
import * as repo from './repository.js';

// 1600 px no lado maior cobre o que os marketplaces pedem (Mercado Livre: ideal 1200, máximo 1920).
const MAX_SIDE = 1600;
const THUMB_SIDE = 320;
const FORMATS = ['jpeg', 'png', 'webp'];
const WHITE = { background: '#ffffff' };

const paths = (file) => [join(config.imagesDir, `${file}.jpg`), join(config.imagesDir, `${file}-thumb.jpg`)];
const discard = (file) => Promise.all(paths(file).map((p) => rm(p, { force: true })));

export const list = (productId) => repo.list(pool, productId);

async function resize(buffer) {
  try {
    // O formato sai do conteúdo, não do que a requisição diz ser.
    if (!FORMATS.includes((await sharp(buffer).metadata()).format)) throw new Error('formato');
    // autoOrient: a foto do celular vem deitada, com a rotação anotada nos metadados (que não são gravados).
    const { data, info } = await sharp(buffer).autoOrient()
      .resize({ width: MAX_SIDE, height: MAX_SIDE, fit: 'inside', withoutEnlargement: true })
      .flatten(WHITE).jpeg({ quality: 85 }).toBuffer({ resolveWithObject: true });
    const thumb = await sharp(data).resize(THUMB_SIDE, THUMB_SIDE, { fit: 'contain', ...WHITE }).jpeg({ quality: 80 }).toBuffer();
    return { data, thumb, width: info.width, height: info.height };
  } catch {
    throw invalidData({ image: 'Use uma foto JPG, PNG ou WebP' }, 'Não deu para abrir esta foto: use JPG, PNG ou WebP');
  }
}

export async function add(productId, buffer, userId) {
  if (!Buffer.isBuffer(buffer) || !buffer.length) throw invalidData({ image: 'Envie uma foto JPG, PNG ou WebP' }, 'Envie uma foto JPG, PNG ou WebP');
  const { data, thumb, width, height } = await resize(buffer);
  const file = randomUUID();
  const hash = createHash('sha256').update(buffer).digest('hex');
  const [full, small] = paths(file);
  try {
    await mkdir(config.imagesDir, { recursive: true });
    await Promise.all([writeFile(full, data), writeFile(small, thumb)]);
    await inTransaction(async (db) => {
      if (!(await repo.lockProduct(db, productId))) throw notFound('Produto não encontrado');
      if (!(await repo.add(db, { productId, file, hash, width, height, userId }))) throw conflict('O produto já tem esta foto');
    });
  } catch (error) {
    await discard(file);
    throw error;
  }
  return list(productId);
}

/** `ids`: todas as fotos do produto, na ordem nova. A primeira é a capa. */
export async function reorder(productId, body) {
  const ids = Array.isArray(body?.ids) ? body.ids.map(Number) : [];
  return inTransaction(async (db) => {
    await repo.lockProduct(db, productId);
    const current = (await repo.list(db, productId)).map((i) => i.id);
    if (ids.length !== current.length || !current.every((id) => ids.includes(id))) {
      throw conflict('As fotos deste produto mudaram: abra de novo e refaça a ordem');
    }
    await repo.reorder(db, productId, ids);
    return repo.list(db, productId);
  });
}

export async function remove(productId, id) {
  const image = await inTransaction((db) => repo.remove(db, productId, id));
  if (!image) throw notFound('Foto não encontrada');
  await discard(image.file);
  return list(productId);
}
