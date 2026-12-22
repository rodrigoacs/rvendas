// Importa fotos de uma pasta: uma subpasta por produto, com o código de barras ou o SKU no nome, e as
// fotos dentro dela na ordem do nome do arquivo (a primeira é a capa).
//   node --env-file=.env scripts/import-images.js <pasta> [--dry-run]
// Pode rodar de novo: foto que o produto já tem é pulada. Código desconhecido é listado, não adivinhado.
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { pool } from '../src/db/pool.js';
import { add } from '../src/modules/product-images/service.js';

export async function importImages(folder, { dryRun = false } = {}) {
  const result = { products: 0, added: 0, skipped: 0, unknown: [], failed: [] };
  const codes = (await readdir(folder, { withFileTypes: true })).filter((e) => e.isDirectory()).map((e) => e.name).sort();
  for (const code of codes) {
    const { rows } = await pool.query('SELECT id FROM products WHERE ean = $1 OR sku = $1 ORDER BY (ean = $1) DESC NULLS LAST LIMIT 1', [code]);
    if (!rows.length) {
      result.unknown.push(code);
      continue;
    }
    result.products++;
    const files = (await readdir(join(folder, code))).filter((f) => /\.(jpe?g|png|webp)$/i.test(f)).sort();
    for (const file of files) {
      if (dryRun) {
        result.added++;
        continue;
      }
      try {
        await add(rows[0].id, await readFile(join(folder, code, file)));
        result.added++;
      } catch (error) {
        if (error.status === 409) result.skipped++;
        else result.failed.push(`${code}/${file}: ${error.message}`);
      }
    }
  }
  return result;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values, positionals: [folder] } = parseArgs({ allowPositionals: true, options: { 'dry-run': { type: 'boolean' } } });
  if (!folder) throw new Error('Informe a pasta: import-images.js <pasta> [--dry-run]');
  const r = await importImages(folder, { dryRun: values['dry-run'] });
  console.log(`${values['dry-run'] ? 'Simulação: ' : ''}${r.products} produtos, ${r.added} fotos ${values['dry-run'] ? 'a importar' : 'importadas'}, ${r.skipped} já existiam.`);
  if (r.unknown.length) console.log(`Sem produto com este código (${r.unknown.length}): ${r.unknown.join(', ')}`);
  if (r.failed.length) console.log(`Falharam (${r.failed.length}):\n${r.failed.join('\n')}`);
  await pool.end();
}
