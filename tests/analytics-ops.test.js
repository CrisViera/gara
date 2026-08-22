import test from 'node:test';
import assert from 'node:assert/strict';
import { buildOpsMetrics } from '../src/analytics/ops.js';

test('buildOpsMetrics genera alerta por tasa baja de conversión', () => {
  const events = Array.from({ length: 5 }, (_, i) => ({
    ts: Date.now() - i * 1000,
    type: 'conversion_fail',
    meta: { error: 'fail', code: 'X' },
  }));
  const ops = buildOpsMetrics({
    events,
    conversionOk: 1,
    conversionFail: 5,
    toolOk: 10,
    toolFail: 0,
    llmTurns: 1,
    chatTurns: 5,
  });
  assert.ok(ops.alerts.some((a) => a.code === 'LOW_CONVERSION_RATE'));
  assert.equal(ops.errorRate.conversion, 83.3);
});
