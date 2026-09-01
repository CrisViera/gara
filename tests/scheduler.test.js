import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { config } from '../src/config.js';
import { setBriefing, getBriefing } from '../src/briefing/store.js';
import { queueNotification, listPendingNotifications, ackNotification } from '../src/notifications/store.js';
import { dueReminder, dueBriefing } from '../src/scheduler/index.js';

const dir = mkdtempSync(join(tmpdir(), 'gara-brief-'));
const prevFile = config.identityFile;
config.identityFile = join(dir, 'identity.json');

test.after(() => {
  config.identityFile = prevFile;
  rmSync(dir, { recursive: true, force: true });
});

test('briefing store guarda y lee por día', () => {
  setBriefing('u1', 'Hoy toca pierna y falta leche.');
  const hit = getBriefing('u1');
  assert.ok(hit?.text.includes('pierna'));
});

test('notifications pending y ack', () => {
  const n = queueNotification('u2', { title: 'Gara', body: 'Creatina', tag: 't1' });
  assert.equal(listPendingNotifications('u2').length, 1);
  ackNotification('u2', n.id);
  assert.equal(listPendingNotifications('u2').length, 0);
});

test('dueReminder detecta hora del día', () => {
  const now = new Date();
  now.setHours(10, 5, 0, 0);
  const item = { text: 'x', hour: 10, minute: 0, done: false, lastFired: '' };
  assert.equal(dueReminder(item, now.getTime()), true);
});

test('dueBriefing respeta hora de memoria', () => {
  const now = new Date();
  now.setHours(8, 10, 0, 0);
  assert.equal(dueBriefing({ briefingOn: true, briefingHour: 8 }, now.getTime()), true);
  assert.equal(dueBriefing({ briefingOn: false, briefingHour: 8 }, now.getTime()), false);
});
