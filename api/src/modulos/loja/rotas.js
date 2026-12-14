import { Router } from 'express';
import { exigirPapel } from '../../middlewares/exigirPapel.js';
import * as servico from './servico.js';

const admin = exigirPapel('admin');

export const rotasLoja = Router();
rotasLoja.get('/', async (_req, res) => res.json(await servico.buscarLoja()));
rotasLoja.patch('/', admin, async (req, res) => res.json(await servico.atualizarLoja(req.body)));

export const rotasFormasPagamento = Router();
rotasFormasPagamento.get('/', async (_req, res) => res.json(await servico.listarFormas()));
rotasFormasPagamento.patch('/:codigo', admin, async (req, res) => res.json(await servico.atualizarForma(req.params.codigo, req.body)));
