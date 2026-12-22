import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { startApp } from '../test-support/app.js';

let ctx;
let admin;
let operator;
let product;
before(async () => {
  ctx = await startApp();
  admin = await ctx.loginAs('admin');
  operator = await ctx.loginAs('operator');
  product = (await admin.request('/api/products', { method: 'POST', body: { sku: 'FOTO-1', name: 'Com foto' } })).body.id;
});
after(() => ctx.stop());

const photo = (width, height, background, format = 'jpeg') => sharp({ create: { width, height, channels: 3, background } }).toFormat(format).toBuffer();
async function send(who, id, body, type = 'image/jpeg') {
  const r = await fetch(`${ctx.base}/api/products/${id}/images`, { method: 'POST', headers: { cookie: who.cookie, 'content-type': type }, body });
  return { status: r.status, body: await r.json() };
}
const files = () => readdir(process.env.IMAGES_DIR);

describe('fotos do produto', () => {
  it('reduz a foto, gera a miniatura, serve sem login e a primeira é a capa', async () => {
    const r = await send(admin, product, await photo(3000, 1500, 'red'));
    assert.equal(r.status, 201);
    assert.deepEqual([r.body[0].width, r.body[0].height], [1600, 800]);
    assert.equal((await send(admin, product, await photo(400, 400, 'blue', 'png'), 'image/png')).body.length, 2);

    const full = await fetch(`${ctx.base}/api/images/${r.body[0].file}.jpg`);
    assert.deepEqual([full.status, full.headers.get('content-type')], [200, 'image/jpeg']);
    const thumb = await sharp(Buffer.from(await (await fetch(`${ctx.base}/api/images/${r.body[0].file}-thumb.jpg`)).arrayBuffer())).metadata();
    assert.deepEqual([thumb.width, thumb.height], [320, 320]);
    assert.equal((await fetch(`${ctx.base}/api/images/nao-existe.jpg`)).status, 404);

    const listed = (await operator.request('/api/products?q=FOTO-1')).body.items[0];
    assert.equal(listed.image, r.body[0].file);
  });

  it('recusa quem não cadastra produto, foto repetida, arquivo que não é foto e produto inexistente, sem deixar arquivo', async () => {
    const before = await files();
    assert.equal((await send(operator, product, await photo(10, 10, 'green'))).status, 403);
    assert.equal((await send(admin, product, await photo(3000, 1500, 'red'))).status, 409);
    assert.equal((await send(admin, product, Buffer.from('nada'))).status, 422);
    assert.equal((await send(admin, product, Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>'))).status, 422);
    assert.equal((await send(admin, 999999, await photo(10, 10, 'green'))).status, 404);
    assert.deepEqual(await files(), before);
  });

  it('muda a ordem e exclui com os arquivos', async () => {
    const path = `/api/products/${product}/images`;
    const [a, b] = (await admin.request(path)).body;
    assert.equal((await operator.request(`${path}/order`, { method: 'PUT', body: { ids: [b.id, a.id] } })).status, 403);
    assert.equal((await admin.request(`${path}/order`, { method: 'PUT', body: { ids: [b.id, b.id] } })).status, 409);
    assert.deepEqual((await admin.request(`${path}/order`, { method: 'PUT', body: { ids: [b.id, a.id] } })).body.map((i) => i.id), [b.id, a.id]);
    assert.equal((await operator.request(`${path}/${b.id}`, { method: 'DELETE' })).status, 403);
    assert.deepEqual((await admin.request(`${path}/${b.id}`, { method: 'DELETE' })).body.map((i) => i.id), [a.id]);
    assert.ok(!(await files()).some((f) => f.startsWith(b.file)));
    assert.equal((await admin.request(`${path}/${b.id}`, { method: 'DELETE' })).status, 404);
  });

  it('unir produtos leva as fotos para o que fica, depois das dele e sem repetir', async () => {
    const make = async (sku) => (await admin.request('/api/products', { method: 'POST', body: { sku, name: sku, price: 10 } })).body.id;
    const [keep, gone] = [await make('UNE-1'), await make('UNE-2')];
    await send(admin, keep, await photo(500, 500, 'red'));
    await send(admin, gone, await photo(500, 500, 'red'));
    await send(admin, gone, await photo(600, 600, 'blue'));
    assert.equal((await admin.request(`/api/products/${keep}/merge`, { method: 'POST', body: { product_id: gone, price_term: 'above_50' } })).status, 200);
    assert.deepEqual((await admin.request(`/api/products/${keep}/images`)).body.map((i) => i.width), [500, 600]);
  });

  it('importa uma pasta por código, pula o que já tem e lista o código desconhecido', async () => {
    const { importImages } = await import('../scripts/import-images.js');
    const folder = await mkdtemp(join(tmpdir(), 'rvendas-import-'));
    try {
      const id = (await admin.request('/api/products', { method: 'POST', body: { sku: 'FOTO-2', ean: '7891234567895', name: 'Importada' } })).body.id;
      await mkdir(join(folder, '7891234567895'));
      await mkdir(join(folder, '0000'));
      await writeFile(join(folder, '7891234567895', '01.jpg'), await photo(600, 600, 'red'));
      await writeFile(join(folder, '7891234567895', '00.jpg'), await photo(700, 700, 'blue'));
      await writeFile(join(folder, '7891234567895', '02.jpg'), 'quebrada');
      const first = await importImages(folder);
      assert.deepEqual([first.products, first.added, first.skipped, first.unknown, first.failed.length], [1, 2, 0, ['0000'], 1]);
      assert.deepEqual((await admin.request(`/api/products/${id}/images`)).body.map((i) => i.width), [700, 600]);
      const again = await importImages(folder);
      assert.deepEqual([again.added, again.skipped], [0, 2]);
    } finally {
      await rm(folder, { recursive: true });
    }
  });
});
