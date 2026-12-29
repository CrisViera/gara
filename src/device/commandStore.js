import { randomUUID } from 'node:crypto';
import { atomicWriteJson, pathUnderData, readJson } from '../reliability/util.js';
import { hashSecret, issueClaimToken, issueNonce, secretsEqual } from './deviceAuth.js';
import { isAllowedAction, sanitizePayload } from './devicePolicy.js';

const DEFAULT_TTL_MS = Number(process.env.GARA_DEVICE_COMMAND_TTL_MS || 15 * 60 * 1000);
const CLAIM_STALE_MS = Number(process.env.GARA_DEVICE_CLAIM_STALE_MS || 2 * 60 * 1000);
const MAX_COMMANDS = 400;
const MAX_PENDING_PER_DEVICE = 20;

function commandsFile() {
  return pathUnderData('device-commands.json');
}

function load() {
  const parsed = readJson(commandsFile(), { commands: [] });
  return {
    commands: Array.isArray(parsed.commands) ? parsed.commands.map(sanitizeCommand).filter(Boolean) : [],
  };
}

function save(data) {
  const commands = data.commands
    .map(sanitizeCommand)
    .filter(Boolean)
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, MAX_COMMANDS);
  atomicWriteJson(commandsFile(), { commands });
  return commands;
}

function sanitizeResult(raw) {
  if (!raw || typeof raw !== 'object') return null;
  return {
    ok: Boolean(raw.ok),
    message: String(raw.message || raw.mensaje || '').replace(/\s+/g, ' ').trim().slice(0, 240) || null,
    battery: Number.isFinite(Number(raw.battery)) ? Math.min(100, Math.max(0, Number(raw.battery))) : null,
    detail: String(raw.detail || '').replace(/\s+/g, ' ').trim().slice(0, 240) || null,
  };
}

function sanitizeCommand(row) {
  if (!row || typeof row !== 'object') return null;
  const id = String(row.id || '').trim();
  const action = String(row.action || '').trim();
  if (!id || !isAllowedAction(action)) return null;
  const status = String(row.status || 'pending');
  const allowedStatus = new Set(['pending', 'claimed', 'completed', 'failed', 'expired', 'cancelled']);
  return {
    id,
    deviceId: String(row.deviceId || ''),
    userId: String(row.userId || ''),
    action,
    payload: row.payload && typeof row.payload === 'object' ? row.payload : {},
    status: allowedStatus.has(status) ? status : 'pending',
    createdAt: Number(row.createdAt) || Date.now(),
    expiresAt: Number(row.expiresAt) || Date.now(),
    claimedAt: Number(row.claimedAt) || null,
    completedAt: Number(row.completedAt) || null,
    nonce: String(row.nonce || ''),
    claimTokenHash: String(row.claimTokenHash || ''),
    toolName: String(row.toolName || ''),
    confirmedAt: Number(row.confirmedAt) || null,
    result: sanitizeResult(row.result),
  };
}

function expireInPlace(data, now = Date.now()) {
  for (const cmd of data.commands) {
    if ((cmd.status === 'pending' || cmd.status === 'claimed') && cmd.expiresAt <= now) {
      cmd.status = 'expired';
      cmd.completedAt = now;
      cmd.claimTokenHash = '';
    }
  }
  return data;
}

export function publicCommand(cmd) {
  if (!cmd) return null;
  return {
    id: cmd.id,
    deviceId: cmd.deviceId,
    action: cmd.action,
    payload: cmd.payload,
    status: cmd.status,
    createdAt: cmd.createdAt,
    expiresAt: cmd.expiresAt,
    claimedAt: cmd.claimedAt,
    completedAt: cmd.completedAt,
    toolName: cmd.toolName,
    result: cmd.result,
  };
}

export function expireCommands(now = Date.now()) {
  const data = expireInPlace(load(), now);
  save(data);
  return data.commands.filter((c) => c.status === 'expired').length;
}

export function enqueueCommand({
  userId,
  deviceId,
  action,
  payload,
  toolName,
  ttlMs = DEFAULT_TTL_MS,
  confirmedAt = Date.now(),
} = {}) {
  if (!userId || !deviceId) {
    const err = new Error('Falta el iPhone vinculado.');
    err.code = 'DEVICE_NOT_LINKED';
    err.status = 409;
    throw err;
  }
  const cleanPayload = sanitizePayload(action, payload);
  const data = expireInPlace(load());
  const pending = data.commands.filter(
    (c) => c.deviceId === deviceId && (c.status === 'pending' || c.status === 'claimed'),
  );
  if (pending.length >= MAX_PENDING_PER_DEVICE) {
    const err = new Error('Hay demasiadas órdenes pendientes en el iPhone. Espera a que el atajo las recoja.');
    err.code = 'DEVICE_QUEUE_FULL';
    err.status = 429;
    throw err;
  }
  const now = Date.now();
  const cmd = sanitizeCommand({
    id: randomUUID(),
    deviceId,
    userId,
    action,
    payload: cleanPayload,
    status: 'pending',
    createdAt: now,
    expiresAt: now + Math.max(30_000, Number(ttlMs) || DEFAULT_TTL_MS),
    claimedAt: null,
    completedAt: null,
    nonce: issueNonce(),
    claimTokenHash: '',
    toolName: toolName || '',
    confirmedAt,
    result: null,
  });
  data.commands.unshift(cmd);
  save(data);
  return publicCommand(cmd);
}

export function listUserCommands(userId, { limit = 12 } = {}) {
  const data = expireInPlace(load());
  save(data);
  return data.commands
    .filter((c) => c.userId === userId)
    .slice(0, Math.max(1, Math.min(40, Number(limit) || 12)))
    .map(publicCommand);
}

export function getCommand(id) {
  const data = expireInPlace(load());
  save(data);
  return publicCommand(data.commands.find((c) => c.id === id) || null);
}

export function claimNextCommand(deviceId) {
  const now = Date.now();
  const data = expireInPlace(load(), now);
  const staleBefore = now - CLAIM_STALE_MS;
  const candidates = data.commands
    .filter((c) => {
      if (c.deviceId !== deviceId) return false;
      if (c.status === 'pending') return true;
      if (c.status === 'claimed' && c.claimedAt && c.claimedAt <= staleBefore) return true;
      return false;
    })
    .sort((a, b) => a.createdAt - b.createdAt);
  const next = candidates[0] || null;
  if (!next) {
    save(data);
    return null;
  }
  const claimToken = issueClaimToken();
  next.status = 'claimed';
  next.claimedAt = now;
  next.claimTokenHash = hashSecret(claimToken);
  save(data);
  return {
    command: {
      id: next.id,
      nonce: next.nonce,
      claimToken,
      action: next.action,
      payload: next.payload,
      expiresAt: next.expiresAt,
    },
  };
}

export function completeCommand({
  deviceId,
  commandId,
  nonce,
  claimToken,
  ok,
  result,
} = {}) {
  const now = Date.now();
  const data = expireInPlace(load(), now);
  const cmd = data.commands.find((c) => c.id === commandId);
  if (!cmd || cmd.deviceId !== deviceId) {
    const err = new Error('Orden no encontrada.');
    err.status = 404;
    err.code = 'DEVICE_COMMAND_NOT_FOUND';
    throw err;
  }
  if (cmd.status === 'expired') {
    const err = new Error('Esa orden ha caducado.');
    err.status = 409;
    err.code = 'DEVICE_COMMAND_EXPIRED';
    throw err;
  }
  if (cmd.status === 'completed' || cmd.status === 'failed' || cmd.status === 'cancelled') {
    const err = new Error('Esa orden ya se cerró. No se puede repetir.');
    err.status = 409;
    err.code = 'DEVICE_COMMAND_REPLAY';
    throw err;
  }
  if (cmd.status !== 'claimed') {
    const err = new Error('Esa orden aún no se ha recogido.');
    err.status = 409;
    err.code = 'DEVICE_COMMAND_NOT_CLAIMED';
    throw err;
  }
  if (!secretsEqual(cmd.nonce, String(nonce || '')) || !secretsEqual(cmd.claimTokenHash, hashSecret(claimToken))) {
    const err = new Error('La confirmación de la orden no es válida.');
    err.status = 403;
    err.code = 'DEVICE_COMMAND_REPLAY';
    throw err;
  }
  cmd.status = ok ? 'completed' : 'failed';
  cmd.completedAt = now;
  cmd.claimTokenHash = '';
  cmd.result = sanitizeResult({ ...(result || {}), ok: Boolean(ok) });
  save(data);
  return publicCommand(cmd);
}

export function cancelCommand(userId, commandId) {
  const data = expireInPlace(load());
  const cmd = data.commands.find((c) => c.id === commandId && c.userId === userId);
  if (!cmd) return null;
  if (cmd.status !== 'pending' && cmd.status !== 'claimed') return publicCommand(cmd);
  cmd.status = 'cancelled';
  cmd.completedAt = Date.now();
  cmd.claimTokenHash = '';
  save(data);
  return publicCommand(cmd);
}

export function wipeUserCommands(userId) {
  if (!userId) return;
  const data = load();
  data.commands = data.commands.filter((c) => c.userId !== userId);
  save(data);
}

export function exportUserCommands(userId) {
  return listUserCommands(userId, { limit: 40 });
}
