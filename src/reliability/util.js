import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { config } from '../config.js';

export function dataRoot() {
  return dirname(config.identityFile);
}

export function atomicWriteJson(file, data) {
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(data, null, 2));
  renameSync(tmp, file);
}

export function readJson(file, fallback) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch (err) {
    if (err?.code === 'ENOENT') return fallback;
    throw err;
  }
}

export function stableHash(input) {
  return createHash('sha256').update(JSON.stringify(input)).digest('hex').slice(0, 32);
}

export function flags() {
  return {
    queue: bool('GARA_FEATURE_QUEUE', true),
    circuit: bool('GARA_FEATURE_CIRCUIT', true),
    idempotency: bool('GARA_FEATURE_IDEMPOTENCY', true),
    audit: bool('GARA_FEATURE_AUDIT', true),
    anomaly: bool('GARA_FEATURE_ANOMALY', true),
    readOnly: bool('GARA_READ_ONLY', false),
    health: bool('GARA_FEATURE_HEALTH', true),
    storeCredentials: bool('GARA_STORE_APP_CREDENTIALS', false),
  };
}

export function boolEnv(name, def = false) {
  return bool(name, def);
}

function bool(name, def) {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return def;
  return String(raw).toLowerCase() !== 'false' && raw !== '0';
}

export function isAppEnabled(appKey) {
  const disabled = String(process.env.GARA_DISABLED_APPS || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return !disabled.includes(String(appKey || '').toLowerCase());
}

export function pathUnderData(...parts) {
  return join(dataRoot(), ...parts);
}

export function ensureDataDir(...parts) {
  const dir = pathUnderData(...parts);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  return dir;
}
