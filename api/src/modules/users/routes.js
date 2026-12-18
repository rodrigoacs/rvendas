import { Router } from 'express';
import { PERMISSIONS } from '../../lib/permissions.js';
import * as service from './service.js';

export const userRoutes = Router();

userRoutes.get('/', async (req, res) => res.json(await service.list(req.query)));
userRoutes.get('/permissions', (_req, res) => res.json(PERMISSIONS));
userRoutes.get('/:id', async (req, res) => res.json(await service.find(req.params.id)));
userRoutes.post('/', async (req, res) => res.status(201).json(await service.create(req.body)));
userRoutes.patch('/:id', async (req, res) =>
  res.json(await service.update(req.params.id, req.body, { actor: req.user, sessionId: req.sessionId })),
);
