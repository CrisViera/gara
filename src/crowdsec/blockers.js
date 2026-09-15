import { config } from '../config.js';

const STALE_MS = 15 * 60 * 1000;

function lapiUrl() {
  return String(config.crowdsec?.lapiUrl || '').replace(/\/$/, '');
}

async function bouncerGet(path) {
  const base = lapiUrl();
  const key = String(config.crowdsec?.apiKey || '').trim();
  if (!base || !key) return { ok: false, missing: true };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch(`${base}${path}`, {
      headers: {
        Accept: 'application/json',
        'X-Api-Key': key,
        'User-Agent': 'Gara/0.1',
      },
      signal: ctrl.signal,
    });
    return { ok: res.ok, status: res.status };
  } catch (err) {
    return { ok: false, error: err?.name === 'AbortError' ? 'timeout' : 'net' };
  } finally {
    clearTimeout(timer);
  }
}

export async function crowdsecBlockers({ motorOk = false } = {}) {
  const key = String(config.crowdsec?.apiKey || '').trim();
  if (!key) {
    return {
      ok: motorOk ? null : false,
      mode: motorOk ? 'unknown' : 'down',
      detail: motorOk
        ? 'El motor responde. No hay clave de bouncer para comprobar el cortafuegos.'
        : 'Sin clave de bouncer y el motor no responde.',
      items: [],
    };
  }
  const probe = await bouncerGet('/v1/decisions?limit=1');
  const now = new Date().toISOString();
  if (probe.ok) {
    return {
      ok: true,
      mode: 'nftables',
      lastSeen: now,
      detail: 'El cortafuegos pregunta a CrowdSec y recibe bans.',
      items: [{ name: 'nftables', ok: true, lastSeen: now }],
    };
  }
  if (probe.missing) {
    return { ok: null, mode: 'unknown', detail: 'Sin clave de bouncer.', items: [] };
  }
  return {
    ok: false,
    mode: 'nftables',
    lastSeen: '',
    staleMs: STALE_MS,
    detail: 'El motor puede estar vivo, pero el bouncer no recoge los bans.',
    items: [{ name: 'nftables', ok: false, lastSeen: '' }],
  };
}
