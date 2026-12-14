import { Router } from 'express';
import { exigirPapel } from '../../middlewares/exigirPapel.js';
import * as servico from './servico.js';

export const rotasProdutos = Router();
const admin = exigirPapel('admin');

// O operador nunca vê custo (SPEC, seção 2).
const paraPapel = (req, produto) => {
  if (req.usuario.papel === 'admin') return produto;
  const { custo, ...resto } = produto;
  return resto;
};

rotasProdutos.get('/', async (req, res) => {
  const pagina = await servico.listar(req.query);
  res.json({ ...pagina, itens: pagina.itens.map((p) => paraPapel(req, p)) });
});
rotasProdutos.get('/codigo/:codigo', async (req, res) => res.json(paraPapel(req, await servico.buscarPorCodigo(req.params.codigo))));
rotasProdutos.get('/:id', async (req, res) => res.json(paraPapel(req, await servico.buscar(req.params.id))));
rotasProdutos.post('/', admin, async (req, res) => res.status(201).json(await servico.criar(req.body)));
rotasProdutos.patch('/:id', admin, async (req, res) => res.json(await servico.atualizar(req.params.id, req.body)));
