import { Router } from 'express';
import * as servico from './servico.js';

export const rotasPedidos = Router();

rotasPedidos.get('/', async (req, res) => res.json(await servico.listar(req.query)));
rotasPedidos.post('/', async (req, res) => res.status(201).json(await servico.abrir(req.body, req.usuario)));
rotasPedidos.get('/:id', async (req, res) => res.json(await servico.buscar(req.params.id, req.usuario)));
rotasPedidos.patch('/:id', async (req, res) => res.json(await servico.atualizar(req.params.id, req.body, req.usuario)));
rotasPedidos.post('/:id/itens', async (req, res) => res.status(201).json(await servico.adicionarItem(req.params.id, req.body, req.usuario)));
rotasPedidos.patch('/:id/itens/:item_id', async (req, res) =>
  res.json(await servico.atualizarItem(req.params.id, req.params.item_id, req.body, req.usuario)),
);
rotasPedidos.delete('/:id/itens/:item_id', async (req, res) =>
  res.json(await servico.removerItem(req.params.id, req.params.item_id, req.usuario)),
);
rotasPedidos.post('/:id/finalizar', async (req, res) => res.json(await servico.finalizar(req.params.id, req.body, req.usuario)));
rotasPedidos.post('/:id/cancelar', async (req, res) => res.json(await servico.cancelar(req.params.id, req.body, req.usuario)));

export const rotasRelatorios = Router();
rotasRelatorios.get('/margem', async (req, res) => res.json(await servico.relatorioMargem(req.query)));
