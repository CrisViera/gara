import test from 'node:test';
import assert from 'node:assert/strict';
import { toolsByName } from '../src/contracts/tools.js';
import { buildSystemPrompt } from '../src/prompts/system.js';
import { inferQuickAction } from '../src/intent/quick.js';
import {
  inferCreateWorkoutPlan,
  toRutinaPayload,
  unwrapProposal,
} from '../src/adapters/igymRoutine.js';
import { createWorkoutPlan } from '../src/adapters/igymRoutine.js';

test('tools incluyen igym_create_workout_plan', () => {
  const map = toolsByName();
  assert.ok(map.has('igym_create_workout_plan'));
  assert.equal(map.get('igym_create_workout_plan').autonomy, 'auto');
});

test('prompt enseña a generar una tabla y enchufarla a iGym', () => {
  const prompt = buildSystemPrompt({ dryRun: true });
  assert.match(prompt, /igym_create_workout_plan/);
  assert.match(prompt, /tabla de espalda/);
});

test('hazme una tabla de espalda y tríceps para hoy va a iGym', () => {
  const hit = inferQuickAction('hazme una tabla de espalda, triceps para hoy');
  assert.equal(hit?.tool, 'igym_create_workout_plan');
  assert.match(hit.args.descripcion, /espalda/);
});

test('no confunde consultar o registrar series con generar tabla', () => {
  assert.equal(inferCreateWorkoutPlan('qué entrené hoy'), null);
  assert.equal(inferCreateWorkoutPlan('registra 8 reps de press inclinado con 30 kg'), null);
  assert.equal(inferQuickAction('he terminado de entrenar')?.tool, 'igym_finish_workout');
});

test('unwrapProposal y toRutinaPayload mapean la respuesta de iGym', () => {
  const proposal = unwrapProposal({
    success: true,
    data: {
      nombre_tabla: 'Espalda y tríceps',
      objetivo: { id: 2, slug: 'hipertrofia' },
      ejercicios: [
        { id: 11, nombre: 'Dominadas', series: 4, repeticiones: 8, descanso_segundos: 90 },
        { id: 22, nombre: 'Fondos', series: 3, repeticiones: 10, descanso_segundos: 75 },
      ],
    },
  });
  assert.equal(proposal.nombre, 'Espalda y tríceps');
  assert.equal(proposal.objetivoId, 2);
  const payload = toRutinaPayload(proposal, proposal.nombre);
  assert.equal(payload.tipo, 'personalizada');
  assert.equal(payload.ejercicios.length, 2);
  assert.equal(payload.ejercicios[0].ejercicio_id, 11);
  assert.equal(payload.ejercicios[0].series_hipertrofia, 4);
  assert.equal(payload.ejercicios[1].repeticiones_hipertrofia, 10);
});

test('createWorkoutPlan en dry-run no llama a iGym', async () => {
  const result = await createWorkoutPlan(
    { descripcion: 'tabla de espalda y triceps para hoy' },
    {
      apiFetch: async () => {
        throw new Error('no debería llamar a iGym en dry-run');
      },
      dryRun: true,
    },
  );
  assert.equal(result.dry_run, true);
  assert.match(result.mensaje, /iGym/);
});
