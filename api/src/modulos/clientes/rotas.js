import { Router } from 'express';
import { exigirPapel } from '../../middlewares/exigirPapel.js';
import * as servico from './servico.js';

export const rotasClientes = Router();
const admin = exigirPapel('admin');

rotasClientes.get('/', async (req, res) => res.json(await servico.listar(req.query)));
rotasClientes.get('/:id', async (req, res) => res.json(await servico.detalhe(req.params.id)));
rotasClientes.post('/', async (req, res) => res.status(201).json(await servico.criar(req.body)));
rotasClientes.patch('/:id', async (req, res) => res.json(await servico.atualizar(req.params.id, req.body)));

rotasClientes.post('/:id/enderecos', async (req, res) =>
  res.status(201).json(await servico.criarEndereco(req.params.id, req.body)),
);
rotasClientes.patch('/:id/enderecos/:endereco_id', async (req, res) =>
  res.json(await servico.atualizarEndereco(req.params.id, req.params.endereco_id, req.body)),
);
rotasClientes.delete('/:id/enderecos/:endereco_id', async (req, res) => {
  await servico.removerEndereco(req.params.id, req.params.endereco_id);
  res.status(204).end();
});

rotasClientes.get('/:id/exportar', admin, async (req, res) => {
  res.attachment(`cliente-${req.params.id}.json`).json(await servico.exportar(req.params.id));
});
rotasClientes.post('/:id/anonimizar', admin, async (req, res) => res.json(await servico.anonimizar(req.params.id)));
