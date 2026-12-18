import { Router } from 'express';
import * as service from './service.js';

export const signedNoteRoutes = Router();
signedNoteRoutes.get('/', async (req, res) => res.json(await service.list(req.query, req.user)));
signedNoteRoutes.get('/:id', async (req, res) => res.json(await service.find(req.params.id, req.user)));
signedNoteRoutes.post('/:id/payments', async (req, res) => res.status(201).json(await service.receive(req.params.id, req.body, req.user)));
signedNoteRoutes.post('/:id/payments/:payment_id/cancel', async (req, res) =>
  res.json(await service.cancelPayment(req.params.id, req.params.payment_id, req.user)),
);
