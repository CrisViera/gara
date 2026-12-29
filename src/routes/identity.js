import { Router } from 'express';
import { requireGaraApiKey } from '../auth/index.js';
import { publicCatalog, getAppCatalogEntry } from '../identity/catalog.js';
import { LinkError, linkAppAccount } from '../identity/linkers.js';
import { issueSession, requireGaraSession } from '../identity/session.js';
import {
  deleteUserAccount,
  listPublicLinks,
  listStaleLinks,
  publicUser,
  registerUser,
  removeLink,
  upsertLink,
  verifyUserPassword,
} from '../identity/store.js';
import { listConversations, replaceConversations } from '../conversations/store.js';
import { getMemory, replaceMemory } from '../memory/store.js';
import { listReminders, markFired, wipeReminders } from '../reminders/store.js';
import { exportUserDevices, wipeUserDevices } from '../device/deviceStore.js';
import { exportUserCommands, wipeUserCommands } from '../device/commandStore.js';
import { getBriefing } from '../briefing/store.js';
import { listPendingNotifications, ackNotification, wipeNotifications } from '../notifications/store.js';
import { getPublicVapidKey } from '../push/vapid.js';
import { isPushConfigured } from '../push/send.js';
import { upsertSubscription, wipePushSubscriptions } from '../push/store.js';
import { trackSessionStart } from '../analytics/track.js';
import { rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { config } from '../config.js';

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
    trackSessionStart(user.id, 'register');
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
    const publicU = publicUser(user);
    trackSessionStart(user.id, 'login');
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
    const body = req.body || {};
    const storeCreds =
      String(process.env.GARA_STORE_APP_CREDENTIALS || '').toLowerCase() === 'true' ||
      process.env.GARA_STORE_APP_CREDENTIALS === '1';
    const identifier = String(body.identifier || body.email || body.usuario || body.pin || '').trim();
    const password = String(body.password || body.pin || '');
    const saved = upsertLink(req.garaUser.id, appKey, {
      ...linked,
      credential:
        storeCreds && identifier && password && appKey !== 'carmen'
          ? { identifier, password }
          : null,
    });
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

router.post('/auth/refresh-link/:app', requireGaraSession, async (req, res) => {
  try {
    const appKey = String(req.params.app || '').toLowerCase();
    if (!getAppCatalogEntry(appKey)) {
      return res.status(404).json({ error: 'App desconocida.', code: 'UNKNOWN_APP' });
    }
    const { tryRefreshAppLink } = await import('../identity/refresh.js');
    const result = await tryRefreshAppLink(appKey, { userId: req.garaUser.id });
    res.status(result.ok ? 200 : 401).json({
      ...result,
      links: listPublicLinks(req.garaUser.id),
    });
  } catch (err) {
    return sendIdentityError(res, err);
  }
});

router.get('/auth/stale-links', requireGaraSession, (req, res) => {
  res.json({ stale: listStaleLinks(req.garaUser.id), links: listPublicLinks(req.garaUser.id) });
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

router.get('/reminders', requireGaraSession, (req, res) => {
  res.json({ reminders: listReminders(req.garaUser.id) });
});

router.post('/reminders/:id/fired', requireGaraSession, (req, res) => {
  const day = new Date().toISOString().slice(0, 10);
  markFired(req.garaUser.id, req.params.id, day);
  res.json({ reminders: listReminders(req.garaUser.id) });
});

router.get('/briefing/today', requireGaraSession, (req, res) => {
  res.json({ briefing: getBriefing(req.garaUser.id) });
});

router.get('/notifications/pending', requireGaraSession, (req, res) => {
  res.json({ notifications: listPendingNotifications(req.garaUser.id) });
});

router.post('/notifications/:id/ack', requireGaraSession, (req, res) => {
  res.json({ notifications: ackNotification(req.garaUser.id, req.params.id) });
});

router.get('/push/vapid-public-key', (_req, res) => {
  res.json({
    publicKey: getPublicVapidKey(),
    configured: isPushConfigured(),
  });
});

router.post('/push/subscribe', requireGaraSession, (req, res) => {
  if (!isPushConfigured()) {
    return res.status(503).json({
      error: 'Web Push no configurado en el servidor.',
      code: 'PUSH_UNAVAILABLE',
    });
  }
  const sub = upsertSubscription(req.garaUser.id, req.body?.subscription || req.body);
  if (!sub) {
    return res.status(400).json({ error: 'Suscripción inválida.', code: 'PUSH_INVALID' });
  }
  res.json({ ok: true, subscription: { id: sub.id, endpoint: sub.endpoint } });
});

router.delete('/push/subscribe', requireGaraSession, (req, res) => {
  wipePushSubscriptions(req.garaUser.id);
  res.json({ ok: true });
});

router.get('/me/export', requireGaraSession, (req, res) => {
  const id = req.garaUser.id;
  res.json({
    exportedAt: new Date().toISOString(),
    user: req.garaUser,
    links: listPublicLinks(id),
    memory: getMemory(id),
    conversations: listConversations(id),
    reminders: listReminders(id),
    devices: exportUserDevices(id),
    deviceCommands: exportUserCommands(id),
  });
});

router.delete('/auth/account', requireGaraSession, (req, res) => {
  try {
    const id = req.garaUser.id;
    replaceMemory(id, { wipe: true });
    replaceConversations(id, []);
    wipeReminders(id);
    wipeNotifications(id);
    wipePushSubscriptions(id);
    wipeUserDevices(id);
    wipeUserCommands(id);
    const dir = dirname(config.identityFile);
    for (const folder of ['memory', 'conversations', 'reminders']) {
      try {
        rmSync(join(dir, folder, `${id}.json`), { force: true });
      } catch {
        /* ignore */
      }
    }
    deleteUserAccount(id);
    res.json({ ok: true });
  } catch (err) {
    return sendIdentityError(res, err);
  }
});

export default router;
