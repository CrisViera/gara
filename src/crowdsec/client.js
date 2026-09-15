import { config } from '../config.js';
import { addAllow, isAllowlisted, listAllow, removeAllow } from './allowlist.js';
import { crowdsecAsk } from './ask.js';
import { crowdsecBlockers } from './blockers.js';
import { crowdsecTone } from '../ops/tone.js';
import {
  buildDayTimeline,
  buildRepeatOffenders,
  countryName,
  normalizeIp,
  scenarioKind,
} from './stats.js';

export { normalizeIp };

let watcherToken = '';
let watcherUntil = 0;
let dashboardCache = { at: 0, data: null };

export function extrasOriginBucket(origin) {
  const o = String(origin || '').toLowerCase();
  if (o === 'capi' || o === 'lists') return 'community';
  if (o === 'cscli') return 'manual';
  if (o === 'crowdsec') return 'local';
  return 'other';
}

export function summarizeDecisions(decisions = []) {
  const bans = (Array.isArray(decisions) ? decisions : []).filter(
    (d) => String(d?.type || 'ban').toLowerCase() === 'ban',
  );
  const counts = { total: bans.length, community: 0, local: 0, manual: 0, other: 0 };
  for (const d of bans) {
    counts[extrasOriginBucket(d.origin)] += 1;
  }
  return counts;
}

export function filterAlertsToday(alerts = [], now = new Date()) {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  return (Array.isArray(alerts) ? alerts : []).filter((a) => {
    const raw = a?.start_at || a?.created_at || a?.StopAt || '';
    const t = Date.parse(raw);
    return Number.isFinite(t) && t >= start.getTime();
  });
}

export function presentAlert(alert) {
  const source = alert?.source || {};
  const countryCode = source.cn || source.Country || '';
  return {
    id: alert?.id || null,
    ip: source.value || source.ip || '',
    scenario: alert?.scenario || '',
    kind: scenarioKind(alert?.scenario),
    message: alert?.message || '',
    at: alert?.start_at || alert?.created_at || '',
    countryCode,
    country: countryName(countryCode),
    asName: source.as_name || source.asname || '',
  };
}

export function presentDecision(decision) {
  return {
    id: decision?.id || null,
    ip: decision?.value || '',
    origin: decision?.origin || '',
    scenario: decision?.scenario || '',
    duration: decision?.duration || '',
    until: decision?.until || '',
    type: decision?.type || 'ban',
  };
}

export function crowdsecConfigured() {
  const cs = config.crowdsec || {};
  return Boolean(cs.lapiUrl && (cs.apiKey || (cs.machineId && cs.password)));
}

export function crowdsecCanWrite() {
  const cs = config.crowdsec || {};
  return Boolean(cs.lapiUrl && cs.machineId && cs.password);
}

function lapiUrl() {
  return String(config.crowdsec?.lapiUrl || '').replace(/\/$/, '');
}

function invalidateCache() {
  dashboardCache = { at: 0, data: null };
}

async function lapi(path, { method = 'GET', body, timeoutMs = 12000 } = {}) {
  const base = lapiUrl();
  if (!base) {
    const err = new Error('CrowdSec no está configurado.');
    err.code = 'CROWDSEC_UNCONFIGURED';
    throw err;
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  const headers = { Accept: 'application/json', 'User-Agent': 'Gara/0.1' };
  const token = await watcherAuth();
  if (token) headers.Authorization = `Bearer ${token}`;
  else if (config.crowdsec.apiKey) headers['X-Api-Key'] = config.crowdsec.apiKey;
  if (body != null) headers['Content-Type'] = 'application/json';
  try {
    const res = await fetch(`${base}${path}`, {
      method,
      headers,
      body: body == null ? undefined : JSON.stringify(body),
      signal: ctrl.signal,
    });
    const text = await res.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = text;
    }
    if (!res.ok) {
      const err = new Error(
        (data && data.message) || `CrowdSec ${res.status}`,
      );
      err.status = res.status;
      err.code = 'CROWDSEC_LAPI';
      throw err;
    }
    return data;
  } catch (err) {
    if (err?.name === 'AbortError') {
      const timeout = new Error('CrowdSec no respondió a tiempo.');
      timeout.code = 'CROWDSEC_TIMEOUT';
      throw timeout;
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function watcherAuth() {
  const cs = config.crowdsec || {};
  if (!cs.machineId || !cs.password) return '';
  if (watcherToken && Date.now() < watcherUntil - 30_000) return watcherToken;
  const base = lapiUrl();
  const res = await fetch(`${base}/v1/watchers/login`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'User-Agent': 'Gara/0.1',
    },
    body: JSON.stringify({ machine_id: cs.machineId, password: cs.password }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.token) {
    watcherToken = '';
    watcherUntil = 0;
    const err = new Error(data?.message || 'No pude entrar en CrowdSec.');
    err.code = 'CROWDSEC_LOGIN';
    throw err;
  }
  watcherToken = data.token;
  watcherUntil = Date.parse(data.expire) || Date.now() + 50 * 60 * 1000;
  return watcherToken;
}

export function crowdsecLapi(path, opts) {
  return lapi(path, opts);
}

export async function crowdsecPing() {
  if (!crowdsecConfigured()) {
    return { ok: false, mode: '', configured: false };
  }
  try {
    await lapi('/v1/heartbeat').catch(async () => lapi('/v1/decisions?type=ban&limit=1'));
    return {
      ok: true,
      mode: crowdsecCanWrite() ? 'API local' : 'API local (solo lectura)',
      configured: true,
    };
  } catch {
    return { ok: false, mode: '', configured: true };
  }
}

export async function crowdsecDashboard({ force = false } = {}) {
  if (!crowdsecConfigured()) {
    const data = {
      configured: false,
      canWrite: false,
      motor: { ok: false, mode: '' },
      bans: { total: 0, community: 0, local: 0, manual: 0, other: 0 },
      alertsToday: 0,
      recentAlerts: [],
      recentBans: [],
      timeline: [],
      offenders: [],
      allowlist: [],
      bouncer: { ok: null, detail: '', items: [] },
      mensaje: 'CrowdSec no está conectado. Falta CROWDSEC_LAPI_URL y la clave en el .env de Gara.',
    };
    data.tone = crowdsecTone(data);
    return data;
  }
  if (!force && dashboardCache.data && Date.now() - dashboardCache.at < 20_000) {
    return dashboardCache.data;
  }
  let reachable = false;
  const [decisions, alerts, allowlist] = await Promise.all([
    lapi('/v1/decisions').then((d) => {
      reachable = true;
      return d;
    }).catch(() => []),
    lapi('/v1/alerts?limit=200').then((d) => {
      reachable = true;
      return d;
    }).catch(() => []),
    listAllow({ lapi }).catch(() => []),
  ]);
  const list = Array.isArray(decisions) ? decisions : [];
  const alertList = Array.isArray(alerts) ? alerts : [];
  const today = filterAlertsToday(alertList).map(presentAlert);
  const bans = summarizeDecisions(list);
  const localish = list
    .filter((d) => {
      const b = extrasOriginBucket(d.origin);
      return b === 'local' || b === 'manual';
    })
    .slice(0, 40)
    .map(presentDecision);
  const motor = {
    ok: reachable,
    mode: reachable
      ? crowdsecCanWrite()
        ? 'API local'
        : 'API local (solo lectura)'
      : '',
    configured: true,
  };
  const bouncer = await crowdsecBlockers({ motorOk: reachable });
  const data = {
    configured: true,
    canWrite: crowdsecCanWrite(),
    motor,
    bans,
    alertsToday: today.length,
    recentAlerts: today.slice(0, 30),
    recentBans: localish,
    timeline: buildDayTimeline(today),
    offenders: buildRepeatOffenders(today),
    allowlist,
    bouncer,
    mensaje: motor.ok
      ? `CrowdSec activo. ${bans.total} bans, ${today.length} alertas hoy.`
      : 'No pude hablar con CrowdSec. Revisa la URL y las claves.',
  };
  data.tone = crowdsecTone(data);
  dashboardCache = { at: Date.now(), data };
  return data;
}

export async function crowdsecLookup(ip) {
  const value = normalizeIp(ip);
  if (!value) {
    return { needs_context: true, question: '¿Qué IP miro en CrowdSec?', await: 'ip' };
  }
  const found = await lapi(`/v1/decisions?ip=${encodeURIComponent(value)}`).catch(() => []);
  const list = Array.isArray(found) ? found.map(presentDecision) : [];
  const banned = list.length > 0;
  const allowlisted = isAllowlisted(value);
  return {
    ip: value,
    banned,
    allowlisted,
    decisions: list,
    mensaje: allowlisted
      ? `**${value}** está en la lista blanca. No la bloquees.`
      : banned
        ? `**${value}** está bloqueada (${list.length} decisión${list.length === 1 ? '' : 'es'}).`
        : `**${value}** no está en los bans activos.`,
  };
}

export async function crowdsecUnban(ip) {
  const value = normalizeIp(ip);
  if (!value) {
    return { needs_context: true, question: '¿Qué IP desbloqueo?', await: 'ip' };
  }
  if (!crowdsecCanWrite()) {
    throw new Error('Para desbloquear hace falta la cuenta máquina de CrowdSec (CROWDSEC_MACHINE_ID).');
  }
  await lapi(`/v1/decisions?ip=${encodeURIComponent(value)}`, { method: 'DELETE' });
  invalidateCache();
  return {
    ip: value,
    mensaje: `He quitado el ban de **${value}** en CrowdSec.`,
  };
}

export async function crowdsecBan(ip, { duration = '4h', reason = 'manual Gara' } = {}) {
  const value = normalizeIp(ip);
  if (!value) {
    return { needs_context: true, question: '¿Qué IP bloqueo?', await: 'ip' };
  }
  if (!crowdsecCanWrite()) {
    throw new Error('Para bloquear hace falta la cuenta máquina de CrowdSec (CROWDSEC_MACHINE_ID).');
  }
  if (isAllowlisted(value)) {
    throw new Error(`${value} está en la lista blanca. Quítala de ahí si de verdad quieres bloquearla.`);
  }
  const dur = String(duration || '4h').trim() || '4h';
  const now = new Date();
  const iso = now.toISOString();
  await lapi('/v1/alerts', {
    method: 'POST',
    body: [
      {
        scenario: 'manual/gara',
        message: String(reason || 'manual Gara').slice(0, 180),
        source: { scope: 'ip', value },
        start_at: iso,
        stop_at: iso,
        capacity: 1,
        leakspeed: '0',
        simulated: false,
        events_count: 1,
        events: [],
        decisions: [
          {
            duration: dur,
            type: 'ban',
            scope: 'ip',
            value,
            reason: String(reason || 'manual Gara').slice(0, 180),
            origin: 'cscli',
          },
        ],
      },
    ],
  });
  invalidateCache();
  return {
    ip: value,
    duration: dur,
    mensaje: `He bloqueado **${value}** en CrowdSec (${dur}).`,
  };
}

export async function crowdsecAllowAdd(raw, { note = '' } = {}) {
  const result = await addAllow(raw, { note, lapi });
  if (crowdsecCanWrite() && normalizeIp(result.value)) {
    await crowdsecUnban(result.value).catch(() => null);
  }
  invalidateCache();
  return result;
}

export async function crowdsecAllowRemove(raw) {
  const result = await removeAllow(raw, { lapi });
  invalidateCache();
  return result;
}

export async function crowdsecAskAbout({ kind = '', value = '', question = '' } = {}) {
  const ip = normalizeIp(value);
  const lookup = ip ? await crowdsecLookup(ip).catch(() => null) : null;
  const dash = await crowdsecDashboard().catch(() => ({ recentAlerts: [] }));
  const inferred = kind || (ip ? 'ip' : value ? 'scenario' : 'general');
  return crowdsecAsk({
    kind: inferred,
    value: value || ip || '',
    question,
    lookup,
    alerts: dash.recentAlerts || [],
  });
}
