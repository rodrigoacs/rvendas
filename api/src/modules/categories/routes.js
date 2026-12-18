import { Router } from 'express';
import { requirePermission } from '../../middlewares/requireRole.js';
import * as service from './service.js';

export const categoryRoutes = Router();
const admin = requirePermission('manage_products');

categoryRoutes.get('/', async (_req, res) => res.json(await service.list()));
categoryRoutes.post('/', admin, async (req, res) => res.status(201).json(await service.create(req.body)));
categoryRoutes.patch('/:id', admin, async (req, res) => res.json(await service.update(req.params.id, req.body)));
categoryRoutes.delete('/:id', admin, async (req, res) => {
  await service.remove(req.params.id);
  res.status(204).end();
});
