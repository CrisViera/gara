import test from 'node:test';
import assert from 'node:assert/strict';
import { isLoopbackUrl, resolveApiBase } from '../src/config.js';

test('isLoopbackUrl detecta localhost y 127.0.0.1', () => {
  assert.equal(isLoopbackUrl('http://localhost:8000/api'), true);
  assert.equal(isLoopbackUrl('http://127.0.0.1:8000/api'), true);
  assert.equal(isLoopbackUrl('https://igym.cristianvieracruz.es/api'), false);
});

test('resolveApiBase en producción cambia loopback por APP_URL', () => {
  const prev = process.env.NODE_ENV;
  const prevAllow = process.env.GARA_ALLOW_LOOPBACK;
  process.env.NODE_ENV = 'production';
  delete process.env.GARA_ALLOW_LOOPBACK;
  try {
    assert.equal(
      resolveApiBase('http://127.0.0.1:8000/api', 'https://igym.cristianvieracruz.es', 'http://localhost:8000/api'),
      'https://igym.cristianvieracruz.es/api',
    );
    assert.equal(
      resolveApiBase('https://igym.cristianvieracruz.es/api', 'https://igym.cristianvieracruz.es', 'http://localhost:8000/api'),
      'https://igym.cristianvieracruz.es/api',
    );
  } finally {
    process.env.NODE_ENV = prev;
    if (prevAllow === undefined) delete process.env.GARA_ALLOW_LOOPBACK;
    else process.env.GARA_ALLOW_LOOPBACK = prevAllow;
  }
});

test('resolveApiBase respeta GARA_ALLOW_LOOPBACK en tests', () => {
  const prev = process.env.NODE_ENV;
  const prevAllow = process.env.GARA_ALLOW_LOOPBACK;
  process.env.NODE_ENV = 'production';
  process.env.GARA_ALLOW_LOOPBACK = '1';
  try {
    assert.equal(
      resolveApiBase('http://127.0.0.1:8000/api', 'https://igym.cristianvieracruz.es', 'http://localhost:8000/api'),
      'http://127.0.0.1:8000/api',
    );
  } finally {
    process.env.NODE_ENV = prev;
    if (prevAllow === undefined) delete process.env.GARA_ALLOW_LOOPBACK;
    else process.env.GARA_ALLOW_LOOPBACK = prevAllow;
  }
});
