import test from 'node:test';
import assert from 'node:assert/strict';
import { parseEmotionsFromText, parseIntensityFromText } from '../src/intent/phrases.js';
import { adapters } from '../src/adapters/index.js';

test('parseIntensityFromText lee intensidad explícita', () => {
  assert.equal(parseIntensityFromText('estoy triste intensidad 7'), 7);
  assert.equal(parseIntensityFromText('8/10'), 8);
  assert.equal(parseIntensityFromText('7'), 7);
  assert.equal(parseIntensityFromText('estoy triste'), null);
});

test('parseEmotionsFromText no inventa intensidad 5', () => {
  const emotions = parseEmotionsFromText('Hoy estoy triste');
  assert.equal(emotions[0].emotion, 'tristeza');
  assert.equal(emotions[0].intensity, undefined);
});

test('parseEmotionsFromText incluye intensidad si viene en el texto', () => {
  const emotions = parseEmotionsFromText('Estoy ansioso, intensidad 8');
  assert.equal(emotions[0].emotion, 'ansiedad');
  assert.equal(emotions[0].intensity, 8);
});

test('mindra_create_emotion pide intensidad si falta', async () => {
  const prev = adapters.mindra_create_emotion;
  // Direct call uses same function - dry via mocking api is hard; call the live adapter with dryRun by patching
  const { config } = await import('../src/config.js');
  const wasDry = config.dryRun;
  config.dryRun = true;
  try {
    const result = await adapters.mindra_create_emotion({ emotion: 'tristeza' });
    assert.equal(result.needs_context, true);
    assert.equal(result.reason, 'missing_intensity');
    assert.match(result.question, /intensidad/i);
  } finally {
    config.dryRun = wasDry;
  }
  assert.equal(typeof prev, 'function');
});
