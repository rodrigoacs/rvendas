import { Router } from 'express';
import * as servico from './servico.js';

export const rotasUsuarios = Router();

rotasUsuarios.get('/', async (req, res) => res.json(await servico.listar(req.query)));
rotasUsuarios.get('/:id', async (req, res) => res.json(await servico.buscar(req.params.id)));
rotasUsuarios.post('/', async (req, res) => res.status(201).json(await servico.criar(req.body)));
rotasUsuarios.patch('/:id', async (req, res) =>
  res.json(await servico.atualizar(req.params.id, req.body, { quem: req.usuario, sessaoId: req.sessaoId })),
);
