import test from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeToolCalls } from '../src/orchestrator/llm.js';

test('sanitizeToolCalls recorta options a 5', () => {
  const [call] = sanitizeToolCalls([
    {
      name: 'ask_clarification',
      arguments: {
        question: '¿Cuál?',
        options: ['a', 'b', 'c', 'd', 'e', 'f'],
      },
    },
  ]);
  assert.equal(call.arguments.options.length, 5);
});

test('sanitizeToolCalls rellena options mínimas', () => {
  const [call] = sanitizeToolCalls([
    {
      name: 'ask_clarification',
      arguments: { question: '¿?', options: ['solo'] },
    },
  ]);
  assert.ok(call.arguments.options.length >= 2);
});
