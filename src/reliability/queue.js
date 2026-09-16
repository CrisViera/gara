import { randomUUID } from 'node:crypto';
import { flags, pathUnderData, readJson, atomicWriteJson } from './util.js';

function file(userId) {
  return pathUnderData('reliability', 'queue', `${userId || 'anon'}.json`);
}

function load(userId) {
  return readJson(file(userId), { items: [] });
}

function save(userId, data) {
  atomicWriteJson(file(userId), { items: (data.items || []).slice(0, 50) });
}

export function enqueueFailedAction(userId, { toolName, arguments: args, error, app } = {}) {
  if (!flags().queue || !userId || !toolName) return null;
  const data = load(userId);
  const item = {
    id: randomUUID().slice(0, 12),
    toolName,
    arguments: args || {},
    app: app || String(toolName).split('_')[0],
    error: String(error || '').slice(0, 240),
    status: 'pending',
    attempts: 0,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
  data.items.unshift(item);
  save(userId, data);
  return item;
}

export function listQueuedActions(userId, { includeDone = false } = {}) {
  const items = load(userId).items || [];
  return includeDone ? items : items.filter((i) => i.status === 'pending' || i.status === 'retrying');
}

export function markQueueItem(userId, id, patch = {}) {
  const data = load(userId);
  data.items = (data.items || []).map((i) =>
    i.id === id ? { ...i, ...patch, updatedAt: Date.now() } : i,
  );
  save(userId, data);
}

export function cancelQueueItem(userId, id) {
  markQueueItem(userId, id, { status: 'cancelled' });
}

export function takeRetryBatch(userId, limit = 3) {
  const data = load(userId);
  const pending = (data.items || []).filter((i) => i.status === 'pending').slice(0, limit);
  for (const item of pending) {
    item.status = 'retrying';
    item.attempts = Number(item.attempts || 0) + 1;
    item.updatedAt = Date.now();
  }
  save(userId, data);
  return pending;
}
