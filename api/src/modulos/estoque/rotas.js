import { Router } from 'express';
import * as servico from './servico.js';

export const rotasEstoque = Router();

rotasEstoque.get('/movimentacoes', async (req, res) => res.json(await servico.listarMovimentacoes(req.query)));
rotasEstoque.post('/movimentacoes', async (req, res) => res.status(201).json(await servico.lancar(req.body, req.usuario)));
