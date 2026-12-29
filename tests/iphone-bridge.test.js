import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import express from 'express';
import { config } from '../src/config.js';
import { inferQuickAction } from '../src/intent/quick.js';
import { inferReminderIntent } from '../src/reminders/parse.js';
import { inferDeviceIntent, mentionsPhoneDevice } from '../src/device/intent.js';
import { sanitizePayload } from '../src/device/devicePolicy.js';
import {
  consumePairingCode,
  createPairingCode,
  findActiveDeviceByToken,
  revokeDevice,
} from '../src/device/deviceStore.js';
import {
  claimNextCommand,
  completeCommand,
  enqueueCommand,
  expireCommands,
  getCommand,
} from '../src/device/commandStore.js';
import { resetRateLimit } from '../src/device/rateLimit.js';
import { adapters } from '../src/adapters/index.js';
import { toolsByName } from '../src/contracts/tools.js';
import { evaluateToolCall } from '../src/orchestrator/policyGate.js';
import { runWithIdentity } from '../src/identity/context.js';
import deviceRouter from '../src/routes/device.js';
import { scrubFalseWriteClaims } from '../src/orchestrator/scrub.js';

const dir = mkdtempSync(join(tmpdir(), 'gara-iphone-'));
const prevFile = config.identityFile;
config.identityFile = join(dir, 'identity.json');

test.after(() => {
  config.identityFile = prevFile;
  rmSync(dir, { recursive: true, force: true });
});

test('gara_set_reminder no cambia: recuérdame sigue siendo aviso interno', () => {
  const hit = inferQuickAction('Recuérdame creatina a las 10');
  assert.equal(hit.tool, 'gara_set_reminder');
  assert.equal(inferReminderIntent('Recuérdame creatina a las 10')?.tool, 'gara_set_reminder');
  assert.equal(mentionsPhoneDevice('Recuérdame creatina a las 10'), false);
});

test('recordatorio del iPhone no usa gara_set_reminder', () => {
  const text = 'Gara, crea en mi iPhone un recordatorio para llevar la Kangoo al taller mañana a las 9:30';
  const hit = inferQuickAction(text);
  assert.equal(hit.tool, 'device_create_reminder');
  assert.match(String(hit.args.text || ''), /kangoo/i);
  assert.equal(inferDeviceIntent(text)?.tool, 'device_create_reminder');
});

test('alarma del teléfono va al bridge', () => {
  const hit = inferQuickAction('Pon una alarma del teléfono a las 7');
  assert.equal(hit.tool, 'device_create_alarm');
  assert.equal(hit.args.hour, 7);
});

test('allowlist rechaza acciones arbitrarias', () => {
  assert.throws(() => sanitizePayload('shell', { script: 'ls' }), /no está permitida/);
  assert.throws(() => sanitizePayload('open_app', { app: 'Safari' }), /no está permitida/);
  const clean = sanitizePayload('create_reminder', { title: 'Kangoo', hour: 9, minute: 30 });
  assert.equal(clean.title, 'Kangoo');
  assert.equal(clean.hour, 9);
});

test('tools device_* existen y piden confirmación si hay efecto', () => {
  const map = toolsByName();
  assert.ok(map.has('device_create_reminder'));
  assert.equal(map.get('device_create_reminder').autonomy, 'confirm');
  assert.equal(map.get('gara_set_reminder').autonomy, 'auto');
  const pending = evaluateToolCall({
    name: 'device_create_reminder',
    arguments: { text: 'Kangoo' },
  });
  assert.equal(pending.status, 'pending_confirmation');
  assert.equal(typeof adapters.device_create_reminder, 'function');
});

test('vincula, encola, recoge, confirma y bloquea repetición', () => {
  resetRateLimit();
  const pairing = createPairingCode('user-1', { name: 'iPhone de prueba' });
  assert.equal(pairing.code.length, 8);
  const paired = consumePairingCode(pairing.code, { name: 'iPhone de prueba' });
  assert.ok(paired.token.startsWith('gd_'));
  const device = findActiveDeviceByToken(paired.token);
  assert.equal(device.userId, 'user-1');
  assert.equal(device.platform, 'ios');
  assert.ok(device.tokenHash);
  assert.equal(device.tokenHash.includes(paired.token), false);

  const cmd = enqueueCommand({
    userId: 'user-1',
    deviceId: device.id,
    action: 'create_reminder',
    payload: { title: 'Llevar la Kangoo al taller', hour: 9, minute: 30 },
    toolName: 'device_create_reminder',
  });
  assert.equal(cmd.status, 'pending');

  const claimed = claimNextCommand(device.id);
  assert.equal(claimed.command.id, cmd.id);
  assert.ok(claimed.command.claimToken);
  assert.equal(claimNextCommand(device.id), null);

  assert.throws(
    () =>
      completeCommand({
        deviceId: device.id,
        commandId: cmd.id,
        nonce: claimed.command.nonce,
        claimToken: 'token-falso',
        ok: true,
        result: { ok: true },
      }),
    /no es válida/,
  );

  const done = completeCommand({
    deviceId: device.id,
    commandId: cmd.id,
    nonce: claimed.command.nonce,
    claimToken: claimed.command.claimToken,
    ok: true,
    result: { ok: true, message: 'Recordatorio creado' },
  });
  assert.equal(done.status, 'completed');

  assert.throws(
    () =>
      completeCommand({
        deviceId: device.id,
        commandId: cmd.id,
        nonce: claimed.command.nonce,
        claimToken: claimed.command.claimToken,
        ok: true,
        result: { ok: true },
      }),
    /ya se cerró/,
  );
});

test('token revocado deja de autenticar', () => {
  const pairing = createPairingCode('user-2');
  const paired = consumePairingCode(pairing.code);
  revokeDevice('user-2', paired.device.id);
  assert.equal(findActiveDeviceByToken(paired.token), null);
});

test('la orden caduca y no se puede recoger', async () => {
  const pairing = createPairingCode('user-3');
  const paired = consumePairingCode(pairing.code);
  const cmd = enqueueCommand({
    userId: 'user-3',
    deviceId: paired.device.id,
    action: 'ping',
    payload: {},
    toolName: 'device_status',
    ttlMs: 30_000,
  });
  const stored = getCommand(cmd.id);
  stored.expiresAt = Date.now() - 1000;
  // Fuerza caducidad reescribiendo vía expire tras mutar el archivo a través de enqueue+espera no es viable:
  // usamos expireCommands después de recortar TTL interno leyendo de nuevo.
  const { atomicWriteJson, pathUnderData, readJson } = await import('../src/reliability/util.js');
  const file = pathUnderData('device-commands.json');
  const data = readJson(file, { commands: [] });
  const row = data.commands.find((c) => c.id === cmd.id);
  row.expiresAt = Date.now() - 5;
  atomicWriteJson(file, data);
  expireCommands();
  assert.equal(getCommand(cmd.id).status, 'expired');
  assert.equal(claimNextCommand(paired.device.id), null);
});

test('el adaptador no declara el recordatorio hecho en el iPhone', async () => {
  const pairing = createPairingCode('user-4');
  consumePairingCode(pairing.code);
  const result = await runWithIdentity({ user: { id: 'user-4' }, links: {} }, () =>
    adapters.device_create_reminder({ text: 'Kangoo', hour: 9, minute: 30, confirmed: true }),
  );
  assert.equal(result.pending_device, true);
  assert.match(result.mensaje, /pendiente/i);
  assert.match(result.mensaje, /atajo/i);
  assert.doesNotMatch(result.mensaje, /ya está creado/i);

  const scrubbed = scrubFalseWriteClaims('Listo, ya está creado en tu iPhone.', [
    { status: 'executed', tool: 'device_create_reminder', result },
  ]);
  assert.match(scrubbed, /pendiente/i);
});

test('HTTP: pair, next y result sin X-Gara-Key', async () => {
  resetRateLimit();
  const app = express();
  app.use(express.json());
  app.use('/api', deviceRouter);
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;
  try {
    const pairing = createPairingCode('user-http');
    const pairRes = await fetch(`${base}/api/device/pair`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: pairing.code, name: 'iPhone HTTP' }),
    });
    assert.equal(pairRes.status, 201);
    const pairBody = await pairRes.json();
    assert.ok(pairBody.token.startsWith('gd_'));
    assert.equal(JSON.stringify(pairBody).includes('tokenHash'), false);

    const device = findActiveDeviceByToken(pairBody.token);
    enqueueCommand({
      userId: 'user-http',
      deviceId: device.id,
      action: 'create_reminder',
      payload: { title: 'Kangoo' },
      toolName: 'device_create_reminder',
    });

    const nextRes = await fetch(`${base}/api/device/commands/next`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deviceToken: pairBody.token }),
    });
    assert.equal(nextRes.status, 200);
    const nextBody = await nextRes.json();
    assert.equal(nextBody.command.action, 'create_reminder');

    const bad = await fetch(`${base}/api/device/commands/${nextBody.command.id}/result`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        deviceToken: pairBody.token,
        nonce: nextBody.command.nonce,
        claimToken: 'nope',
        ok: true,
      }),
    });
    assert.equal(bad.status, 403);

    const ok = await fetch(`${base}/api/device/commands/${nextBody.command.id}/result`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        deviceToken: pairBody.token,
        nonce: nextBody.command.nonce,
        claimToken: nextBody.command.claimToken,
        ok: true,
        message: 'Recordatorio creado',
      }),
    });
    assert.equal(ok.status, 200);
    const okBody = await ok.json();
    assert.equal(okBody.command.status, 'completed');

    const replay = await fetch(`${base}/api/device/commands/${nextBody.command.id}/result`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        deviceToken: pairBody.token,
        nonce: nextBody.command.nonce,
        claimToken: nextBody.command.claimToken,
        ok: true,
      }),
    });
    assert.equal(replay.status, 409);

    const headerNext = await fetch(`${base}/api/device/commands/next`, {
      headers: { Authorization: `Bearer ${pairBody.token}` },
    });
    assert.equal(headerNext.status, 200);
    const headerNextBody = await headerNext.json();
    assert.equal(headerNextBody.command, null);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
