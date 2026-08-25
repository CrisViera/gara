import test from 'node:test';
import assert from 'node:assert/strict';
import {
  checkEmotionDraft,
  checkNoteDraft,
  checkThoughtDraft,
  checkCoupleTaskDraft,
  checkCouplePlanDraft,
  checkIntimacyDraft,
  mergeMindraPendingReply,
} from '../src/adapters/mindraForms.js';
import { adapters } from '../src/adapters/index.js';
import { config } from '../src/config.js';

test('emoción: intensidad obligatoria', () => {
  const check = checkEmotionDraft({ emotion: 'tristeza' });
  assert.equal(check.ok, false);
  assert.equal(check.await, 'intensity');
});

test('emoción: trigger/notes opcionales no bloquean', () => {
  const check = checkEmotionDraft({ emotion: 'tristeza', intensity: 7 });
  assert.equal(check.ok, true);
  assert.match(check.optionalInvite || '', /desencadenante|nota/i);
});

test('nota: pide content si falta', () => {
  const check = checkNoteDraft({ title: 'Compra' });
  assert.equal(check.ok, false);
  assert.equal(check.await, 'content');
});

test('pensamiento: no inventa emoción ni intensidad', () => {
  const check = checkThoughtDraft({ automatic_thought: 'no valgo nada' });
  assert.equal(check.ok, false);
  assert.equal(check.await, 'situation');
});

test('pensamiento: pide emoción tras situación', () => {
  const check = checkThoughtDraft({
    automatic_thought: 'no valgo nada',
    situation: 'en el trabajo',
  });
  assert.equal(check.ok, false);
  assert.equal(check.await, 'emotion');
});

test('diario pareja: solo título', () => {
  const check = checkCoupleTaskDraft({ title: 'Cena sincera' });
  assert.equal(check.ok, true);
  assert.ok(check.optionalInvite);
});

test('plan pareja: título basta (behavior = title)', () => {
  const check = checkCouplePlanDraft({ title: '20 min sin móvil' });
  assert.equal(check.ok, true);
  assert.equal(check.draft.behavior, '20 min sin móvil');
});

test('intimidad: no asume consent=yes', () => {
  const check = checkIntimacyDraft({ descripcion: 'intimidad emocional, presencia 8' });
  assert.equal(check.ok, false);
  assert.equal(check.await, 'consent');
  assert.equal(check.draft.intimacy_type, 'emotional');
  assert.equal(check.draft.presence, 8);
});

test('merge pending intensidad', () => {
  const merged = mergeMindraPendingReply(
    { await: 'intensity', arguments: { emotions: [{ emotion: 'tristeza', intensity: null }] } },
    '7',
  );
  assert.equal(merged.done, true);
  assert.equal(merged.arguments.emotions[0].intensity, 7);
});

test('merge pending consent', () => {
  const merged = mergeMindraPendingReply(
    { await: 'consent', arguments: { intimacy_type: 'emotional' } },
    'sí',
  );
  assert.equal(merged.done, true);
  assert.equal(merged.arguments.consent, 'yes');
});

test('adapters emotion/note needs_context en dryRun', async () => {
  const wasDry = config.dryRun;
  config.dryRun = true;
  try {
    const emotion = await adapters.mindra_create_emotion({ emotion: 'ansiedad' });
    assert.equal(emotion.needs_context, true);
    assert.equal(emotion.await, 'intensity');

    const note = await adapters.mindra_create_note({ title: 'Solo título' });
    assert.equal(note.needs_context, true);
    assert.equal(note.await, 'content');
  } finally {
    config.dryRun = wasDry;
  }
});
