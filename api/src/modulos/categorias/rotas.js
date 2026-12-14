import { Router } from 'express';
import { exigirPapel } from '../../middlewares/exigirPapel.js';
import * as servico from './servico.js';

export const rotasCategorias = Router();
const admin = exigirPapel('admin');

rotasCategorias.get('/', async (_req, res) => res.json(await servico.listar()));
rotasCategorias.post('/', admin, async (req, res) => res.status(201).json(await servico.criar(req.body)));
rotasCategorias.patch('/:id', admin, async (req, res) => res.json(await servico.atualizar(req.params.id, req.body)));
rotasCategorias.delete('/:id', admin, async (req, res) => {
  await servico.remover(req.params.id);
  res.status(204).end();
});
