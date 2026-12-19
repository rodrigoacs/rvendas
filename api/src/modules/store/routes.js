import { Router } from 'express';
import { requireRole } from '../../middlewares/requireRole.js';
import * as service from './service.js';

const admin = requireRole('admin');

// Pública (montada antes do authenticate): a marca da loja na tela de Entrar.
export const brandRoutes = Router();
brandRoutes.get('/', async (_req, res) => res.json(await service.findBrand()));

export const storeRoutes = Router();
storeRoutes.get('/', async (_req, res) => res.json(await service.findStore()));
storeRoutes.patch('/', admin, async (req, res) => res.json(await service.updateStore(req.body)));

export const branchRoutes = Router();
branchRoutes.get('/', async (_req, res) => res.json(await service.listBranches()));
branchRoutes.post('/', admin, async (req, res) => res.status(201).json(await service.createBranch(req.body)));
branchRoutes.patch('/:id', admin, async (req, res) => res.json(await service.updateBranch(req.params.id, req.body)));

// Cadastro (nome e regras) na empresa; ligar, desligar e a taxa em /:code/branches/:branch_id.
export const priceTermRoutes = Router();
priceTermRoutes.get('/', async (req, res) => res.json(await service.listTerms(req.query, req.user)));
priceTermRoutes.post('/', admin, async (req, res) => res.status(201).json(await service.createTerm(req.body, req.user)));
priceTermRoutes.delete('/:code', admin, async (req, res) => {
  await service.deleteTerm(req.params.code);
  res.status(204).end();
});
priceTermRoutes.patch('/:code', admin, async (req, res) => res.json(await service.updateTerm(req.params.code, req.body)));
priceTermRoutes.patch('/:code/branches/:branch_id', admin, async (req, res) =>
  res.json(await service.updateBranchTerm(req.params.code, req.params.branch_id, req.body)),
);

export const paymentMethodRoutes = Router();
paymentMethodRoutes.get('/', async (req, res) => res.json(await service.listMethods(req.query, req.user)));
paymentMethodRoutes.put('/order', admin, async (req, res) => res.json(await service.reorderMethods(req.body)));
paymentMethodRoutes.post('/', admin, async (req, res) => res.status(201).json(await service.createMethod(req.body, req.user)));
paymentMethodRoutes.delete('/:code', admin, async (req, res) => {
  await service.deleteMethod(req.params.code);
  res.status(204).end();
});
paymentMethodRoutes.patch('/:code', admin, async (req, res) => res.json(await service.updateMethod(req.params.code, req.body)));
paymentMethodRoutes.patch('/:code/branches/:branch_id', admin, async (req, res) =>
  res.json(await service.updateBranchMethod(req.params.code, req.params.branch_id, req.body)),
);
