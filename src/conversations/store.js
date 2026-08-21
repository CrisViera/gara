import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { config } from '../config.js';
import { decryptJson, encryptJson, isEncryptedEnvelope } from '../identity/crypto.js';

function fileFor(userId) {
  return join(dirname(config.identityFile), 'conversations', `${userId}.json`);
}

function decodeStored(raw) {
  const parsed = JSON.parse(raw);
  if (Array.isArray(parsed)) {
    return { list: parsed, plaintext: true };
  }
  if (isEncryptedEnvelope(parsed)) {
    const list = decryptJson(parsed);
    return { list: Array.isArray(list) ? list : [], plaintext: false };
  }
  throw new Error('Archivo de conversaciones ilegible');
}

function load(userId) {
  if (!userId) return [];
  try {
    const decoded = decodeStored(readFileSync(fileFor(userId), 'utf8'));
    if (decoded.plaintext && decoded.list.length) {
      save(userId, decoded.list);
    }
    return decoded.list;
  } catch (err) {
    if (err.code === 'ENOENT') return [];
    throw err;
  }
}

function save(userId, list) {
  if (!userId) return list;
  const file = fileFor(userId);
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(encryptJson(list)));
  renameSync(tmp, file);
  return list;
}

function slim(conv) {
  if (!conv || typeof conv !== 'object') return null;
  return {
    id: String(conv.id || ''),
    title: String(conv.title || 'Nueva conversación').slice(0, 80),
    titleLocked: Boolean(conv.titleLocked),
    createdAt: Number(conv.createdAt) || Date.now(),
    updatedAt: Number(conv.updatedAt) || Date.now(),
    pending: conv.pending || null,
    messages: Array.isArray(conv.messages)
      ? conv.messages.slice(-80).map((m) => ({
          id: m.id,
          role: m.role,
          text: String(m.text || '').slice(0, 8000),
          meta: m.meta || undefined,
        }))
      : [],
  };
}

export function listConversations(userId) {
  return load(userId);
}

export function replaceConversations(userId, list) {
  const cleaned = (Array.isArray(list) ? list : []).map(slim).filter((c) => c?.id);
  cleaned.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  return save(userId, cleaned.slice(0, 80));
}
