import express from 'express';
import { autenticar } from './middlewares/autenticar.js';
import { exigirPapel } from './middlewares/exigirPapel.js';
import { rotasAuth } from './modulos/auth/rotas.js';
import { rotasCategorias } from './modulos/categorias/rotas.js';
import { rotasClientes } from './modulos/clientes/rotas.js';
import { rotasEstoque } from './modulos/estoque/rotas.js';
import { rotasInventarios } from './modulos/inventarios/rotas.js';
import { rotasProdutos } from './modulos/produtos/rotas.js';
import { rotasSaude } from './modulos/saude/rotas.js';
import { rotasUsuarios } from './modulos/usuarios/rotas.js';
import { rotaNaoEncontrada, tratarErros } from './middlewares/tratarErros.js';

export const app = express();

// A API roda atrás do nginx: req.ip passa a ser o IP real do cliente (usado no limite de login).
app.set('trust proxy', 1);
app.disable('x-powered-by');

app.use(express.json({ limit: '1mb' }));

app.use('/api/saude', rotasSaude);
app.use('/api/auth', rotasAuth);
app.use('/api/usuarios', autenticar, exigirPapel('admin'), rotasUsuarios);
app.use('/api/categorias', autenticar, rotasCategorias);
app.use('/api/produtos', autenticar, rotasProdutos);
app.use('/api/estoque', autenticar, rotasEstoque);
app.use('/api/inventarios', autenticar, rotasInventarios);
app.use('/api/clientes', autenticar, rotasClientes);

app.use(rotaNaoEncontrada);
app.use(tratarErros);
