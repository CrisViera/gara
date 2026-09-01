import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { config } from '../config.js';

function fileFor(userId) {
  return join(dirname(config.identityFile), 'push', `${userId}.json`);
}

function load(userId) {
  if (!userId) return [];
  try {
    const parsed = JSON.parse(readFileSync(fileFor(userId), 'utf8'));
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    if (err.code === 'ENOENT') return [];
    throw err;
  }
}

function save(userId, list) {
  if (!userId) return list;
  const file = fileFor(userId);
  mkdirSync(dirname(file), { recursive: true });
  const next = (list || []).slice(0, 8);
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(next, null, 2));
  renameSync(tmp, file);
  return next;
}

function sanitize(sub) {
  if (!sub?.endpoint || !sub?.keys?.p256dh || !sub?.keys?.auth) return null;
  return {
    id: String(sub.id || randomUUID()),
    endpoint: String(sub.endpoint),
    expirationTime: sub.expirationTime ?? null,
    keys: {
      p256dh: String(sub.keys.p256dh),
      auth: String(sub.keys.auth),
    },
    createdAt: Number(sub.createdAt) || Date.now(),
  };
}

export function listSubscriptions(userId) {
  return load(userId);
}

export function upsertSubscription(userId, subscription) {
  const row = sanitize(subscription);
  if (!row) return null;
  const list = load(userId).filter((s) => s.endpoint !== row.endpoint);
  list.unshift(row);
  save(userId, list);
  return row;
}

export function removeSubscription(userId, endpoint) {
  const list = load(userId).filter((s) => s.endpoint !== endpoint);
  save(userId, list);
  return list;
}

export function wipePushSubscriptions(userId) {
  save(userId, []);
}
