import { flags, pathUnderData, readJson, atomicWriteJson, stableHash } from './util.js';

const TTL_MS = 15 * 60 * 1000;

function file(userId) {
  return pathUnderData('reliability', 'idempotency', `${userId || 'anon'}.json`);
}

function load(userId) {
  const raw = readJson(file(userId), { entries: {} });
  const now = Date.now();
  const entries = {};
  for (const [k, v] of Object.entries(raw.entries || {})) {
    if (v?.expiresAt > now) entries[k] = v;
  }
  return { entries };
}

function save(userId, data) {
  atomicWriteJson(file(userId), data);
}

export function idempotencyKey(toolName, args = {}, userText = '') {
  const scrubbed = { ...(args || {}) };
  delete scrubbed.confirmed;
  delete scrubbed._idempotencyKey;
  return stableHash({ tool: toolName, args: scrubbed, text: String(userText || '').slice(0, 200) });
}

export function idempotencyGet(userId, key) {
  if (!flags().idempotency || !key) return null;
  const data = load(userId);
  return data.entries[key] || null;
}

export function idempotencyPut(userId, key, result) {
  if (!flags().idempotency || !key) return;
  const data = load(userId);
  data.entries[key] = {
    at: Date.now(),
    expiresAt: Date.now() + TTL_MS,
    result,
  };
  // cap
  const keys = Object.keys(data.entries);
  if (keys.length > 200) {
    keys
      .sort((a, b) => (data.entries[a].at || 0) - (data.entries[b].at || 0))
      .slice(0, keys.length - 200)
      .forEach((k) => delete data.entries[k]);
  }
  save(userId, data);
}
