import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { config } from '../config.js';

function fileFor(userId) {
  return join(dirname(config.identityFile), 'notifications', `${userId}.json`);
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
  const next = (list || []).slice(0, 30);
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(next, null, 2));
  renameSync(tmp, file);
  return next;
}

function sanitize(row) {
  if (!row || typeof row !== 'object') return null;
  const title = String(row.title || 'Gara').slice(0, 80);
  const body = String(row.body || '').slice(0, 500);
  if (!body) return null;
  return {
    id: String(row.id || randomUUID()),
    title,
    body,
    tag: String(row.tag || 'gara').slice(0, 64),
    kind: String(row.kind || 'reminder').slice(0, 32),
    url: String(row.url || '/').slice(0, 180),
    createdAt: Number(row.createdAt) || Date.now(),
    ack: Boolean(row.ack),
  };
}

export function queueNotification(userId, patch = {}) {
  const item = sanitize({ ...patch, id: randomUUID(), ack: false, createdAt: Date.now() });
  if (!item) return null;
  const list = load(userId).filter((n) => !n.ack);
  if (item.tag && list.some((n) => n.tag === item.tag)) {
    return list.find((n) => n.tag === item.tag);
  }
  save(userId, [item, ...list]);
  return item;
}

export function listPendingNotifications(userId) {
  return load(userId).filter((n) => !n.ack);
}

export function ackNotification(userId, id) {
  const list = load(userId);
  const hit = list.find((n) => n.id === id);
  if (!hit) return listPendingNotifications(userId);
  hit.ack = true;
  save(userId, list);
  return listPendingNotifications(userId);
}

export function wipeNotifications(userId) {
  save(userId, []);
}
