import { config } from '../config.js';
import { listUserIds, findUserById, getDecryptedLinks, publicUser } from '../identity/store.js';
import { runWithIdentity } from '../identity/context.js';
import { getMemory } from '../memory/store.js';
import { listReminders, markFired } from '../reminders/store.js';
import { getBriefing, setBriefing, briefingDayKey } from '../briefing/store.js';
import { dispatchNotification } from '../push/dispatch.js';
import { garaPrepareDay } from '../adapters/backlog.js';
import { apiFetch, executeTool } from '../adapters/index.js';
import { formatReminder } from '../reminders/store.js';
import { maybeNotifyOps } from '../ops/watch.js';
import { startHostSampler } from '../ops/hostSample.js';
import { listQueuedActions, takeRetryBatch, markQueueItem } from '../reliability/queue.js';
import { flags } from '../reliability/util.js';
import { listCircuits } from '../reliability/circuitBreaker.js';
import { expireCommands } from '../device/commandStore.js';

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

  if (!dueBriefing(memory, now)) {
    await maybeRetryQueue(userId, identityFor(user));
    return;
  }
  if (getBriefing(userId, day)?.text) {
    await maybeRetryQueue(userId, identityFor(user));
    return;
  }

  const identity = identityFor(user);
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

  await maybeRetryQueue(userId, identity);
  await maybeNotifyCircuit(userId);
}

function identityFor(user) {
  return { user: publicUser(user), links: getDecryptedLinks(user.id) };
}

async function maybeRetryQueue(userId, identity) {
  if (!flags().queue) return;
  const pending = listQueuedActions(userId);
  if (!pending.length) return;
  const batch = takeRetryBatch(userId, 2);
  if (!batch.length) return;
  await runWithIdentity(identity, async () => {
    for (const item of batch) {
      try {
        // eslint-disable-next-line no-await-in-loop
        await executeTool(item.toolName, { ...item.arguments, confirmed: true });
        markQueueItem(userId, item.id, { status: 'done' });
      } catch (err) {
        markQueueItem(userId, item.id, {
          status: Number(item.attempts || 0) >= 5 ? 'failed' : 'pending',
          error: err.message,
        });
      }
    }
  });
  const left = listQueuedActions(userId).length;
  if (left === 0) {
    await dispatchNotification(userId, {
      title: 'Gara',
      body: 'He reintentado pedidos pendientes y ya están al día.',
      tag: 'gara-queue-ok',
      kind: 'ops',
    });
  }
}

async function maybeNotifyCircuit(userId) {
  const open = listCircuits().filter((c) => c.state === 'open');
  if (!open.length) return;
  await dispatchNotification(userId, {
    title: 'Gara · apps en pausa',
    body: `Circuito abierto: ${open.map((c) => c.app).join(', ')}. Las reintento sola en un rato.`,
    tag: 'gara-circuit',
    kind: 'ops',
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
    try {
      expireCommands();
    } catch (err) {
      console.warn('[device-expire]', err?.message || err);
    }
  };
  startHostSampler();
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
