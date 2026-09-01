import webpush from 'web-push';
import { config } from '../config.js';
import { getVapidKeys } from './vapid.js';
import { listSubscriptions, removeSubscription } from './store.js';

let configured = false;

function ensureConfigured() {
  const keys = getVapidKeys();
  if (!keys) return false;
  if (!configured) {
    webpush.setVapidDetails(
      config.vapidSubject,
      keys.publicKey,
      keys.privateKey,
    );
    configured = true;
  }
  return true;
}

/**
 * @param {string} userId
 * @param {{ title?: string, body?: string, tag?: string, url?: string, notificationId?: string }} payload
 * @returns {Promise<number>} suscripciones a las que se envió
 */
export async function sendPushToUser(userId, payload = {}) {
  if (!ensureConfigured()) return 0;

  const body = JSON.stringify({
    title: payload.title || 'Gara',
    body: payload.body || '',
    tag: payload.tag || 'gara',
    url: payload.url || '/',
    notificationId: payload.notificationId || null,
  });

  const subs = listSubscriptions(userId);
  let sent = 0;
  for (const sub of subs) {
    try {
      await webpush.sendNotification(sub, body, { TTL: 86400 });
      sent += 1;
    } catch (err) {
      const code = Number(err?.statusCode);
      if (code === 404 || code === 410) {
        removeSubscription(userId, sub.endpoint);
      }
    }
  }
  return sent;
}

export function isPushConfigured() {
  return Boolean(getVapidKeys());
}
