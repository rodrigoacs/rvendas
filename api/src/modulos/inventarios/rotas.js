import { Router } from 'express';
import { exigirPapel } from '../../middlewares/exigirPapel.js';
import * as servico from './servico.js';

export const rotasInventarios = Router();
const admin = exigirPapel('admin');

rotasInventarios.get('/', async (req, res) => res.json(await servico.listar(req.query)));
rotasInventarios.post('/', admin, async (req, res) => res.status(201).json(await servico.abrir(req.body, req.usuario)));
rotasInventarios.get('/:id', async (req, res) => res.json(await servico.detalhe(req.params.id)));
rotasInventarios.put('/:id/itens/:produto_id', async (req, res) =>
  res.json(await servico.contar(req.params.id, req.params.produto_id, req.body, req.usuario)),
);
rotasInventarios.post('/:id/fechar', admin, async (req, res) => res.json(await servico.fechar(req.params.id, req.usuario)));
rotasInventarios.post('/:id/cancelar', admin, async (req, res) => res.json(await servico.cancelar(req.params.id, req.usuario)));
