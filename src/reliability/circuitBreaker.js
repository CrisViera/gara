import { flags, pathUnderData, readJson, atomicWriteJson } from './util.js';

const DEFAULT = {
  failureThreshold: 5,
  openMs: 60_000,
  halfOpenSuccesses: 1,
};

function file() {
  return pathUnderData('reliability', 'circuits.json');
}

function load() {
  return readJson(file(), { apps: {} });
}

function save(state) {
  atomicWriteJson(file(), state);
}

function bucket(state, appKey) {
  if (!state.apps[appKey]) {
    state.apps[appKey] = { failures: 0, state: 'closed', openedAt: 0, halfOpenOk: 0 };
  }
  return state.apps[appKey];
}

export function circuitStatus(appKey) {
  if (!flags().circuit) return { state: 'closed', allowed: true };
  const state = load();
  const b = bucket(state, appKey);
  const now = Date.now();
  if (b.state === 'open') {
    if (now - b.openedAt >= DEFAULT.openMs) {
      b.state = 'half_open';
      b.halfOpenOk = 0;
      save(state);
      return { state: 'half_open', allowed: true };
    }
    return {
      state: 'open',
      allowed: false,
      retryInMs: Math.max(0, DEFAULT.openMs - (now - b.openedAt)),
      mensaje: `${appKey} está en pausa tras varios fallos. Pruebo de nuevo en un minuto.`,
    };
  }
  return { state: b.state, allowed: true };
}

export function circuitRecordSuccess(appKey) {
  if (!flags().circuit) return;
  const state = load();
  const b = bucket(state, appKey);
  if (b.state === 'half_open') {
    b.halfOpenOk += 1;
    if (b.halfOpenOk >= DEFAULT.halfOpenSuccesses) {
      b.state = 'closed';
      b.failures = 0;
      b.openedAt = 0;
    }
  } else {
    b.failures = 0;
    b.state = 'closed';
  }
  save(state);
}

export function circuitRecordFailure(appKey) {
  if (!flags().circuit) return;
  const state = load();
  const b = bucket(state, appKey);
  b.failures += 1;
  if (b.state === 'half_open' || b.failures >= DEFAULT.failureThreshold) {
    b.state = 'open';
    b.openedAt = Date.now();
  }
  save(state);
}

export function listCircuits() {
  const state = load();
  return Object.entries(state.apps || {}).map(([app, b]) => ({
    app,
    state: b.state,
    failures: b.failures,
    openedAt: b.openedAt || null,
  }));
}
