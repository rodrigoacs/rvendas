import express from 'express';
import { rotasSaude } from './modulos/saude/rotas.js';
import { rotaNaoEncontrada, tratarErros } from './middlewares/tratarErros.js';

export const app = express();

// A API roda atrás do nginx: req.ip passa a ser o IP real do cliente (usado no limite de login).
app.set('trust proxy', 1);
app.disable('x-powered-by');

app.use(express.json({ limit: '1mb' }));

app.use('/api/saude', rotasSaude);

app.use(rotaNaoEncontrada);
app.use(tratarErros);
