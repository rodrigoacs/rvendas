import pool from './connection.js'

const BUYERS_TABLE = 'buyers'

const queries = {
  getAll: `SELECT * FROM ${BUYERS_TABLE}`,
  getById: `SELECT * FROM ${BUYERS_TABLE} WHERE id = $1`,
  create: `
    INSERT INTO ${BUYERS_TABLE} 
    (name, address, neighborhood, city, state, zipcode, phone) 
    VALUES ($1, $2, $3, $4, $5, $6, $7) 
    RETURNING *
  `,
  update: `
    UPDATE ${BUYERS_TABLE} 
    SET 
      name = COALESCE($1, name), 
      address = COALESCE($2, address), 
      neighborhood = COALESCE($3, neighborhood), 
      city = COALESCE($4, city), 
      state = COALESCE($5, state), 
      zipcode = COALESCE($6, zipcode), 
      phone = COALESCE($7, phone) 
    WHERE id = $8 
    RETURNING *
  `,
  softDelete: `
    UPDATE ${BUYERS_TABLE} 
    SET deleted_at = NOW(), active = FALSE 
    WHERE id = $1 
    RETURNING *
  `
}

export const getAllBuyers = async () => {
  const { rows } = await pool.query(queries.getAll)
  return rows
}

export const getBuyerById = async (id) => {
  const { rows } = await pool.query(queries.getById, [id])
  return rows[0]
}

export const createBuyer = async ({ name, address, neighborhood, city, state, zipcode, phone }) => {
  const { rows } = await pool.query(queries.create,
    [name, address, neighborhood, city, state, zipcode, phone])
  return rows[0]
}

export const updateBuyer = async (id, { name, address, neighborhood, city, state, zipcode, phone }) => {
  const { rows } = await pool.query(queries.update,
    [name, address, neighborhood, city, state, zipcode, phone, id])
  return rows[0]
}

export const deleteBuyer = async (id) => {
  const { rows } = await pool.query(queries.softDelete, [id])
  return rows[0]
}
