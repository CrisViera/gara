import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { config } from '../config.js';

function fileFor(userId) {
  return join(dirname(config.identityFile), 'reminders', `${userId}.json`);
}

function load(userId) {
  if (!userId) return [];
  try {
    const parsed = JSON.parse(readFileSync(fileFor(userId), 'utf8'));
    return Array.isArray(parsed) ? parsed.map(sanitize).filter(Boolean) : [];
  } catch (err) {
    if (err.code === 'ENOENT') return [];
    throw err;
  }
}

function save(userId, list) {
  if (!userId) return list;
  const file = fileFor(userId);
  mkdirSync(dirname(file), { recursive: true });
  const next = (list || []).map(sanitize).filter(Boolean).slice(0, 40);
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(next, null, 2));
  renameSync(tmp, file);
  return next;
}

function sanitize(row) {
  if (!row || typeof row !== 'object') return null;
  const text = String(row.text || '').replace(/\s+/g, ' ').trim().slice(0, 160);
  if (!text) return null;
  const hour = row.hour == null ? null : Math.min(23, Math.max(0, Number(row.hour)));
  const minute = row.minute == null ? 0 : Math.min(59, Math.max(0, Number(row.minute)));
  return {
    id: String(row.id || randomUUID()),
    text,
    hour: Number.isFinite(hour) ? hour : null,
    minute: Number.isFinite(minute) ? minute : 0,
    at: Number(row.at) > 0 ? Number(row.at) : null,
    once: Boolean(row.once || row.at),
    done: Boolean(row.done),
    lastFired: String(row.lastFired || ''),
    createdAt: Number(row.createdAt) || Date.now(),
  };
}

export function listReminders(userId) {
  return load(userId).filter((r) => !r.done);
}

export function addReminder(userId, patch = {}) {
  const item = sanitize({
    ...patch,
    id: randomUUID(),
    done: false,
    lastFired: '',
    createdAt: Date.now(),
  });
  if (!item) return null;
  const list = [item, ...load(userId)];
  save(userId, list);
  return item;
}

export function cancelReminder(userId, query) {
  const q = String(query || '').toLowerCase().trim();
  const list = load(userId);
  const hit = list.find((r) => !r.done && (r.id === q || r.text.toLowerCase().includes(q)));
  if (!hit) return null;
  hit.done = true;
  save(userId, list);
  return hit;
}

export function markFired(userId, id, dayKey) {
  const list = load(userId);
  const hit = list.find((r) => r.id === id);
  if (!hit) return list;
  if (hit.once || hit.at) hit.done = true;
  hit.lastFired = String(dayKey || '');
  return save(userId, list);
}

export function wipeReminders(userId) {
  if (!userId) return;
  try {
    rmSync(fileFor(userId), { force: true });
  } catch {
    /* ignore */
  }
}

export function formatReminder(item) {
  if (!item) return '';
  if (item.at) {
    const d = new Date(item.at);
    return `${item.text} a las ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }
  if (item.hour != null) {
    return `${item.text} cada día a las ${String(item.hour).padStart(2, '0')}:${String(item.minute || 0).padStart(2, '0')}`;
  }
  return item.text;
}
