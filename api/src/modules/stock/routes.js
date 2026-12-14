import { Router } from 'express';
import * as service from './service.js';

export const stockRoutes = Router();

stockRoutes.get('/movements', async (req, res) => res.json(await service.listMovements(req.query)));
stockRoutes.post('/movements', async (req, res) => res.status(201).json(await service.post(req.body, req.user)));
