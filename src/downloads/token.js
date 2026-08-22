import jwt from 'jsonwebtoken';
import { config } from '../config.js';

const TTL = '6h';

export function signDownloadToken(userId, conversionId) {
  return jwt.sign(
    { purpose: 'download', uid: String(userId || 'anon'), cid: String(conversionId) },
    config.jwtSecret,
    { expiresIn: TTL },
  );
}

export function verifyDownloadToken(token) {
  const payload = jwt.verify(String(token || ''), config.jwtSecret);
  if (payload?.purpose !== 'download' || !payload?.cid) {
    throw new Error('Token de descarga inválido.');
  }
  return {
    userId: payload.uid || 'anon',
    id: payload.cid,
  };
}
