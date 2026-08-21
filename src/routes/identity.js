import { Router } from 'express';
import { requireGaraApiKey } from '../auth/index.js';
import { publicCatalog, getAppCatalogEntry } from '../identity/catalog.js';
import { LinkError, linkAppAccount } from '../identity/linkers.js';
import { issueSession, requireGaraSession } from '../identity/session.js';
import {
  listPublicLinks,
  registerUser,
  removeLink,
  upsertLink,
  verifyUserPassword,
} from '../identity/store.js';
import { listConversations, replaceConversations } from '../conversations/store.js';
import { getMemory, replaceMemory } from '../memory/store.js';

const router = Router();

router.use(requireGaraApiKey);

function sendIdentityError(res, err) {
  const status = err.status || 500;
  return res.status(status).json({
    error: err.message || 'Error de identidad',
    code: err.code || 'IDENTITY_ERROR',
  });
}

router.get('/auth/apps', (_req, res) => {
  res.json({ apps: publicCatalog() });
});

router.post('/auth/register', async (req, res) => {
  try {
    const user = await registerUser(req.body || {});
    const token = issueSession(user);
    res.status(201).json({
      token,
      user,
      links: listPublicLinks(user.id),
    });
  } catch (err) {
    return sendIdentityError(res, err);
  }
});

router.post('/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body || {};
    const user = await verifyUserPassword(email, password);
    if (!user) {
      return res.status(401).json({ error: 'Credenciales de Gara incorrectas.', code: 'INVALID_CREDENTIALS' });
    }
    const publicU = { id: user.id, name: user.name, email: user.email, createdAt: user.createdAt };
    res.json({
      token: issueSession(publicU),
      user: publicU,
      links: listPublicLinks(user.id),
    });
  } catch (err) {
    return sendIdentityError(res, err);
  }
});

router.get('/auth/me', requireGaraSession, (req, res) => {
  res.json({
    user: req.garaUser,
    links: listPublicLinks(req.garaUser.id),
  });
});

router.post('/auth/logout', requireGaraSession, (_req, res) => {
  res.json({ ok: true });
});

router.post('/auth/link/:app', requireGaraSession, async (req, res) => {
  try {
    const appKey = String(req.params.app || '').toLowerCase();
    if (!getAppCatalogEntry(appKey)) {
      return res.status(404).json({ error: 'App desconocida.', code: 'UNKNOWN_APP' });
    }
    const linked = await linkAppAccount(appKey, req.body || {});
    const saved = upsertLink(req.garaUser.id, appKey, linked);
    res.json({
      ok: true,
      link: saved,
      links: listPublicLinks(req.garaUser.id),
    });
  } catch (err) {
    if (err instanceof LinkError) return sendIdentityError(res, err);
    return sendIdentityError(res, err);
  }
});

router.delete('/auth/link/:app', requireGaraSession, (req, res) => {
  const appKey = String(req.params.app || '').toLowerCase();
  if (!getAppCatalogEntry(appKey)) {
    return res.status(404).json({ error: 'App desconocida.', code: 'UNKNOWN_APP' });
  }
  removeLink(req.garaUser.id, appKey);
  res.json({
    ok: true,
    links: listPublicLinks(req.garaUser.id),
  });
});

router.get('/memory', requireGaraSession, (req, res) => {
  res.json({ memory: getMemory(req.garaUser.id) });
});

router.put('/memory', requireGaraSession, (req, res) => {
  try {
    const memory = replaceMemory(req.garaUser.id, req.body?.memory || req.body || {});
    res.json({ memory });
  } catch (err) {
    return sendIdentityError(res, err);
  }
});

router.get('/conversations', requireGaraSession, (req, res) => {
  res.json({ conversations: listConversations(req.garaUser.id) });
});

router.put('/conversations', requireGaraSession, (req, res) => {
  try {
    const conversations = replaceConversations(req.garaUser.id, req.body?.conversations);
    res.json({ conversations });
  } catch (err) {
    return sendIdentityError(res, err);
  }
});

export default router;
