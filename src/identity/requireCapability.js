import { findUserById } from './store.js';
import {
  userHasAnyAnalytics,
  userHasCapability,
  userHasCrowdsec,
  userHasOpenaiSpend,
  isOpsOwner,
} from './capabilities.js';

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

export function requireOpsOwner(req, res, next) {
  const user = findUserById(req.garaUser?.id);
  if (!user || !isOpsOwner(user)) {
    return res.status(403).json({
      error: 'Ese panel es solo para la cuenta de casa.',
      code: 'FORBIDDEN',
    });
  }
  req.garaFullUser = user;
  return next();
}

export function requireCrowdsec(req, res, next) {
  const user = findUserById(req.garaUser?.id);
  if (!user || !userHasCrowdsec(user)) {
    return res.status(403).json({
      error: 'No tienes permiso para CrowdSec.',
      code: 'FORBIDDEN',
    });
  }
  req.garaFullUser = user;
  return next();
}

export function requireOpenaiSpend(req, res, next) {
  const user = findUserById(req.garaUser?.id);
  if (!user || !userHasOpenaiSpend(user)) {
    return res.status(403).json({
      error: 'No tienes permiso para ver el gasto de OpenAI.',
      code: 'FORBIDDEN',
    });
  }
  req.garaFullUser = user;
  return next();
}

export { userHasCapability, userHasCrowdsec, userHasOpenaiSpend, isOpsOwner };
