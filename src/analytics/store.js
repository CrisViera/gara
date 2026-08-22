import {
  appendFileSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import { dirname, join } from 'node:path';
import { config } from '../config.js';

const ANON_AFTER_MS = 30 * 24 * 60 * 60 * 1000;

function analyticsDir() {
  return join(dirname(config.identityFile), 'analytics');
}

function monthFile(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  const ym = d.toISOString().slice(0, 7);
  return join(analyticsDir(), `events-${ym}.jsonl`);
}

function dailyDir() {
  return join(analyticsDir(), 'daily');
}

function dailyFile(dateKey) {
  return join(dailyDir(), `${dateKey}.json`);
}

function ensureDir() {
  mkdirSync(analyticsDir(), { recursive: true });
  mkdirSync(dailyDir(), { recursive: true });
}

function migrateLegacyEvents() {
  const legacy = join(analyticsDir(), 'events.jsonl');
  try {
    if (!statSync(legacy).isFile()) return;
    renameSync(legacy, monthFile(new Date()));
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }
}

export function hashUserId(userId) {
  if (!userId) return null;
  return createHash('sha256').update(String(userId)).digest('hex').slice(0, 12);
}

function sanitizeRow(row) {
  if (!row || typeof row !== 'object') return row;
  const age = Date.now() - Number(row.ts || 0);
  if (age > ANON_AFTER_MS && row.userId) {
    return { ...row, userId: hashUserId(row.userId) };
  }
  return row;
}

/**
 * @param {{ type: string, userId?: string|null, meta?: object }} event
 */
export function recordEvent({ type, userId = null, meta = {} }) {
  try {
    ensureDir();
    migrateLegacyEvents();
    const row = {
      id: randomUUID(),
      ts: Date.now(),
      type: String(type),
      userId: userId ? String(userId) : null,
      meta: meta && typeof meta === 'object' ? meta : {},
    };
    appendFileSync(monthFile(new Date(row.ts)), `${JSON.stringify(row)}\n`, 'utf8');
    return row;
  } catch (err) {
    console.warn('[analytics] recordEvent failed', err.message);
    return null;
  }
}

function listEventFiles() {
  ensureDir();
  migrateLegacyEvents();
  try {
    return readdirSync(analyticsDir())
      .filter((f) => f.startsWith('events-') && f.endsWith('.jsonl'))
      .sort();
  } catch {
    return [];
  }
}

export function readEvents({ sinceMs = 0, untilMs = Infinity, limit = 100000 } = {}) {
  const files = listEventFiles();
  const out = [];
  for (const file of files) {
    try {
      const raw = readFileSync(join(analyticsDir(), file), 'utf8');
      for (const line of raw.split('\n')) {
        if (!line.trim()) continue;
        try {
          const row = sanitizeRow(JSON.parse(line));
          if (row.ts >= sinceMs && row.ts <= untilMs) out.push(row);
        } catch {
          /* skip */
        }
      }
    } catch (err) {
      if (err.code !== 'ENOENT') throw err;
    }
  }
  out.sort((a, b) => a.ts - b.ts);
  if (out.length > limit) return out.slice(out.length - limit);
  return out;
}

export function readDailyAggregate(dateKey) {
  try {
    return JSON.parse(readFileSync(dailyFile(dateKey), 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') return null;
    throw err;
  }
}

export function saveDailyAggregate(dateKey, payload) {
  ensureDir();
  const file = dailyFile(dateKey);
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(payload, null, 2));
  renameSync(tmp, file);
}

export function listDailyAggregates({ sinceKey = '1970-01-01', untilKey = '2999-12-31' } = {}) {
  ensureDir();
  try {
    return readdirSync(dailyDir())
      .filter((f) => f.endsWith('.json'))
      .map((f) => f.replace(/\.json$/, ''))
      .filter((d) => d >= sinceKey && d <= untilKey)
      .sort();
  } catch {
    return [];
  }
}

export { analyticsDir, dailyFile };
