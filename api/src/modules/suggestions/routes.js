import { Router } from 'express';
import * as service from './service.js';

// Opções já usadas num campo de texto (marca, unidade, cidade, bairro), para o formulário sugerir.
export const suggestionRoutes = Router();
suggestionRoutes.get('/:field', async (req, res) => res.json(await service.list(req.params.field)));
