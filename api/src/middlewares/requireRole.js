import { forbidden } from '../lib/errors.js';
import { can } from '../lib/permissions.js';

/** Usar depois de `authenticate`. */
export const requireRole = (role) => (req, _res, next) => {
  if (req.user.role !== role) throw forbidden();
  next();
};

/** Usar depois de `authenticate`: o admin sempre passa. */
export const requirePermission = (permission) => (req, _res, next) => {
  if (!can(req.user, permission)) throw forbidden();
  next();
};
