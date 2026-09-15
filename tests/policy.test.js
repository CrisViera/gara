import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateToolCall, detectCrisisSignal } from '../src/orchestrator/policyGate.js';
import { toGramos } from '../src/adapters/igymConsumo.js';
import { adapters } from '../src/adapters/index.js';
import { TOOLS, toLlmTools, toolsByName } from '../src/contracts/tools.js';
import { buildSystemPrompt } from '../src/prompts/system.js';

test('tools MVP incluyen mindra, igym y quefalta', () => {
  const map = toolsByName();
  assert.ok(map.has('mindra_create_emotion'));
  assert.ok(map.has('igym_get_nutricion_hoy'));
  assert.ok(map.has('quefalta_add_to_list'));
  assert.ok(map.has('quefalta_add_to_pantry'));
  assert.ok(map.has('quefalta_register_purchase'));
  assert.ok(map.has('igym_register_creatine'));
  assert.ok(map.has('igym_finish_workout'));
  assert.ok(map.has('mindra_create_note'));
  assert.ok(map.has('musametrica_get_poem'));
  assert.ok(map.has('questly_list_rewards'));
  assert.ok(map.has('questly_create_task'));
  assert.ok(map.has('questly_review_item'));
  assert.ok(map.has('igym_register_swim'));
  assert.ok(map.has('igym_register_metrics'));
  assert.ok(map.has('igym_create_workout_plan'));
  assert.ok(map.has('gara_set_reminder'));
  assert.ok(map.has('gara_list_reminders'));
});

test('cada tool tiene adaptador', () => {
  for (const tool of TOOLS) {
    assert.equal(typeof adapters[tool.name], 'function', tool.name);
  }
});

test('toLlmTools excluye autonomy=never', () => {
  const names = toLlmTools(false).map((t) => t.function.name);
  assert.ok(!names.includes('mindra_create_crisis_event'));
  assert.ok(names.includes('mindra_create_emotion'));
});

test('auto se permite', () => {
  const r = evaluateToolCall({
    name: 'mindra_create_emotion',
    arguments: { emotion: 'tristeza', intensity: 5 },
  });
  assert.equal(r.status, 'allowed');
});

test('confirm queda pendiente sin sí', () => {
  const r = evaluateToolCall({
    name: 'quefalta_clear_shopping_list',
    arguments: { confirmed: false },
  });
  assert.equal(r.status, 'pending_confirmation');
});

test('confirm pasa con confirmed=true', () => {
  const r = evaluateToolCall({
    name: 'quefalta_clear_shopping_list',
    arguments: { confirmed: true },
  });
  assert.equal(r.status, 'allowed');
});

test('never se bloquea', () => {
  const r = evaluateToolCall({
    name: 'mindra_create_crisis_event',
    arguments: { type: 'panic', severity: 9, description: 'x' },
  });
  assert.equal(r.status, 'blocked');
});

test('detecta crisis', () => {
  assert.equal(detectCrisisSignal('estoy en crisis'), true);
  assert.equal(detectCrisisSignal('hoy estoy triste'), false);
});

test('tools incluyen musametrica y questly', () => {
  const map = toolsByName();
  assert.ok(map.has('musametrica_list_recent_poems'));
  assert.ok(map.has('questly_list_pending_tasks'));
});

test('prompt menciona MusaMetrica, Questly, Carmen, CrowdSec y OpenAI', () => {
  const prompt = buildSystemPrompt({ dryRun: true });
  assert.match(prompt, /Eres Gara/);
  assert.match(prompt, /MusaMetrica/);
  assert.match(prompt, /Questly/);
  assert.match(prompt, /Carmen/);
  assert.match(prompt, /CrowdSec/);
  assert.match(prompt, /openai_costs/);
  assert.doesNotMatch(prompt, /Jarvis/i);
});

test('toGramos convierte unidades', () => {
  assert.equal(toGramos(200, 'g'), 200);
  assert.equal(toGramos(1, 'ud'), 100);
  assert.equal(toGramos(2, 'porcion'), 300);
});
