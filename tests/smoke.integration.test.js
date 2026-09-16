import test from 'node:test';
import assert from 'node:assert/strict';

const enabled = process.env.GARA_SMOKE === '1';

async function probe(label, url, { bearer, method = 'GET', body } = {}) {
  const headers = { Accept: 'application/json' };
  if (bearer) headers.Authorization = `Bearer ${bearer}`;
  if (body) headers['Content-Type'] = 'application/json';
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10000);
  try {
    const res = await fetch(url, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
      signal: ctrl.signal,
    });
    return {
      label,
      url,
      status: res.status,
      ok: res.ok || res.status === 401 || res.status === 404 || res.status === 405,
    };
  } catch (err) {
    return { label, url, status: 0, ok: false, error: err.message };
  } finally {
    clearTimeout(timer);
  }
}

function appTargets() {
  return [
    ['igym', process.env.IGYM_API_BASE || 'http://127.0.0.1:8000/api'],
    ['mindra', process.env.MINDRA_API_BASE || 'http://127.0.0.1:8001/api'],
    ['quefalta', process.env.QUEFALTA_API_BASE || 'http://127.0.0.1:5001/api'],
    ['musametrica', process.env.MUSAMETRICA_API_BASE || 'http://127.0.0.1:8002/api'],
    ['questly', process.env.QUESTLY_API_BASE || 'http://127.0.0.1:8003/api'],
    ['fck', process.env.FCK_API_BASE || 'http://127.0.0.1:8004/api'],
    ['easyout', process.env.EASYOUT_API_BASE || 'http://127.0.0.1:8005/api'],
    ['carmen', process.env.CARMEN_API_BASE || 'http://127.0.0.1:4055/api'],
  ];
}

test('smoke: Gara health', { skip: !enabled }, async () => {
  const base = process.env.GARA_SMOKE_URL || 'http://127.0.0.1:4050';
  const hit = await probe('gara', `${base.replace(/\/$/, '')}/health`);
  assert.ok(hit.ok, `${hit.label} ${hit.url} → ${hit.status} ${hit.error || ''}`);
});

test('smoke: APIs configuradas por app', { skip: !enabled }, async () => {
  const token =
    process.env.IGYM_TOKEN ||
    process.env.MINDRA_TOKEN ||
    process.env.QUESTLY_TOKEN ||
    process.env.MUSAMETRICA_TOKEN ||
    '';
  const results = await Promise.all(
    appTargets().map(([label, base]) =>
      probe(label, `${String(base).replace(/\/$/, '')}/`, { bearer: token }),
    ),
  );
  const failed = results.filter((r) => !r.ok);
  assert.equal(failed.length, 0, failed.map((f) => `${f.label}:${f.status}:${f.error || ''}`).join(', '));
});

test('smoke: ops house (si hay cookie/token de sesión)', { skip: !enabled || !process.env.GARA_SMOKE_SESSION }, async () => {
  const base = process.env.GARA_SMOKE_URL || 'http://127.0.0.1:4050';
  const hit = await probe('ops', `${base.replace(/\/$/, '')}/api/ops/status`, {
    bearer: process.env.GARA_SMOKE_SESSION,
  });
  assert.ok(hit.ok, `${hit.label} → ${hit.status} ${hit.error || ''}`);
});

test('smoke: Carmen agent-version.json', { skip: !enabled }, async () => {
  const hub = (process.env.CARMEN_PUBLIC_URL || process.env.CARMEN_HUB_URL || 'https://carmen.cristianvieracruz.es').replace(
    /\/$/,
    '',
  );
  const hit = await probe('carmen-version', `${hub}/agent-version.json`);
  // 404 es aceptable hasta el próximo deploy web; 200 o 401/404 cuentan como alcance.
  assert.ok(hit.ok || hit.status === 404, `${hit.label} → ${hit.status} ${hit.error || ''}`);
});
