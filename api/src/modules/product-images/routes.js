import express, { Router } from 'express';
import { config } from '../../config.js';
import { notFound } from '../../lib/errors.js';
import { requirePermission } from '../../middlewares/requireRole.js';
import * as service from './service.js';

export const productImageRoutes = Router({ mergeParams: true });
const admin = requirePermission('manage_products');

productImageRoutes.get('/', async (req, res) => res.json(await service.list(req.params.product_id)));
// O corpo é o próprio arquivo. O limite acompanha o do nginx (20 MB).
productImageRoutes.post('/', admin, express.raw({ type: 'image/*', limit: '20mb' }), async (req, res) =>
  res.status(201).json(await service.add(req.params.product_id, req.body, req.user.id)));
productImageRoutes.put('/order', admin, async (req, res) => res.json(await service.reorder(req.params.product_id, req.body)));
productImageRoutes.delete('/:id', admin, async (req, res) => res.json(await service.remove(req.params.product_id, req.params.id)));

// Os arquivos, sem login: os marketplaces buscam por este endereço. O nome nunca é reaproveitado,
// então o navegador guarda para sempre.
export const imageFiles = [
  express.static(config.imagesDir, { immutable: true, maxAge: '1y', index: false, redirect: false }),
  (_req, _res, next) => next(notFound('Foto não encontrada')),
];
