import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateToolCall, detectCrisisSignal } from '../src/orchestrator/policyGate.js';
import { toLlmTools, toolsByName } from '../src/contracts/tools.js';
import { toGramos, pickBestAlimento } from '../src/adapters/igymConsumo.js';
import { buildSystemPrompt } from '../src/prompts/system.js';

test('tools MVP incluyen mindra, igym y quefalta', () => {
  const map = toolsByName();
  assert.ok(map.has('mindra_create_emotion'));
  assert.ok(map.has('igym_get_nutricion_hoy'));
  assert.ok(map.has('quefalta_add_to_list'));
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

test('prompt menciona MusaMetrica y Questly', () => {
  const prompt = buildSystemPrompt({ dryRun: true });
  assert.match(prompt, /Eres Gara/);
  assert.match(prompt, /MusaMetrica/);
  assert.match(prompt, /Questly/);
  assert.doesNotMatch(prompt, /Jarvis/i);
});

test('toGramos convierte unidades', () => {
  assert.equal(toGramos(200, 'g'), 200);
  assert.equal(toGramos(1, 'ud'), 100);
  assert.equal(toGramos(2, 'porcion'), 300);
});

test('pickBestAlimento prioriza catálogo local', () => {
  const best = pickBestAlimento(
    {
      data: {
        productos: [
          { id: null, nombre: 'Pollo asado remoto', calorias: 150 },
          { id: 12, nombre: 'Pollo pechuga', calorias: 110 },
        ],
      },
    },
    'pollo',
  );
  assert.equal(best.id, 12);
});
