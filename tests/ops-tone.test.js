import test from 'node:test';
import assert from 'node:assert/strict';
import { crowdsecTone, crowdsecVolumeBucket, openaiTone } from '../src/ops/tone.js';
import { shouldNotifyTone as watchShould } from '../src/ops/watch.js';
import { isOpsOwner, userHasCrowdsec, userHasOpenaiSpend, opsOwnerEmails } from '../src/identity/capabilities.js';

test('solo el correo de casa ve CrowdSec y OpenAI', () => {
  const mine = { email: 'cristianvieracruz@gmail.com', capabilities: ['analytics'] };
  const other = { email: 'otro@correo.com', capabilities: ['analytics', 'crowdsec', 'openai'] };
  assert.equal(isOpsOwner(mine), true);
  assert.equal(userHasCrowdsec(mine), true);
  assert.equal(userHasOpenaiSpend(mine), true);
  assert.equal(userHasCrowdsec(other), false);
  assert.equal(userHasOpenaiSpend(other), false);
  assert.equal(userHasCrowdsec({ capabilities: ['analytics'] }), false);
});

test('GARA_OPS_EMAILS sustituye la lista por defecto', () => {
  assert.deepEqual(opsOwnerEmails(''), ['cristianvieracruz@gmail.com']);
  assert.deepEqual(opsOwnerEmails('a@b.c, D@E.f '), ['a@b.c', 'd@e.f']);
});

test('crowdsecTone: idle, ok, alerta, advertencia y urgencia', () => {
  const motor = { ok: true };
  assert.equal(crowdsecTone({ configured: false }).level, 'idle');
  assert.equal(crowdsecTone({ configured: true, motor, alertsToday: 0, bans: {} }).level, 'ok');
  assert.equal(crowdsecTone({ configured: true, motor, alertsToday: 10, bans: {} }).level, 'alert');
  assert.equal(
    crowdsecTone({ configured: true, motor, alertsToday: 117, bans: { local: 27 } }).level,
    'warning',
  );
  assert.equal(
    crowdsecTone({ configured: true, motor, alertsToday: 200, bans: { local: 0 } }).level,
    'critical',
  );
  assert.equal(
    crowdsecTone({ configured: true, motor: { ok: false }, alertsToday: 0, bans: {} }).level,
    'critical',
  );
  assert.equal(
    crowdsecTone({
      configured: true,
      motor,
      alertsToday: 0,
      bans: {},
      bouncer: { ok: false, detail: 'El bouncer no recoge los bans.' },
    }).level,
    'warning',
  );
});

test('openaiTone marca pico de gasto', () => {
  assert.equal(openaiTone({ configured: false }).level, 'idle');
  assert.equal(openaiTone({ configured: true, today: 0.1, last7: 0.7 }).level, 'ok');
  assert.equal(openaiTone({ configured: true, today: 2.5, last7: 2.1 }).level, 'critical');
});

test('shouldNotifyTone no avisa en calma y sí al subir de nivel', () => {
  const tone = { level: 'warning', title: 'x', detail: 'y' };
  assert.equal(watchShould({}, tone, 'crowdsec:warning:1'), true);
  assert.equal(
    watchShould({ fingerprint: 'crowdsec:warning:1', level: 'warning', at: Date.now() }, tone, 'crowdsec:warning:1'),
    false,
  );
  assert.equal(
    watchShould(
      { fingerprint: 'crowdsec:alert:1', level: 'alert', at: Date.now() },
      { level: 'critical', title: '', detail: '' },
      'crowdsec:critical:9',
    ),
    true,
  );
  assert.equal(watchShould({}, { level: 'ok', title: '', detail: '' }, 'crowdsec:ok:0'), false);
});

test('el ruido diario de un VPS no es urgencia y comparte cubo de avisos', () => {
  assert.equal(crowdsecVolumeBucket(117, 27), 'noisy');
  assert.equal(crowdsecVolumeBucket(10, 0), 'hits');
  assert.equal(crowdsecVolumeBucket(200, 0), 'surge');
  assert.equal(crowdsecVolumeBucket(39, 11), 'hits');
});
