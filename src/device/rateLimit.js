const hits = new Map();

export function rateLimit({ key, limit = 30, windowMs = 60_000 } = {}) {
  const now = Date.now();
  const id = String(key || 'anon');
  const row = hits.get(id) || { count: 0, resetAt: now + windowMs };
  if (row.resetAt <= now) {
    row.count = 0;
    row.resetAt = now + windowMs;
  }
  row.count += 1;
  hits.set(id, row);
  if (row.count > limit) {
    const err = new Error('Demasiadas peticiones. Espera un momento.');
    err.status = 429;
    err.code = 'DEVICE_RATE_LIMIT';
    throw err;
  }
}

export function resetRateLimit() {
  hits.clear();
}
