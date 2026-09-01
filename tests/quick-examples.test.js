import test from 'node:test';
import assert from 'node:assert/strict';
import { buildQuickExamples } from '../frontend/src/lib/quickExamples.js';

test('sin apps vinculadas prioriza tiempo', () => {
  const ex = buildQuickExamples({});
  assert.ok(ex.includes('Qué tiempo hace'));
  assert.equal(ex[0], 'Qué tiempo hace');
});

test('con igym incluye agua', () => {
  const ex = buildQuickExamples({ igym: true });
  assert.ok(ex.some((e) => /agua/i.test(e)));
});
