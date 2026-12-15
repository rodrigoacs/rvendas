import { Router } from 'express';
import { requireRole } from '../../middlewares/requireRole.js';
import * as service from './service.js';

const admin = requireRole('admin');

export const storeRoutes = Router();
storeRoutes.get('/', async (_req, res) => res.json(await service.findStore()));
storeRoutes.patch('/', admin, async (req, res) => res.json(await service.updateStore(req.body)));

export const branchRoutes = Router();
branchRoutes.get('/', async (_req, res) => res.json(await service.listBranches()));
branchRoutes.post('/', admin, async (req, res) => res.status(201).json(await service.createBranch(req.body)));
branchRoutes.patch('/:id', admin, async (req, res) => res.json(await service.updateBranch(req.params.id, req.body)));

export const priceTermRoutes = Router();
priceTermRoutes.get('/', async (_req, res) => res.json(await service.listTerms()));

export const paymentMethodRoutes = Router();
paymentMethodRoutes.get('/', async (_req, res) => res.json(await service.listMethods()));
paymentMethodRoutes.patch('/:code', admin, async (req, res) => res.json(await service.updateMethod(req.params.code, req.body)));
