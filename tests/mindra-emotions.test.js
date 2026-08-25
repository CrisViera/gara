import test from 'node:test';
import assert from 'node:assert/strict';
import { inferMindraConsult, inferMindraDeleteEmotions, summarizeMindraEmotions } from '../src/adapters/mindraEmotions.js';
import { toolsByName } from '../src/contracts/tools.js';
import { buildSystemPrompt } from '../src/prompts/system.js';

test('tools incluyen mindra_list_emotions', () => {
  assert.ok(toolsByName().has('mindra_list_emotions'));
});

test('inferMindraConsult detecta pregunta y no una afirmación', () => {
  assert.equal(inferMindraConsult('como me he sentido hoy')?.period, 'today');
  assert.equal(inferMindraConsult('¿Cómo me he sentido hoy?')?.period, 'today');
  assert.equal(inferMindraConsult('qué emociones tuve ayer')?.period, 'yesterday');
  assert.equal(inferMindraConsult('resumen emocional de la semana')?.period, 'week');
  assert.equal(inferMindraConsult('hoy estoy triste'), null);
  assert.equal(inferMindraConsult('me siento ansioso'), null);
  assert.equal(inferMindraConsult('abre Mindra'), null);
});

test('summarizeMindraEmotions lista las de hoy y ignora las viejas', () => {
  const today = new Date();
  today.setHours(11, 20, 0, 0);
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  const summary = summarizeMindraEmotions(
    {
      data: [
        { emotion: 'tristeza', intensity: 7, created_at: today.toISOString() },
        { emotion: 'calma', intensity: 4, created_at: yesterday.toISOString() },
      ],
    },
    'today',
  );
  assert.match(summary.mensaje, /tristeza/);
  assert.doesNotMatch(summary.mensaje, /calma/);
  assert.equal(summary.emotions.length, 1);
});

test('inferMindraDeleteEmotions detecta borrado de hoy', () => {
  assert.equal(inferMindraDeleteEmotions('elimina las emociones de hoy')?.period, 'today');
  assert.equal(inferMindraDeleteEmotions('borra todo lo de hoy')?.period, 'today');
  assert.equal(inferMindraDeleteEmotions('limpia mindra de ayer')?.period, 'yesterday');
  assert.equal(inferMindraDeleteEmotions('borra todas las emociones por favor')?.period, 'all');
  assert.equal(inferMindraDeleteEmotions('elimina la tristeza')?.emotion, 'tristeza');
  assert.equal(inferMindraDeleteEmotions('hoy estoy triste'), null);
});

test('inferMindraConsult no confunde con borrar', () => {
  assert.equal(inferMindraConsult('elimina las emociones de hoy'), null);
});

test('el prompt distingue consultar vs registrar en Mindra', () => {
  const prompt = buildSystemPrompt({ dryRun: true });
  assert.match(prompt, /mindra_list_emotions/);
  assert.match(prompt, /Cómo me he sentido hoy/);
  assert.match(prompt, /mindra_delete_emotions/);
});
