import test from 'node:test';
import assert from 'node:assert/strict';
import { toolsByName } from '../src/contracts/tools.js';
import { adapters } from '../src/adapters/index.js';

/** Contrato mínimo: toda tool del catálogo tiene adaptador. */
test('contrato tools ↔ adapters', () => {
  const missing = [];
  for (const name of toolsByName().keys()) {
    if (typeof adapters[name] !== 'function') missing.push(name);
  }
  assert.deepEqual(missing, [], `Sin adaptador: ${missing.join(', ')}`);
});
