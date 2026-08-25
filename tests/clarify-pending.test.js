import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyClarifyReply,
  isCancelClarify,
  pendingFromNeedsContext,
} from '../src/orchestrator/clarifyPending.js';

test('pendingFromNeedsContext: no_active_workout sin await (Sí/No)', () => {
  const p = pendingFromNeedsContext(
    'igym_register_serie',
    { ejercicio: 'press', repeticiones: 8 },
    {
      reason: 'no_active_workout',
      draft: { ejercicio: 'press', repeticiones: 8 },
      question: '¿Empiezo?',
      options: ['Sí', 'No'],
    },
  );
  assert.equal(p.await, undefined);
  assert.equal(p.arguments.start_if_needed, true);
  assert.equal(p.arguments.repeticiones, 8);
});

test('pendingFromNeedsContext: ambiguous_exercise guarda draft + await', () => {
  const p = pendingFromNeedsContext(
    'igym_register_serie',
    {},
    {
      reason: 'ambiguous_exercise',
      draft: { ejercicio: 'press', repeticiones: 8, peso_kg: 30 },
      options: ['Press banca', 'Press inclinado'],
    },
  );
  assert.equal(p.await, 'ambiguous_exercise');
  assert.equal(p.arguments.peso_kg, 30);
});

test('applyClarifyReply fusiona ejercicio y reps', () => {
  const pending = {
    toolName: 'igym_register_serie',
    await: 'ambiguous_exercise',
    arguments: { ejercicio: 'press', repeticiones: 8, peso_kg: 30 },
  };
  const merged = applyClarifyReply(pending, 'Press banca inclinado');
  assert.equal(merged.done, true);
  assert.equal(merged.arguments.ejercicio, 'Press banca inclinado');
  assert.equal(merged.arguments.repeticiones, 8);
});

test('applyClarifyReply cancela «Ahora no, cancélalo»', () => {
  assert.equal(isCancelClarify('Ahora no, cancélalo'), true);
  const merged = applyClarifyReply(
    { toolName: 'igym_register_serie', await: 'ambiguous_exercise', arguments: {} },
    'Ahora no, cancélalo',
  );
  assert.equal(merged.cancelled, true);
});

test('applyClarifyReply questly pone queries', () => {
  const merged = applyClarifyReply(
    {
      toolName: 'questly_complete_task',
      await: 'ambiguous_task',
      arguments: { queries: ['cole'] },
    },
    'Deberes del cole',
  );
  assert.deepEqual(merged.arguments.queries, ['Deberes del cole']);
});
