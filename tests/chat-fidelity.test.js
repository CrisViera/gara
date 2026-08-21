import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildThreadSummary,
  inferThreadTopic,
  sliceHistory,
  sliceForSynth,
  verifiedBlocksFromActions,
} from '../src/orchestrator/context.js';
import { buildSynthPrompt, buildSystemPrompt } from '../src/prompts/system.js';
import { config } from '../src/config.js';

test('sliceHistory respeta el límite', () => {
  const msgs = Array.from({ length: 40 }, (_, i) => ({ role: 'user', content: String(i) }));
  assert.equal(sliceHistory(msgs, 24).length, 24);
  assert.equal(sliceHistory(msgs, 24)[0].content, '16');
});

test('sliceForSynth normaliza role gara → assistant', () => {
  const out = sliceForSynth([{ role: 'gara', text: 'hola' }, { role: 'user', content: 'qué tal' }], 10);
  assert.equal(out[0].role, 'assistant');
  assert.equal(out[0].content, 'hola');
});

test('inferThreadTopic por tool y texto', () => {
  assert.equal(
    inferThreadTopic([{ tool: 'igym_get_nutricion_hoy' }], 'qué he comido'),
    'nutrición',
  );
  assert.equal(inferThreadTopic([{ tool: 'quefalta_add_to_list' }], 'falta leche'), 'compra/despensa');
  assert.equal(inferThreadTopic([{ tool: 'mindra_list_emotions' }], ''), 'emociones');
});

test('verifiedBlocksFromActions extrae mensajes', () => {
  const blocks = verifiedBlocksFromActions([
    { status: 'executed', result: { mensaje: 'Lista:\nleche\npan' } },
    { status: 'error', result: { mensaje: 'no' } },
  ]);
  assert.deepEqual(blocks, ['Lista:\nleche\npan']);
});

test('buildThreadSummary incluye tema', () => {
  const s = buildThreadSummary(
    [
      { role: 'user', content: 'qué he comido hoy' },
      { role: 'gara', content: 'Hoy en iGym vas 2009 kcal' },
    ],
    { topic: 'nutrición' },
  );
  assert.match(s, /nutrición/);
  assert.match(s, /Usuario/);
});

test('prompts piden voz natural y estructura', () => {
  const sys = buildSystemPrompt({ threadSummary: 'Tema reciente: nutrición.' });
  assert.match(sys, /ítem por línea/);
  assert.match(sys, /Tema reciente: nutrición/);
  const synth = buildSynthPrompt({ userName: 'Cris' });
  assert.match(synth, /Seguimos con algo más/);
  assert.match(synth, /datos ya verificados|hechos/i);
  assert.match(synth, /confirmación/i);
});

test('config expone modelo de chat y ventanas', () => {
  assert.ok(config.groqChatModel);
  assert.ok(config.planHistoryLimit >= 20);
  assert.ok(config.synthHistoryLimit >= 12);
  assert.ok(config.synthMaxTokens >= 500);
});
