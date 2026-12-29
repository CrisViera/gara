import { randomUUID } from 'node:crypto';
import { atomicWriteJson, pathUnderData, readJson } from '../reliability/util.js';
import {
  hashSecret,
  issueDeviceToken,
  issuePairingCode,
  looksLikeDeviceToken,
  normalizePairingCode,
  secretsEqual,
} from './deviceAuth.js';
import { DEFAULT_CAPABILITIES, DEVICE_PLATFORM, sanitizeCapabilities } from './devicePolicy.js';

const PAIRING_TTL_MS = Number(process.env.GARA_DEVICE_PAIRING_TTL_MS || 10 * 60 * 1000);
const MAX_DEVICES_PER_USER = 5;

function devicesFile() {
  return pathUnderData('devices.json');
}

function empty() {
  return { devices: [], pairings: [] };
}

function load() {
  const parsed = readJson(devicesFile(), empty());
  return {
    devices: Array.isArray(parsed.devices) ? parsed.devices.map(sanitizeDevice).filter(Boolean) : [],
    pairings: Array.isArray(parsed.pairings) ? parsed.pairings.map(sanitizePairing).filter(Boolean) : [],
  };
}

function save(data) {
  atomicWriteJson(devicesFile(), {
    devices: data.devices,
    pairings: data.pairings,
  });
}

function sanitizeDevice(row) {
  if (!row || typeof row !== 'object') return null;
  const id = String(row.id || '').trim();
  const userId = String(row.userId || '').trim();
  const tokenHash = String(row.tokenHash || '').trim();
  if (!id || !userId || !tokenHash) return null;
  return {
    id,
    userId,
    name: String(row.name || 'iPhone').replace(/\s+/g, ' ').trim().slice(0, 60) || 'iPhone',
    platform: DEVICE_PLATFORM,
    tokenHash,
    createdAt: Number(row.createdAt) || Date.now(),
    lastSeenAt: Number(row.lastSeenAt) || null,
    revokedAt: Number(row.revokedAt) || null,
    capabilities: sanitizeCapabilities(row.capabilities),
  };
}

function sanitizePairing(row) {
  if (!row || typeof row !== 'object') return null;
  const codeHash = String(row.codeHash || '').trim();
  const userId = String(row.userId || '').trim();
  if (!codeHash || !userId) return null;
  return {
    id: String(row.id || randomUUID()),
    userId,
    codeHash,
    name: String(row.name || 'iPhone').slice(0, 60),
    createdAt: Number(row.createdAt) || Date.now(),
    expiresAt: Number(row.expiresAt) || Date.now(),
    consumedAt: Number(row.consumedAt) || null,
  };
}

function prunePairings(data, now = Date.now()) {
  data.pairings = data.pairings.filter((p) => !p.consumedAt && p.expiresAt > now);
  return data;
}

export function publicDevice(device) {
  if (!device) return null;
  return {
    id: device.id,
    name: device.name,
    platform: device.platform,
    createdAt: device.createdAt,
    lastSeenAt: device.lastSeenAt,
    revokedAt: device.revokedAt,
    capabilities: device.capabilities,
    active: !device.revokedAt,
  };
}

export function listDevices(userId, { includeRevoked = false } = {}) {
  if (!userId) return [];
  return load()
    .devices.filter((d) => d.userId === userId && (includeRevoked || !d.revokedAt))
    .map(publicDevice);
}

export function listActiveDevices(userId) {
  return listDevices(userId).filter((d) => d.active);
}

export function findDeviceById(id) {
  return load().devices.find((d) => d.id === id) || null;
}

export function findActiveDeviceByToken(token) {
  if (!looksLikeDeviceToken(token)) return null;
  const tokenHash = hashSecret(token);
  const hit = load().devices.find((d) => secretsEqual(d.tokenHash, tokenHash));
  if (!hit || hit.revokedAt) return null;
  return hit;
}

export function pickActiveDevice(userId, deviceId = null) {
  const data = load();
  const active = data.devices.filter((d) => d.userId === userId && !d.revokedAt);
  if (deviceId) return active.find((d) => d.id === deviceId) || null;
  if (active.length === 1) return active[0];
  if (!active.length) return null;
  return active.sort((a, b) => (b.lastSeenAt || b.createdAt) - (a.lastSeenAt || a.createdAt))[0];
}

export function touchDevice(deviceId) {
  const data = load();
  const device = data.devices.find((d) => d.id === deviceId);
  if (!device || device.revokedAt) return null;
  device.lastSeenAt = Date.now();
  save(data);
  return device;
}

export function createPairingCode(userId, { name } = {}) {
  if (!userId) {
    const err = new Error('Inicia sesión para vincular el iPhone.');
    err.status = 401;
    err.code = 'AUTH_REQUIRED';
    throw err;
  }
  const data = prunePairings(load());
  const activeCount = data.devices.filter((d) => d.userId === userId && !d.revokedAt).length;
  if (activeCount >= MAX_DEVICES_PER_USER) {
    const err = new Error('Ya hay demasiados iPhone vinculados. Revoca uno antes de añadir otro.');
    err.status = 409;
    err.code = 'DEVICE_LIMIT';
    throw err;
  }
  const code = issuePairingCode();
  const now = Date.now();
  data.pairings.push({
    id: randomUUID(),
    userId,
    codeHash: hashSecret(normalizePairingCode(code)),
    name: String(name || 'iPhone').replace(/\s+/g, ' ').trim().slice(0, 60) || 'iPhone',
    createdAt: now,
    expiresAt: now + PAIRING_TTL_MS,
    consumedAt: null,
  });
  save(data);
  return {
    code,
    expiresAt: now + PAIRING_TTL_MS,
    ttlMs: PAIRING_TTL_MS,
  };
}

export function consumePairingCode(rawCode, { name } = {}) {
  const code = normalizePairingCode(rawCode);
  if (code.length !== 8) {
    const err = new Error('Código de vinculación no válido.');
    err.status = 400;
    err.code = 'DEVICE_PAIR_INVALID';
    throw err;
  }
  const data = prunePairings(load());
  const codeHash = hashSecret(code);
  const pairing = data.pairings.find((p) => secretsEqual(p.codeHash, codeHash) && !p.consumedAt);
  if (!pairing || pairing.expiresAt <= Date.now()) {
    const err = new Error('Ese código ha caducado o no existe. Genera otro en Cuenta.');
    err.status = 400;
    err.code = 'DEVICE_PAIR_EXPIRED';
    throw err;
  }
  pairing.consumedAt = Date.now();

  const token = issueDeviceToken();
  const device = sanitizeDevice({
    id: randomUUID(),
    userId: pairing.userId,
    name: String(name || pairing.name || 'iPhone').slice(0, 60),
    platform: DEVICE_PLATFORM,
    tokenHash: hashSecret(token),
    createdAt: Date.now(),
    lastSeenAt: Date.now(),
    revokedAt: null,
    capabilities: DEFAULT_CAPABILITIES,
  });
  data.devices.push(device);
  save(data);
  return { device: publicDevice(device), token, userId: pairing.userId };
}

export function revokeDevice(userId, deviceId) {
  const data = load();
  const device = data.devices.find((d) => d.id === deviceId && d.userId === userId);
  if (!device) return null;
  if (!device.revokedAt) device.revokedAt = Date.now();
  save(data);
  return publicDevice(device);
}

export function wipeUserDevices(userId) {
  if (!userId) return;
  const data = load();
  data.devices = data.devices.filter((d) => d.userId !== userId);
  data.pairings = data.pairings.filter((p) => p.userId !== userId);
  save(data);
}

export function exportUserDevices(userId) {
  return listDevices(userId, { includeRevoked: true });
}
