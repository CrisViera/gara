import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { enterIdentity } from './context.js';
import { findUserById, getDecryptedLinks, publicUser } from './store.js';

const TTL = '30d';

function bearerToken(req) {
  const header = req.headers.authorization || '';
  if (header.startsWith('Bearer ')) return header.slice(7).trim();
  const alt = req.headers['x-gara-session'];
  return typeof alt === 'string' ? alt.trim() : '';
}

export function issueSession(user) {
  const pub = publicUser(user) || user;
  return jwt.sign(
    {
      sub: pub.id,
      email: pub.email,
      name: pub.name,
      capabilities: pub.capabilities || [],
    },
    config.jwtSecret,
    { expiresIn: TTL },
  );
}

export function readSession(token) {
  return jwt.verify(token, config.jwtSecret);
}

export function requireGaraSession(req, res, next) {
  const token = bearerToken(req);
  if (!token) {
    return res.status(401).json({
      error: 'Inicia sesión en Gara para continuar.',
      code: 'AUTH_REQUIRED',
    });
  }

  try {
    const payload = readSession(token);
    const user = findUserById(payload.sub);
    if (!user) {
      return res.status(401).json({ error: 'Sesión inválida.', code: 'AUTH_INVALID' });
    }
    const links = getDecryptedLinks(user.id);
    req.garaUser = publicUser(user);
    req.garaLinks = links;
    enterIdentity({ user: req.garaUser, links });
    return next();
  } catch {
    return res.status(401).json({ error: 'Sesión caducada. Vuelve a entrar.', code: 'AUTH_EXPIRED' });
  }
}
