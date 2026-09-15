import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { config } from '../config.js';
import { normalizeAllowTarget, targetMatches } from './stats.js';

const LIST_NAME = 'gara';

function filePath() {
  return join(dirname(config.identityFile), 'crowdsec-allow.json');
}

function loadLocal() {
  try {
    const parsed = JSON.parse(readFileSync(filePath(), 'utf8'));
    const items = Array.isArray(parsed.items) ? parsed.items : [];
    return items
      .map((item) => ({
        value: String(item.value || '').trim(),
        note: String(item.note || '').trim(),
        createdAt: item.createdAt || '',
        source: item.source || 'gara',
      }))
      .filter((item) => item.value);
  } catch (err) {
    if (err.code === 'ENOENT') return [];
    throw err;
  }
}

function saveLocal(items) {
  const file = filePath();
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify({ items }, null, 2));
  renameSync(tmp, file);
}

export function listLocalAllow() {
  return loadLocal();
}

export function isAllowlisted(ip, items = loadLocal()) {
  return items.some((item) => targetMatches(item, ip));
}

async function lapiAllowlists(lapi) {
  const data = await lapi('/v1/allowlists?with_content=true').catch(() => null);
  if (!Array.isArray(data)) return [];
  const items = [];
  for (const list of data) {
    for (const item of list.items || list.Items || []) {
      const value = String(item.value || item.Value || '').trim();
      if (!value) continue;
      items.push({
        value,
        note: String(item.description || item.Description || list.name || '').trim(),
        createdAt: item.created_at || item.CreatedAt || '',
        source: 'crowdsec',
        list: list.name || LIST_NAME,
      });
    }
  }
  return items;
}

function mergeAllow(local, remote) {
  const map = new Map();
  for (const item of [...remote, ...local]) {
    const prev = map.get(item.value);
    map.set(item.value, {
      ...item,
      note: item.note || prev?.note || '',
      source: local.some((row) => row.value === item.value) ? 'gara' : item.source,
    });
  }
  return [...map.values()].sort((a, b) => a.value.localeCompare(b.value));
}

export async function listAllow({ lapi } = {}) {
  const local = loadLocal();
  const remote = lapi ? await lapiAllowlists(lapi) : [];
  return mergeAllow(local, remote);
}

async function ensureRemoteList(lapi) {
  await lapi('/v1/allowlists', {
    method: 'POST',
    body: { name: LIST_NAME, description: 'IPs de confianza de Gara' },
  }).catch(() => null);
}

async function addRemote(lapi, value, note) {
  await ensureRemoteList(lapi);
  const payload = { value, description: note || 'Gara' };
  const attempts = [
    { path: `/v1/allowlists/${LIST_NAME}`, method: 'POST', body: [value] },
    { path: `/v1/allowlists/${LIST_NAME}/items`, method: 'POST', body: payload },
    { path: `/v1/allowlists/${LIST_NAME}`, method: 'POST', body: payload },
  ];
  for (const attempt of attempts) {
    const ok = await lapi(attempt.path, { method: attempt.method, body: attempt.body })
      .then(() => true)
      .catch(() => false);
    if (ok) return true;
  }
  return false;
}

async function removeRemote(lapi, value) {
  const attempts = [
    { path: `/v1/allowlists/${LIST_NAME}/items?value=${encodeURIComponent(value)}`, method: 'DELETE' },
    { path: `/v1/allowlists/${LIST_NAME}`, method: 'DELETE', body: { value } },
    { path: `/v1/allowlists/${LIST_NAME}/items`, method: 'DELETE', body: { value } },
  ];
  for (const attempt of attempts) {
    const ok = await lapi(attempt.path, { method: attempt.method, body: attempt.body })
      .then(() => true)
      .catch(() => false);
    if (ok) return true;
  }
  return false;
}

export async function addAllow(raw, { note = '', lapi } = {}) {
  const value = normalizeAllowTarget(raw);
  if (!value) {
    const err = new Error('Eso no parece una IP o un rango.');
    err.code = 'BAD_IP';
    throw err;
  }
  const items = loadLocal();
  if (items.some((item) => item.value === value)) {
    return { value, items: await listAllow({ lapi }), mensaje: `**${value}** ya estaba en la lista blanca.` };
  }
  items.push({
    value,
    note: String(note || '').trim().slice(0, 80),
    createdAt: new Date().toISOString(),
    source: 'gara',
  });
  saveLocal(items);
  let synced = false;
  if (lapi) synced = await addRemote(lapi, value, note);
  return {
    value,
    synced,
    items: await listAllow({ lapi }),
    mensaje: synced
      ? `He puesto **${value}** en la lista blanca de Gara y de CrowdSec.`
      : `He puesto **${value}** en la lista blanca de Gara.`,
  };
}

export async function removeAllow(raw, { lapi } = {}) {
  const value = normalizeAllowTarget(raw) || String(raw || '').trim();
  if (!value) {
    const err = new Error('Indica una IP de la lista blanca.');
    err.code = 'BAD_IP';
    throw err;
  }
  saveLocal(loadLocal().filter((item) => item.value !== value));
  if (lapi) await removeRemote(lapi, value);
  return {
    value,
    items: await listAllow({ lapi }),
    mensaje: `He quitado **${value}** de la lista blanca.`,
  };
}
