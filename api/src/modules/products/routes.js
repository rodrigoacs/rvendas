import { Router } from 'express';
import { forbidden } from '../../lib/errors.js';
import { can } from '../../lib/permissions.js';
import { requirePermission } from '../../middlewares/requireRole.js';
import * as service from './service.js';

export const productRoutes = Router();
// Cadastro exige a permissão de produtos; gravar custo exige também a de ver custo.
const admin = [
  requirePermission('manage_products'),
  (req, _res, next) => {
    if (req.body?.cost !== undefined && !can(req.user, 'view_cost')) throw forbidden('Você não tem permissão para ver ou gravar o custo');
    next();
  },
];

// Sem a permissão de ver custo, o produto sai sem custo (SPEC, seção 2).
const forRole = (req, product) => {
  if (can(req.user, 'view_cost')) return product;
  const { cost, ...rest } = product;
  return rest;
};

productRoutes.get('/', async (req, res) => {
  const seesCost = can(req.user, 'view_cost');
  if (req.query.missing_cost === 'true' && !seesCost) throw forbidden('Você não tem permissão para ver o custo');
  const page = await service.list(req.query);
  const { missing_cost, ...counts } = page.counts;
  res.json({ ...page, items: page.items.map((p) => forRole(req, p)), counts: seesCost ? page.counts : counts });
});
productRoutes.get('/brands', async (_req, res) => res.json(await service.listBrands()));
productRoutes.post('/brands/merge', admin, async (req, res) => res.json(await service.mergeBrands(req.body)));
productRoutes.get('/code/:code', async (req, res) => res.json(forRole(req, await service.findByCode(req.params.code))));
productRoutes.get('/:id', async (req, res) => res.json(forRole(req, await service.find(req.params.id))));
productRoutes.post('/', admin, async (req, res) => res.status(201).json(await service.create(req.body)));
productRoutes.post('/:id/merge', admin, async (req, res) => res.json(await service.merge(req.params.id, req.body, req.user)));
productRoutes.patch('/:id', admin, async (req, res) => res.json(await service.update(req.params.id, req.body)));
