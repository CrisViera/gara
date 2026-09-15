import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extrasOriginBucket,
  filterAlertsToday,
  normalizeIp,
  summarizeDecisions,
} from '../src/crowdsec/client.js';
import { inferQuickAction } from '../src/intent/quick.js';
import { userHasCrowdsec, CAPABILITIES } from '../src/identity/capabilities.js';
import { toolsByName } from '../src/contracts/tools.js';
import { adapters } from '../src/adapters/index.js';

test('normalizeIp acepta IPv4 y rechaza basura', () => {
  assert.equal(normalizeIp(' 8.8.8.8 '), '8.8.8.8');
  assert.equal(normalizeIp('999.1.1.1'), '');
  assert.equal(normalizeIp('hola'), '');
});

test('summarizeDecisions separa comunidad, local y manual', () => {
  const s = summarizeDecisions([
    { type: 'ban', origin: 'CAPI' },
    { type: 'ban', origin: 'CAPI' },
    { type: 'ban', origin: 'lists' },
    { type: 'ban', origin: 'crowdsec' },
    { type: 'ban', origin: 'cscli' },
    { type: 'captcha', origin: 'crowdsec' },
  ]);
  assert.equal(s.total, 5);
  assert.equal(s.community, 3);
  assert.equal(s.local, 1);
  assert.equal(s.manual, 1);
  assert.equal(extrasOriginBucket('CAPI'), 'community');
});

test('filterAlertsToday solo cuenta el día en curso', () => {
  const now = new Date();
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const list = filterAlertsToday(
    [
      { start_at: new Date(start.getTime() + 60 * 60 * 1000).toISOString() },
      { start_at: new Date(start.getTime() - 60 * 60 * 1000).toISOString() },
    ],
    now,
  );
  assert.equal(list.length, 1);
});

test('quick: estado, lookup, unban y ban de CrowdSec', () => {
  assert.equal(inferQuickAction('cuántos bans hay en crowdsec')?.tool, 'crowdsec_status');
  assert.equal(inferQuickAction('está bloqueada 1.2.3.4')?.tool, 'crowdsec_lookup');
  assert.equal(inferQuickAction('desbloquea 8.8.4.4')?.args.ip, '8.8.4.4');
  assert.equal(inferQuickAction('bloquea 1.1.1.1 en crowdsec')?.tool, 'crowdsec_ban');
  assert.equal(inferQuickAction('hoy me siento bien')?.tool !== 'crowdsec_status', true);
});

test('crowdsec tools existen y tienen adaptador', () => {
  for (const name of ['crowdsec_status', 'crowdsec_lookup', 'crowdsec_unban', 'crowdsec_ban']) {
    assert.ok(toolsByName().has(name), name);
    assert.equal(typeof adapters[name], 'function', name);
  }
});

test('userHasCrowdsec respeta analytics, ops y crowdsec', () => {
  assert.equal(userHasCrowdsec({ capabilities: ['analytics'] }), true);
  assert.equal(userHasCrowdsec({ capabilities: ['analytics:ops'] }), true);
  assert.equal(userHasCrowdsec({ capabilities: [CAPABILITIES.CROWDSEC] }), true);
  assert.equal(userHasCrowdsec({ capabilities: ['analytics:product'] }), false);
  assert.equal(userHasCrowdsec({ capabilities: [] }), false);
});
