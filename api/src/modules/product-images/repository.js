export async function list(db, productId) {
  const { rows } = await db.query(
    'SELECT id, file, width, height FROM product_images WHERE product_id = $1 ORDER BY position, id',
    [productId],
  );
  return rows;
}

/** Trava o produto: duas fotos enviadas juntas não ficam com a mesma posição. */
export async function lockProduct(db, productId) {
  return (await db.query('SELECT id FROM products WHERE id = $1 FOR UPDATE', [productId])).rowCount > 0;
}

/** Põe a foto no fim. Devolve undefined se o produto já tem esta mesma foto. */
export async function add(db, { productId, file, hash, width, height, userId }) {
  const { rows } = await db.query(
    `INSERT INTO product_images (product_id, file, source_hash, position, width, height, created_by)
     SELECT $1, $2, $3, coalesce(max(position), 0) + 1, $4, $5, $6 FROM product_images WHERE product_id = $1
     ON CONFLICT (product_id, source_hash) DO NOTHING RETURNING id`,
    [productId, file, hash, width, height, userId ?? null],
  );
  return rows[0];
}

export async function reorder(db, productId, ids) {
  await db.query(
    `UPDATE product_images i SET position = o.position
       FROM unnest($2::bigint[]) WITH ORDINALITY o (id, position) WHERE i.id = o.id AND i.product_id = $1`,
    [productId, ids],
  );
}

export async function remove(db, productId, id) {
  return (await db.query('DELETE FROM product_images WHERE id = $2 AND product_id = $1 RETURNING file', [productId, id])).rows[0];
}
