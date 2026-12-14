import { proibido } from '../lib/erros.js';

/** Usar depois de `autenticar`. */
export const exigirPapel = (papel) => (req, _res, next) => {
  if (req.usuario.papel !== papel) throw proibido();
  next();
};
