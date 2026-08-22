import { findUserById } from './store.js';
import { userHasAnyAnalytics, userHasCapability } from './capabilities.js';

export function requireCapability(_capability) {
  return (req, res, next) => {
    const user = findUserById(req.garaUser?.id);
    if (!user || !userHasAnyAnalytics(user)) {
      return res.status(403).json({
        error: 'No tienes permiso para ver esto.',
        code: 'FORBIDDEN',
      });
    }
    req.garaFullUser = user;
    return next();
  };
}

export { userHasCapability };
