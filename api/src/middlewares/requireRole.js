import { forbidden } from '../lib/errors.js';

/** Usar depois de `authenticate`. */
export const requireRole = (role) => (req, _res, next) => {
  if (req.user.role !== role) throw forbidden();
  next();
};
