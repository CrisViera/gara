import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeTranscript } from '../src/voice/normalize.js';
import { buildWhisperPrompt, DEFAULT_WHISPER_PROMPT } from '../src/voice/prompt.js';
import { shouldRetryWhisper, SUSPICIOUS_TRANSCRIPT } from '../src/voice/repair.js';

test('normalizeTranscript corrige nombres de apps', () => {
  assert.equal(normalizeTranscript('regístralo en i jim'), 'regístralo en iGym');
  assert.equal(normalizeTranscript('anótalo en min dra'), 'anótalo en Mindra');
  assert.equal(normalizeTranscript('ponlo en que falta'), 'ponlo en QueFalta');
  assert.equal(normalizeTranscript('abre quest li'), 'abre Questly');
});

test('normalizeTranscript corrige homófonos conversacionales', () => {
  assert.equal(normalizeTranscript('llamar a un gato'), 'charlar un rato');
  assert.equal(normalizeTranscript('Quiero llamar a un gato'), 'Quiero charlar un rato');
  assert.equal(normalizeTranscript('sharlar un rato'), 'charlar un rato');
});

test('normalizeTranscript no altera frases normales con que falta', () => {
  const text = '¿qué falta en la nevera?';
  assert.equal(normalizeTranscript(text), text);
});

test('buildWhisperPrompt usa extra o default', () => {
  assert.match(buildWhisperPrompt(), /Gara/);
  assert.match(buildWhisperPrompt(), /charlar un rato/);
  assert.equal(buildWhisperPrompt('Mi vocabulario'), 'Mi vocabulario');
  assert.ok(DEFAULT_WHISPER_PROMPT.includes('Mindra'));
});

test('buildWhisperPrompt prioriza apps vinculadas', () => {
  const prompt = buildWhisperPrompt('', ['igym', 'mindra']);
  assert.match(prompt, /Apps: Gara, iGym, Mindra/);
  assert.match(prompt, /iGym/);
  assert.match(prompt, /Mindra/);
});

test('buildWhisperPrompt conversacional refuerza frases cotidianas', () => {
  const prompt = buildWhisperPrompt('', [], { conversational: true });
  assert.match(prompt, /charlar un rato/);
  assert.match(prompt, /hablar contigo/);
});

test('shouldRetryWhisper detecta transcripciones sospechosas', () => {
  assert.equal(shouldRetryWhisper('llamar a un gato'), true);
  assert.equal(shouldRetryWhisper('charlar un rato'), false);
  assert.ok(SUSPICIOUS_TRANSCRIPT.test('regístralo en ai jim'));
});
