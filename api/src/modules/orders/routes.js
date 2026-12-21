import { Router } from 'express';
import { requireRole } from '../../middlewares/requireRole.js';
import * as service from './service.js';

export const orderRoutes = Router();

orderRoutes.get('/', async (req, res) => res.json(await service.list(req.query, req.user)));
// Antes de /:id, para "legacy" e "cash-closing" não serem lidos como id.
orderRoutes.get('/legacy', async (req, res) => res.json(await service.legacyList(req.query)));
orderRoutes.get('/cash-closing', async (req, res) => res.json(await service.cashClosing(req.query, req.user)));
orderRoutes.post('/', async (req, res) => res.status(201).json(await service.open(req.body, req.user)));
orderRoutes.get('/:id', async (req, res) => res.json(await service.find(req.params.id, req.user)));
orderRoutes.patch('/:id', async (req, res) => res.json(await service.update(req.params.id, req.body, req.user)));
orderRoutes.patch('/:id/customer', async (req, res) => res.json(await service.changeCustomer(req.params.id, req.body, req.user)));
orderRoutes.post('/:id/items', async (req, res) => res.status(201).json(await service.addItem(req.params.id, req.body, req.user)));
orderRoutes.patch('/:id/items/:item_id', async (req, res) =>
  res.json(await service.updateItem(req.params.id, req.params.item_id, req.body, req.user)),
);
orderRoutes.delete('/:id/items/:item_id', async (req, res) =>
  res.json(await service.removeItem(req.params.id, req.params.item_id, req.user)),
);
orderRoutes.post('/:id/complete', async (req, res) => res.json(await service.complete(req.params.id, req.body, req.user)));
orderRoutes.delete('/:id', requireRole('admin'), async (req, res) => {
  await service.remove(req.params.id, req.body, req.user);
  res.status(204).end();
});
orderRoutes.post('/:id/cancel', async (req, res) => res.json(await service.cancel(req.params.id, req.body, req.user)));

export const reportRoutes = Router();
reportRoutes.get('/margin', async (req, res) => res.json(await service.marginReport(req.query)));
