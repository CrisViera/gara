import test from 'node:test';
import assert from 'node:assert/strict';
import { getAppAuthHeaders, authStatus } from '../src/auth/index.js';
import { config } from '../src/config.js';

test('getAppAuthHeaders añade Bearer si hay token', () => {
  const prev = config.apps.mindra.token;
  config.apps.mindra.token = 'test-token';
  const headers = getAppAuthHeaders('mindra');
  assert.equal(headers.Authorization, 'Bearer test-token');
  config.apps.mindra.token = prev;
});

test('getAppAuthHeaders QueFalta incluye API key y familia', () => {
  const prevKey = config.apps.quefalta.apiKey;
  const prevFam = config.apps.quefalta.familiaId;
  const prevTok = config.apps.quefalta.token;
  config.apps.quefalta.apiKey = 'qf-key';
  config.apps.quefalta.familiaId = '3';
  config.apps.quefalta.token = 'qf-jwt';
  const headers = getAppAuthHeaders('quefalta');
  assert.equal(headers['X-API-Key'], 'qf-key');
  assert.equal(headers['X-Familia-Id'], '3');
  assert.equal(headers.Authorization, 'Bearer qf-jwt');
  config.apps.quefalta.apiKey = prevKey;
  config.apps.quefalta.familiaId = prevFam;
  config.apps.quefalta.token = prevTok;
});

test('authStatus reporta flags booleanos', () => {
  const status = authStatus();
  assert.equal(typeof status.mindra, 'boolean');
  assert.equal(typeof status.igym, 'boolean');
  assert.equal(typeof status.quefalta, 'boolean');
});
