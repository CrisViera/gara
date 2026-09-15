import { config } from '../config.js';
import { listUserIds, findUserById, getDecryptedLinks, publicUser } from '../identity/store.js';
import { runWithIdentity } from '../identity/context.js';
import { getMemory } from '../memory/store.js';
import { listReminders, markFired } from '../reminders/store.js';
import { getBriefing, setBriefing, briefingDayKey } from '../briefing/store.js';
import { dispatchNotification } from '../push/dispatch.js';
import { garaPrepareDay } from '../adapters/backlog.js';
import { apiFetch } from '../adapters/index.js';
import { formatReminder } from '../reminders/store.js';
import { maybeNotifyOps } from '../ops/watch.js';

const DAY = () => briefingDayKey();
const TICK_MS = Number(process.env.GARA_SCHEDULER_MS || 60_000);

function dueReminder(item, now = Date.now()) {
  if (!item || item.done) return false;
  if (item.at) return now >= item.at;
  if (item.hour == null) return false;
  if (item.lastFired === DAY()) return false;
  const when = new Date(now);
  when.setHours(Number(item.hour), Number(item.minute) || 0, 0, 0);
  const delta = now - when.getTime();
  return delta >= 0 && delta < 15 * 60 * 1000;
}

function dueBriefing(memory, now = Date.now()) {
  if (memory?.briefingOn === false || memory?.notifyOn === false) return false;
  const hour = Number(memory?.briefingHour ?? 8);
  const when = new Date(now);
  when.setHours(hour, 0, 0, 0);
  const delta = now - when.getTime();
  return delta >= 0 && delta < 20 * 60 * 1000;
}

async function runUserTick(userId) {
  const user = findUserById(userId);
  if (!user) return;

  const memory = getMemory(userId);
  const now = Date.now();
  const day = DAY();

  for (const item of listReminders(userId)) {
    if (!dueReminder(item, now)) continue;
    await dispatchNotification(userId, {
      title: 'Gara',
      body: formatReminder(item),
      tag: `gara-rem-${item.id}`,
      kind: 'reminder',
    });
    markFired(userId, item.id, day);
  }

  if (!dueBriefing(memory, now)) return;
  if (getBriefing(userId, day)?.text) return;

  const identity = { user: publicUser(user), links: getDecryptedLinks(userId) };
  let text = '';
  try {
    await runWithIdentity(identity, async () => {
      const result = await garaPrepareDay({ apiFetch, dryRun: config.dryRun });
      text = String(result?.mensaje || '').trim();
    });
  } catch {
    text = 'Abre Gara para ver tu resumen del día.';
  }
  if (!text) text = 'Tu día te espera. Abre Gara cuando quieras.';
  setBriefing(userId, text, day);
  const who = String(user.name || '').split(/\s+/)[0] || '';
  await dispatchNotification(userId, {
    title: who ? `Buenos días, ${who}` : 'Buenos días',
    body: text.length > 220 ? `${text.slice(0, 217)}…` : text,
    tag: 'gara-briefing',
    kind: 'briefing',
  });
}

let timer = null;

export function startScheduler() {
  if (timer || process.env.GARA_SCHEDULER === '0') return;
  const tick = () => {
    for (const userId of listUserIds()) {
      runUserTick(userId).catch((err) => {
        console.warn('[scheduler]', userId, err?.message || err);
      });
    }
    maybeNotifyOps().catch((err) => {
      console.warn('[ops-watch]', err?.message || err);
    });
  };
  tick();
  timer = setInterval(tick, TICK_MS);
  if (typeof timer.unref === 'function') timer.unref();
}

export function stopScheduler() {
  if (timer) clearInterval(timer);
  timer = null;
}

/** Expuesto para tests. */
export { runUserTick, dueReminder, dueBriefing };
