import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { config } from '../src/config.js';
import { inferReminderIntent, parseReminder } from '../src/reminders/parse.js';
import { addReminder, cancelReminder, listReminders, wipeReminders } from '../src/reminders/store.js';
import { inferQuickAction } from '../src/intent/quick.js';

const dir = mkdtempSync(join(tmpdir(), 'gara-rem-'));
const prevFile = config.identityFile;
config.identityFile = join(dir, 'identity.json');

test.after(() => {
  config.identityFile = prevFile;
  rmSync(dir, { recursive: true, force: true });
});

test('parseReminder entiende recuérdame a una hora', () => {
  const hit = parseReminder('Recuérdame creatina a las 10');
  assert.equal(hit.text, 'creatina');
  assert.equal(hit.hour, 10);
});

test('parseReminder entiende en N minutos', () => {
  const hit = parseReminder('Avísame en 20 minutos');
  assert.equal(hit.in_minutes, 20);
  assert.equal(hit.once, true);
});

test('inferQuickAction crea el aviso', () => {
  const hit = inferQuickAction('Recuérdame creatina a las 10');
  assert.equal(hit.tool, 'gara_set_reminder');
  assert.equal(hit.args.hour, 10);
});

test('no trata un hábito como aviso', () => {
  assert.equal(parseReminder('Siempre desayuno avena'), null);
});

test('add y cancel reminder', () => {
  const item = addReminder('u1', { text: 'creatina', hour: 10, minute: 0 });
  assert.equal(listReminders('u1').length, 1);
  assert.ok(cancelReminder('u1', 'creatina'));
  assert.equal(listReminders('u1').length, 0);
  wipeReminders('u1');
});
