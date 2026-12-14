import { Router } from 'express';
import { requireRole } from '../../middlewares/requireRole.js';
import * as service from './service.js';

export const customerRoutes = Router();
const admin = requireRole('admin');

customerRoutes.get('/', async (req, res) => res.json(await service.list(req.query)));
customerRoutes.get('/:id', async (req, res) => res.json(await service.detail(req.params.id, req.user)));
customerRoutes.post('/', async (req, res) => res.status(201).json(await service.create(req.body)));
customerRoutes.patch('/:id', async (req, res) => res.json(await service.update(req.params.id, req.body)));

customerRoutes.post('/:id/addresses', async (req, res) =>
  res.status(201).json(await service.createAddress(req.params.id, req.body)),
);
customerRoutes.patch('/:id/addresses/:address_id', async (req, res) =>
  res.json(await service.updateAddress(req.params.id, req.params.address_id, req.body)),
);
customerRoutes.delete('/:id/addresses/:address_id', async (req, res) => {
  await service.removeAddress(req.params.id, req.params.address_id);
  res.status(204).end();
});

customerRoutes.get('/:id/export', admin, async (req, res) => {
  res.attachment(`cliente-${req.params.id}.json`).json(await service.exportData(req.params.id));
});
customerRoutes.post('/:id/anonymize', admin, async (req, res) => res.json(await service.anonymize(req.params.id)));
