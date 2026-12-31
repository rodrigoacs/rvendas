import { Router } from 'express';
import * as service from './service.js';

export const auditRoutes = Router();

auditRoutes.get('/', async (req, res) => res.json(await service.list(req.query)));
