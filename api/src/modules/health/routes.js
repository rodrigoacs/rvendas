import { Router } from 'express';
import { pool } from '../../db/pool.js';

export const healthRoutes = Router();

healthRoutes.get('/', async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', database: 'ok' });
  } catch (error) {
    console.error('[health] banco indisponível:', error.message);
    res.status(503).json({ status: 'error', database: 'unavailable' });
  }
});
