import { Router } from 'express';
import { config } from '../../config.js';
import { serializeCookie } from '../../lib/cookies.js';
import { authenticate } from '../../middlewares/authenticate.js';
import { checkRemembered, COOKIE_NAME, login, logout } from './service.js';

export const authRoutes = Router();

const sessionCookie = (value, maxAge) =>
  serializeCookie(COOKIE_NAME, value, { maxAge, httpOnly: true, secure: config.cookieSecure, sameSite: 'Lax' });

authRoutes.post('/login', async (req, res) => {
  const { token, user, rememberKey } = await login(req.body, { ip: req.ip, userAgent: req.get('user-agent') });
  res.set('Set-Cookie', sessionCookie(token, config.sessionHours * 3600));
  res.json({ user, remember_key: rememberKey });
});

// Sem sessão: a tela de Entrar confere quais nomes lembrados ainda valem. Só responde a quem tem a chave.
authRoutes.post('/remembered', async (req, res) => res.json(await checkRemembered(req.body)));

authRoutes.post('/logout', authenticate, async (req, res) => {
  await logout(req.sessionId);
  res.set('Set-Cookie', sessionCookie('', 0));
  res.status(204).end();
});

authRoutes.get('/me', authenticate, (req, res) => {
  res.json({ user: req.user });
});
