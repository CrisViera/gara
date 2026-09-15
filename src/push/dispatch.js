import { queueNotification, ackNotification } from '../notifications/store.js';
import { setBriefingPushSent } from '../briefing/store.js';
import { sendPushToUser } from './send.js';

/**
 * Encola la notificación y la envía por Web Push si hay suscripción.
 * Si el push llega, marca ack para no duplicar en polling del cliente.
 */
export async function dispatchNotification(userId, patch = {}) {
  const item = queueNotification(userId, patch);
  if (!item) return { item: null, pushSent: 0 };

  const pushSent = await sendPushToUser(userId, {
    title: item.title,
    body: item.body,
    tag: item.tag,
    url: item.url || '/',
    notificationId: item.id,
  });

  if (pushSent > 0) {
    ackNotification(userId, item.id);
    if (item.kind === 'briefing') {
      setBriefingPushSent(userId, true);
    }
  }

  return { item, pushSent };
}
