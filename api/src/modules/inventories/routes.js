import { Router } from 'express';
import { requirePermission } from '../../middlewares/requireRole.js';
import * as service from './service.js';

export const inventoryRoutes = Router();
const admin = requirePermission('manage_inventory');

inventoryRoutes.get('/', async (req, res) => res.json(await service.list(req.query)));
inventoryRoutes.post('/', admin, async (req, res) => res.status(201).json(await service.open(req.body, req.user)));
inventoryRoutes.get('/:id', async (req, res) => res.json(await service.detail(req.params.id)));
inventoryRoutes.put('/:id/items/:product_id', requirePermission('count'), async (req, res) =>
  res.json(await service.count(req.params.id, req.params.product_id, req.body, req.user)),
);
inventoryRoutes.post('/:id/close', admin, async (req, res) => res.json(await service.close(req.params.id, req.user)));
inventoryRoutes.post('/:id/cancel', admin, async (req, res) => res.json(await service.cancel(req.params.id, req.user)));
