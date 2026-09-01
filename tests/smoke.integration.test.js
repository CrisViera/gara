import test from 'node:test';
import assert from 'node:assert/strict';

const enabled = process.env.GARA_SMOKE === '1';

async function probe(label, url, { bearer } = {}) {
  const headers = { Accept: 'application/json' };
  if (bearer) headers.Authorization = `Bearer ${bearer}`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch(url, { headers, signal: ctrl.signal });
    return { label, url, status: res.status, ok: res.ok || res.status === 401 || res.status === 404 };
  } catch (err) {
    return { label, url, status: 0, ok: false, error: err.message };
  } finally {
    clearTimeout(timer);
  }
}

test('smoke: Gara health', { skip: !enabled }, async () => {
  const base = process.env.GARA_SMOKE_URL || 'http://127.0.0.1:4050';
  const hit = await probe('gara', `${base.replace(/\/$/, '')}/health`);
  assert.ok(hit.ok, `${hit.label} ${hit.url} → ${hit.status} ${hit.error || ''}`);
});

test('smoke: APIs configuradas', { skip: !enabled }, async () => {
  const targets = [
    ['igym', process.env.IGYM_API_BASE || 'http://127.0.0.1:8000/api'],
    ['mindra', process.env.MINDRA_API_BASE || 'http://127.0.0.1:8001/api'],
    ['quefalta', process.env.QUEFALTA_API_BASE || 'http://127.0.0.1:5001/api'],
  ];
  const token = process.env.IGYM_TOKEN || process.env.MINDRA_TOKEN || '';
  const results = await Promise.all(
    targets.map(([label, base]) => probe(label, `${String(base).replace(/\/$/, '')}/`, { bearer: token })),
  );
  const failed = results.filter((r) => !r.ok);
  assert.equal(failed.length, 0, failed.map((f) => `${f.label}:${f.status}`).join(', '));
});
