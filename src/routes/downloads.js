import { Router } from 'express';
import { readConversion } from '../adapters/mediatools.js';
import { requireGaraApiKey } from '../auth/index.js';
import { verifyDownloadToken } from '../downloads/token.js';
import { findUserById } from '../identity/store.js';
import { readSession } from '../identity/session.js';
import { trackDownload } from '../analytics/track.js';

const router = Router();

function bearerToken(req) {
  const header = req.headers.authorization || '';
  if (header.startsWith('Bearer ')) return header.slice(7).trim();
  const alt = req.headers['x-gara-session'];
  return typeof alt === 'string' ? alt.trim() : '';
}

function resolveDownloadUserId(req) {
  const qToken = String(req.query.token || '').trim();
  if (qToken) {
    try {
      const hit = verifyDownloadToken(qToken);
      return hit.userId;
    } catch {
      return null;
    }
  }
  const token = bearerToken(req);
  if (!token) return 'anon';
  try {
    const payload = readSession(token);
    const user = findUserById(payload.sub);
    return user?.id || 'anon';
  } catch {
    return 'anon';
  }
}

router.use(requireGaraApiKey);

router.get('/downloads/:id', async (req, res) => {
  try {
    const userId = resolveDownloadUserId(req);
    if (!userId) {
      return res.status(401).json({ error: 'Enlace de descarga inválido o caducado.' });
    }
    const hit = await readConversion(userId, req.params.id);
    if (!hit) {
      return res.status(404).json({ error: 'Archivo no encontrado o caducado.' });
    }
    const inline = req.query.inline === '1' || req.query.preview === '1';
    const mime = hit.mime || 'application/octet-stream';
    res.setHeader('Content-Type', mime);
    res.setHeader(
      'Content-Disposition',
      inline && mime.startsWith('image/')
        ? `inline; filename="${hit.filename.replace(/"/g, '')}"`
        : `attachment; filename="${hit.filename.replace(/"/g, '')}"`,
    );
    if (hit.expiresAt) {
      res.setHeader('X-Expires-At', String(hit.expiresAt));
    }
    if (userId && userId !== 'anon') {
      trackDownload(userId, {
        conversionId: req.params.id,
        inline,
        filename: hit.filename,
      });
    }
    res.send(hit.buffer);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message || 'Error al descargar.' });
  }
});

export default router;
