import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  extrasOriginBucket,
  filterAlertsToday,
  normalizeIp,
  presentAlert,
  summarizeDecisions,
} from '../src/crowdsec/client.js';
import { addAllow, isAllowlisted, removeAllow } from '../src/crowdsec/allowlist.js';
import { crowdsecAsk } from '../src/crowdsec/ask.js';
import {
  buildDayTimeline,
  buildRepeatOffenders,
  cidrContains,
  countryName,
  kindLabel,
  normalizeAllowTarget,
  scenarioKind,
} from '../src/crowdsec/stats.js';
import { config } from '../src/config.js';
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

test('userHasCrowdsec solo para el correo de casa', () => {
  assert.equal(userHasCrowdsec({ email: 'cristianvieracruz@gmail.com' }), true);
  assert.equal(userHasCrowdsec({ capabilities: ['analytics'] }), false);
  assert.equal(userHasCrowdsec({ capabilities: [CAPABILITIES.CROWDSEC], email: 'otro@x.com' }), false);
  assert.equal(userHasCrowdsec({ capabilities: ['analytics:ops'] }), false);
});

test('presentAlert añade país y tipo de escenario', () => {
  const row = presentAlert({
    id: 1,
    scenario: 'crowdsecurity/ssh-bf',
    start_at: '2026-09-15T10:00:00Z',
    source: { value: '1.2.3.4', cn: 'CN', as_name: 'BadNet' },
  });
  assert.equal(row.kind, 'ssh');
  assert.equal(row.country, 'China');
  assert.equal(row.asName, 'BadNet');
  assert.equal(countryName('ES'), 'España');
  assert.equal(scenarioKind('crowdsecurity/http-probing'), 'http');
  assert.equal(kindLabel('http'), 'Web');
});

test('línea del día y reincidentes', () => {
  const now = new Date('2026-09-15T15:00:00');
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const alerts = [
    { ip: '1.1.1.1', scenario: 'crowdsecurity/ssh-bf', at: new Date(start.getTime() + 2 * 3600000).toISOString(), country: 'EE. UU.' },
    { ip: '1.1.1.1', scenario: 'crowdsecurity/ssh-bf', at: new Date(start.getTime() + 2 * 3600000 + 1000).toISOString(), country: 'EE. UU.' },
    { ip: '8.8.8.8', scenario: 'crowdsecurity/http-probing', at: new Date(start.getTime() + 14 * 3600000).toISOString() },
  ];
  const hours = buildDayTimeline(alerts, now);
  assert.equal(hours.length, 24);
  assert.equal(hours[2].count, 2);
  assert.equal(hours[2].ssh, 2);
  assert.equal(hours[14].http, 1);
  const offenders = buildRepeatOffenders(alerts);
  assert.equal(offenders.length, 1);
  assert.equal(offenders[0].ip, '1.1.1.1');
  assert.equal(offenders[0].hits, 2);
  assert.equal(offenders[0].kind, 'ssh');
});

test('CIDR y lista blanca local', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'gara-cs-'));
  const prev = config.identityFile;
  config.identityFile = join(dir, 'identity.json');
  t.after(() => {
    config.identityFile = prev;
    rmSync(dir, { recursive: true, force: true });
  });
  assert.equal(normalizeAllowTarget('10.0.0.0/8'), '10.0.0.0/8');
  assert.equal(cidrContains('10.0.0.0/8', '10.9.1.2'), true);
  assert.equal(cidrContains('10.0.0.0/8', '11.0.0.1'), false);
  const added = await addAllow('10.0.0.0/8', { note: 'casa' });
  assert.equal(added.value, '10.0.0.0/8');
  assert.equal(isAllowlisted('10.8.1.2'), true);
  assert.equal(isAllowlisted('8.8.8.8'), false);
  const gone = await removeAllow('10.0.0.0/8');
  assert.equal(gone.value, '10.0.0.0/8');
  assert.equal(isAllowlisted('10.8.1.2'), false);
});

test('preguntar a Gara tiene respuesta local si no hay LLM', async (t) => {
  const prev = config.llmApiKey;
  config.llmApiKey = '';
  t.after(() => {
    config.llmApiKey = prev;
  });
  const ssh = await crowdsecAsk({ kind: 'scenario', value: 'crowdsecurity/ssh-bf' });
  assert.match(ssh.answer, /SSH/i);
  assert.equal(ssh.source, 'local');
  const ip = await crowdsecAsk({
    kind: 'ip',
    value: '1.2.3.4',
    lookup: { allowlisted: true, banned: false },
  });
  assert.match(ip.answer, /lista blanca/i);
});
