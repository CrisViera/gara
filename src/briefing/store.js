import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { config } from '../config.js';

function dayKey(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

function fileFor(userId) {
  return join(dirname(config.identityFile), 'briefings', `${userId}.json`);
}

function load(userId) {
  if (!userId) return {};
  try {
    const parsed = JSON.parse(readFileSync(fileFor(userId), 'utf8'));
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch (err) {
    if (err.code === 'ENOENT') return {};
    throw err;
  }
}

function save(userId, data) {
  if (!userId) return data;
  const file = fileFor(userId);
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(data, null, 2));
  renameSync(tmp, file);
  return data;
}

export function getBriefing(userId, day = dayKey()) {
  const row = load(userId)[day];
  if (!row?.text) return null;
  return {
    day,
    text: String(row.text),
    generatedAt: row.generatedAt || null,
    pushSent: Boolean(row.pushSent),
  };
}

export function setBriefing(userId, text, day = dayKey()) {
  const clean = String(text || '').trim();
  if (!clean) return null;
  const all = load(userId);
  all[day] = {
    text: clean.slice(0, 4000),
    generatedAt: Date.now(),
    pushSent: Boolean(all[day]?.pushSent),
  };
  const keys = Object.keys(all).sort().slice(-14);
  const trimmed = Object.fromEntries(keys.map((k) => [k, all[k]]));
  save(userId, trimmed);
  return getBriefing(userId, day);
}

export function setBriefingPushSent(userId, sent = true, day = dayKey()) {
  const all = load(userId);
  if (!all[day]) return null;
  all[day].pushSent = Boolean(sent);
  save(userId, all);
  return getBriefing(userId, day);
}

export { dayKey as briefingDayKey };
