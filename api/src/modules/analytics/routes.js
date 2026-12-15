import { Router } from 'express';
import * as service from './service.js';

export const analyticsRoutes = Router();
analyticsRoutes.get('/', async (req, res) => res.json(await service.dashboard(req.query)));
