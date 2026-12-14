import { Router } from 'express';
import { pool } from '../../db/pool.js';

export const rotasSaude = Router();

rotasSaude.get('/', async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', banco: 'ok' });
  } catch (erro) {
    console.error('[saude] banco indisponível:', erro.message);
    res.status(503).json({ status: 'erro', banco: 'indisponivel' });
  }
});
