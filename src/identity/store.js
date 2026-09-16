import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import bcrypt from 'bcryptjs';
import { config } from '../config.js';
import { APP_KEYS } from './catalog.js';
import { decryptSecret, encryptSecret } from './crypto.js';

import { isOpsOwner, normalizeCapabilities } from './capabilities.js';

const empty = { users: [], links: [] };

function filePath() {
  return config.identityFile;
}

function load() {
  try {
    const raw = readFileSync(filePath(), 'utf8');
    const parsed = JSON.parse(raw);
    const users = (Array.isArray(parsed.users) ? parsed.users : []).map((u) => ({
      ...u,
      capabilities: normalizeCapabilities(u.capabilities),
    }));
    return {
      users,
      links: Array.isArray(parsed.links) ? parsed.links : [],
    };
  } catch (err) {
    if (err.code === 'ENOENT') return { ...empty, users: [], links: [] };
    throw err;
  }
}

export function loadUsers() {
  return load().users;
}

export function listUserIds() {
  return load().users.map((u) => u.id).filter(Boolean);
}

function save(data) {
  const file = filePath();
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(data, null, 2));
  renameSync(tmp, file);
}

export function publicUser(user) {
  if (!user) return null;
  const owner = isOpsOwner(user);
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    createdAt: user.createdAt,
    capabilities: normalizeCapabilities(user.capabilities),
    ops: { crowdsec: owner, openai: owner },
  };
}

export function grantCapability(email, capability) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cap = String(capability || '').trim();
  if (!cleanEmail || !cap) {
    const err = new Error('Email y capability requeridos.');
    err.status = 400;
    throw err;
  }
  const data = load();
  const user = data.users.find((u) => u.email === cleanEmail);
  if (!user) {
    const err = new Error('Usuario no encontrado.');
    err.status = 404;
    throw err;
  }
  const caps = normalizeCapabilities(user.capabilities);
  if (!caps.includes(cap)) caps.push(cap);
  user.capabilities = caps;
  save(data);
  return publicUser(user);
}

export function findUserByEmail(email) {
  const needle = String(email || '').trim().toLowerCase();
  return load().users.find((u) => u.email === needle) || null;
}

export function findUserById(id) {
  return load().users.find((u) => u.id === id) || null;
}

export async function registerUser({ name, email, password }) {
  const cleanName = String(name || '').trim();
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanPassword = String(password || '');

  if (cleanName.length < 2) {
    const err = new Error('El nombre debe tener al menos 2 caracteres.');
    err.code = 'INVALID_NAME';
    err.status = 400;
    throw err;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    const err = new Error('Email no válido.');
    err.code = 'INVALID_EMAIL';
    err.status = 400;
    throw err;
  }
  if (cleanPassword.length < 8) {
    const err = new Error('La contraseña de Gara debe tener al menos 8 caracteres.');
    err.code = 'WEAK_PASSWORD';
    err.status = 400;
    throw err;
  }
  if (findUserByEmail(cleanEmail)) {
    const err = new Error('Ese email ya tiene cuenta en Gara.');
    err.code = 'EMAIL_TAKEN';
    err.status = 409;
    throw err;
  }

  const user = {
    id: randomUUID(),
    name: cleanName,
    email: cleanEmail,
    passwordHash: await bcrypt.hash(cleanPassword, 10),
    createdAt: Date.now(),
    capabilities: [],
  };
  const data = load();
  data.users.push(user);
  save(data);
  return publicUser(user);
}

export async function verifyUserPassword(email, password) {
  const user = findUserByEmail(email);
  if (!user) return null;
  const ok = await bcrypt.compare(String(password || ''), user.passwordHash);
  return ok ? user : null;
}

function publicLink(link) {
  return {
    app: link.app,
    remoteUserId: link.remoteUserId,
    remoteEmail: link.remoteEmail,
    remoteLabel: link.remoteLabel,
    linkedAt: link.linkedAt,
    needsRelink: Boolean(link.needsRelink),
    relinkReason: link.relinkReason || null,
    hasStoredCredentials: Boolean(link.credentialCipher),
    meta: {
      familiaId: link.meta?.familiaId || null,
      role: link.meta?.role || null,
    },
  };
}

export function listPublicLinks(userId) {
  const byApp = Object.fromEntries(APP_KEYS.map((key) => [key, null]));
  for (const link of load().links.filter((l) => l.userId === userId)) {
    byApp[link.app] = publicLink(link);
  }
  return byApp;
}

export function listStaleLinks(userId) {
  return load()
    .links.filter((l) => l.userId === userId && l.needsRelink)
    .map((l) => publicLink(l));
}

export function getDecryptedLinks(userId) {
  /** @type {Record<string, { token: string, apiKey?: string, familiaId?: string, remoteUserId?: string, needsRelink?: boolean }>} */
  const out = {};
  for (const link of load().links.filter((l) => l.userId === userId)) {
    try {
      out[link.app] = {
        token: decryptSecret(link.tokenCipher),
        familiaId: link.meta?.familiaId || '',
        remoteUserId: link.remoteUserId,
        remoteEmail: link.remoteEmail,
        role: link.meta?.role || null,
        needsRelink: Boolean(link.needsRelink),
      };
    } catch {
      out[link.app] = {
        token: '',
        familiaId: '',
        remoteUserId: link.remoteUserId,
        needsRelink: true,
      };
    }
  }
  return out;
}

export function getLinkCredential(userId, appKey) {
  const link = load().links.find((l) => l.userId === userId && l.app === appKey);
  if (!link?.credentialCipher) return null;
  try {
    const raw = decryptSecret(link.credentialCipher);
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function markLinkStale(userId, appKey, reason = '') {
  const data = load();
  const link = data.links.find((l) => l.userId === userId && l.app === appKey);
  if (!link) return false;
  link.needsRelink = true;
  link.relinkReason = String(reason || '').slice(0, 200);
  link.staleAt = Date.now();
  save(data);
  return true;
}

export function clearLinkStale(userId, appKey) {
  const data = load();
  const link = data.links.find((l) => l.userId === userId && l.app === appKey);
  if (!link) return false;
  link.needsRelink = false;
  link.relinkReason = null;
  link.staleAt = null;
  save(data);
  return true;
}

export function upsertLink(userId, appKey, payload) {
  const data = load();
  const existing = data.links.find((l) => l.userId === userId && l.app === appKey);
  const next = {
    id: existing?.id || randomUUID(),
    userId,
    app: appKey,
    remoteUserId: payload.remoteUserId != null ? String(payload.remoteUserId) : null,
    remoteEmail: payload.remoteEmail || null,
    remoteLabel: payload.remoteLabel || payload.remoteEmail || null,
    tokenCipher: encryptSecret(payload.token),
    credentialCipher: existing?.credentialCipher || null,
    needsRelink: false,
    relinkReason: null,
    staleAt: null,
    meta: {
      familiaId: payload.familiaId ? String(payload.familiaId) : existing?.meta?.familiaId || null,
      role: payload.role || existing?.meta?.role || null,
    },
    linkedAt: Date.now(),
  };
  if (payload.credential && payload.credential.identifier && payload.credential.password) {
    next.credentialCipher = encryptSecret(
      JSON.stringify({
        identifier: String(payload.credential.identifier).slice(0, 200),
        password: String(payload.credential.password).slice(0, 200),
      }),
    );
  }
  if (existing) {
    data.links[data.links.indexOf(existing)] = next;
  } else {
    data.links.push(next);
  }
  save(data);
  return publicLink(next);
}

export function removeLink(userId, appKey) {
  const data = load();
  const before = data.links.length;
  data.links = data.links.filter((l) => !(l.userId === userId && l.app === appKey));
  save(data);
  return data.links.length < before;
}

export function deleteUserAccount(userId) {
  if (!userId) return false;
  const data = load();
  const before = data.users.length;
  data.users = data.users.filter((u) => u.id !== userId);
  data.links = data.links.filter((l) => l.userId !== userId);
  save(data);
  return data.users.length < before;
}
