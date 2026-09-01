import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { config } from '../src/config.js';
import { upsertSubscription, listSubscriptions, removeSubscription } from '../src/push/store.js';

const dir = mkdtempSync(join(tmpdir(), 'gara-push-'));
const prevFile = config.identityFile;
config.identityFile = join(dir, 'identity.json');

test.after(() => {
  config.identityFile = prevFile;
  rmSync(dir, { recursive: true, force: true });
});

test('upsertSubscription guarda endpoint y keys', () => {
  const sub = upsertSubscription('u1', {
    endpoint: 'https://push.example/abc',
    keys: { p256dh: 'key1', auth: 'auth1' },
  });
  assert.ok(sub?.id);
  assert.equal(listSubscriptions('u1').length, 1);
});

test('removeSubscription elimina caducadas', () => {
  upsertSubscription('u2', {
    endpoint: 'https://push.example/old',
    keys: { p256dh: 'k', auth: 'a' },
  });
  removeSubscription('u2', 'https://push.example/old');
  assert.equal(listSubscriptions('u2').length, 0);
});
