import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeTranscript } from '../src/voice/normalize.js';
import { buildWhisperPrompt, DEFAULT_WHISPER_PROMPT } from '../src/voice/prompt.js';

test('normalizeTranscript corrige nombres de apps', () => {
  assert.equal(normalizeTranscript('regístralo en i jim'), 'regístralo en iGym');
  assert.equal(normalizeTranscript('anótalo en min dra'), 'anótalo en Mindra');
  assert.equal(normalizeTranscript('ponlo en que falta'), 'ponlo en QueFalta');
  assert.equal(normalizeTranscript('abre quest li'), 'abre Questly');
});

test('normalizeTranscript no altera frases normales con que falta', () => {
  const text = '¿qué falta en la nevera?';
  assert.equal(normalizeTranscript(text), text);
});

test('buildWhisperPrompt usa extra o default', () => {
  assert.match(buildWhisperPrompt(), /Gara/);
  assert.equal(buildWhisperPrompt('Mi vocabulario'), 'Mi vocabulario');
  assert.ok(DEFAULT_WHISPER_PROMPT.includes('Mindra'));
});

test('buildWhisperPrompt prioriza apps vinculadas', () => {
  const prompt = buildWhisperPrompt('', ['igym', 'mindra']);
  assert.match(prompt, /iGym/);
  assert.match(prompt, /Mindra/);
  assert.doesNotMatch(prompt, /Questly/);
});
