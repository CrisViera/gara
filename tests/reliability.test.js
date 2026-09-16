import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { circuitRecordFailure, circuitRecordSuccess, circuitStatus } from '../src/reliability/circuitBreaker.js';
import { idempotencyKey, idempotencyPut, idempotencyGet } from '../src/reliability/idempotency.js';
import { enqueueFailedAction, listQueuedActions, cancelQueueItem } from '../src/reliability/queue.js';
import { flags, isAppEnabled } from '../src/reliability/util.js';
import { inferQuickAction } from '../src/intent/quick.js';
import { toolsByName } from '../src/contracts/tools.js';
import { adapters } from '../src/adapters/index.js';
import { config } from '../src/config.js';

const dir = mkdtempSync(join(tmpdir(), 'gara-rel-'));
const prevIdentity = config.identityFile;
config.identityFile = join(dir, 'identity.json');

test.after(() => {
  config.identityFile = prevIdentity;
  rmSync(dir, { recursive: true, force: true });
});

test('flags e isAppEnabled', () => {
  assert.equal(typeof flags().queue, 'boolean');
  assert.equal(isAppEnabled('igym'), true);
});

test('circuit breaker opens after failures', () => {
  for (let i = 0; i < 5; i += 1) circuitRecordFailure('testapp');
  const st = circuitStatus('testapp');
  assert.equal(st.allowed, false);
  assert.equal(st.state, 'open');
  // force half-open by success path after manual reset via successes when closed again
  circuitRecordSuccess('testapp'); // may still be open until timer — just ensure no throw
});

test('idempotency roundtrip', () => {
  const key = idempotencyKey('quefalta_add_to_list', { producto: 'leche' }, 'añade leche');
  idempotencyPut('u1', key, { mensaje: 'ok' });
  const hit = idempotencyGet('u1', key);
  assert.equal(hit.result.mensaje, 'ok');
});

test('queue enqueue list cancel', () => {
  const item = enqueueFailedAction('u2', {
    toolName: 'quefalta_add_to_list',
    arguments: { producto: 'pan' },
    error: 'down',
    app: 'quefalta',
  });
  assert.ok(item.id);
  assert.equal(listQueuedActions('u2').length >= 1, true);
  cancelQueueItem('u2', item.id);
  assert.equal(listQueuedActions('u2').some((i) => i.id === item.id), false);
});

test('quick intents casa / cola', () => {
  assert.equal(inferQuickAction('cómo está la casa')?.tool, 'gara_house_health');
  assert.equal(inferQuickAction('qué hay pendiente')?.tool, 'gara_list_pending');
  assert.equal(inferQuickAction('reintenta lo pendiente')?.tool, 'gara_retry_pending');
});

test('tools de fiabilidad registradas', () => {
  const names = [
    'gara_house_health',
    'gara_list_pending',
    'gara_retry_pending',
    'gara_cancel_pending',
    'gara_reliability_status',
  ];
  const map = toolsByName();
  for (const name of names) {
    assert.ok(map.has(name), name);
    assert.equal(typeof adapters[name], 'function', name);
  }
});
