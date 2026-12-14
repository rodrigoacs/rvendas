import express, { Router } from 'express';
import * as servico from './servico.js';

export const rotasImportacoes = Router();

rotasImportacoes.get('/', async (req, res) => res.json(await servico.listar(req.query)));
rotasImportacoes.get('/:id', async (req, res) => res.json(await servico.buscar(req.params.id)));
// O arquivo vem cru no corpo (a tela manda o File direto no fetch): a codificação é detectada aqui.
rotasImportacoes.post('/', express.raw({ type: () => true, limit: '20mb' }), async (req, res) => {
  const corpo = Buffer.isBuffer(req.body) ? req.body : undefined;
  res.status(201).json(await servico.importar(corpo, req.query, req.usuario));
});
rotasImportacoes.post('/:id/aplicar', async (req, res) => res.json(await servico.aplicar(req.params.id, req.usuario)));
