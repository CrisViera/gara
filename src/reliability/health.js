import { config } from '../config.js';
import { getIdentity } from '../identity/context.js';
import { flags, isAppEnabled } from './util.js';
import { circuitStatus, listCircuits } from './circuitBreaker.js';
import { listQueuedActions } from './queue.js';

const APP_KEYS = ['mindra', 'igym', 'quefalta', 'musametrica', 'questly', 'fck', 'easyout', 'carmen', 'mediatools'];

export async function probeApp(appKey, { timeoutMs = 2500 } = {}) {
  if (!isAppEnabled(appKey)) {
    return { app: appKey, status: 'disabled', ok: false, mensaje: `${appKey} está desactivada (feature flag).` };
  }
  const appCfg = config.apps[appKey];
  if (!appCfg) return { app: appKey, status: 'unknown', ok: false };

  const circ = circuitStatus(appKey);
  if (!circ.allowed) {
    return {
      app: appKey,
      status: 'circuit_open',
      ok: false,
      mensaje: circ.mensaje,
      circuit: circ,
    };
  }

  const base = String(appCfg.apiBase || appCfg.baseUrl || '').replace(/\/$/, '');
  if (!base) return { app: appKey, status: 'unconfigured', ok: false };

  const identity = getIdentity();
  const linked = Boolean(identity?.links?.[appKey]?.token || identity?.links?.[appKey] || appCfg.token);
  const path =
    appKey === 'carmen'
      ? '/status'
      : appKey === 'mediatools'
        ? '/health'
        : '/';

  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    const res = await fetch(`${base}${path}`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: ctrl.signal,
    }).catch(() => null);
    clearTimeout(timer);
    if (!res) {
      return { app: appKey, status: 'unreachable', ok: false, linked, mensaje: `${appKey} no responde.` };
    }
    const ok = res.status < 500;
    return {
      app: appKey,
      status: ok ? 'ok' : `http_${res.status}`,
      ok,
      linked,
      http: res.status,
      mensaje: ok
        ? linked
          ? `${appKey} OK`
          : `${appKey} responde pero no está vinculada`
        : `${appKey} responde mal (${res.status}).`,
    };
  } catch {
    return { app: appKey, status: 'unreachable', ok: false, linked, mensaje: `${appKey} no responde.` };
  }
}

export async function houseHealth({ apps = APP_KEYS } = {}) {
  const identity = getIdentity();
  const userId = identity?.user?.id || null;
  const results = [];
  for (const key of apps) {
    // eslint-disable-next-line no-await-in-loop
    results.push(await probeApp(key));
  }
  const queue = userId ? listQueuedActions(userId) : [];
  const circuits = listCircuits();
  const okCount = results.filter((r) => r.ok).length;
  const linkedMissing = results.filter((r) => r.ok && r.linked === false).map((r) => r.app);
  const down = results.filter((r) => !r.ok).map((r) => r.app);
  const lines = [
    `Casa: ${okCount}/${results.length} apps responden.`,
    down.length ? `Caídas o en pausa: ${down.join(', ')}.` : 'Ninguna caída ahora.',
    linkedMissing.length ? `Sin vincular (responden): ${linkedMissing.join(', ')}.` : null,
    queue.length ? `Pedidos en cola: ${queue.length}.` : 'Sin pedidos pendientes en cola.',
    flags().readOnly ? 'Modo solo lectura activo.' : null,
  ].filter(Boolean);

  return {
    app: 'gara',
    results,
    circuits,
    queueCount: queue.length,
    queue: queue.slice(0, 8),
    flags: flags(),
    mensaje: lines.join('\n'),
  };
}
