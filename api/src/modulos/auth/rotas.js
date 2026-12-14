import { Router } from 'express';
import { config } from '../../config.js';
import { montarCookie } from '../../lib/cookies.js';
import { autenticar } from '../../middlewares/autenticar.js';
import { NOME_COOKIE, entrar, sair } from './servico.js';

export const rotasAuth = Router();

const cookieSessao = (valor, maxAge) =>
  montarCookie(NOME_COOKIE, valor, { maxAge, httpOnly: true, secure: config.cookieSecure, sameSite: 'Lax' });

rotasAuth.post('/login', async (req, res) => {
  const { token, usuario } = await entrar(req.body, { ip: req.ip, userAgent: req.get('user-agent') });
  res.set('Set-Cookie', cookieSessao(token, config.sessaoHoras * 3600));
  res.json({ usuario });
});

rotasAuth.post('/logout', autenticar, async (req, res) => {
  await sair(req.sessaoId);
  res.set('Set-Cookie', cookieSessao('', 0));
  res.status(204).end();
});

rotasAuth.get('/eu', autenticar, (req, res) => {
  res.json({ usuario: req.usuario });
});
