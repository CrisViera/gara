import test from 'node:test';
import assert from 'node:assert/strict';
import { formatMediaError } from '../src/media/errors.js';

test('formatMediaError detecta servicio caído', () => {
  const info = formatMediaError(new Error('fetch failed'));
  assert.equal(info.code, 'MEDIA_TOOLS_DOWN');
  assert.ok(info.options.includes('Abrir Media Tools'));
});

test('formatMediaError detecta archivo grande', () => {
  const info = formatMediaError(new Error('demasiado grande 20 mb'));
  assert.equal(info.code, 'MEDIA_TOO_LARGE');
});
