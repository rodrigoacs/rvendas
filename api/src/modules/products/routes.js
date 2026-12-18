import { Router } from 'express';
import { requireRole } from '../../middlewares/requireRole.js';
import * as service from './service.js';

export const productRoutes = Router();
const admin = requireRole('admin');

// O operador nunca vê custo (SPEC, seção 2).
const forRole = (req, product) => {
  if (req.user.role === 'admin') return product;
  const { cost, ...rest } = product;
  return rest;
};

productRoutes.get('/', async (req, res) => {
  const page = await service.list(req.query);
  res.json({ ...page, items: page.items.map((p) => forRole(req, p)) });
});
productRoutes.get('/code/:code', async (req, res) => res.json(forRole(req, await service.findByCode(req.params.code))));
productRoutes.get('/:id', async (req, res) => res.json(forRole(req, await service.find(req.params.id))));
productRoutes.post('/', admin, async (req, res) => res.status(201).json(await service.create(req.body)));
productRoutes.post('/:id/merge', admin, async (req, res) => res.json(await service.merge(req.params.id, req.body, req.user)));
productRoutes.patch('/:id', admin, async (req, res) => res.json(await service.update(req.params.id, req.body)));
