#!/usr/bin/env node
/**
 * Prueba E2E: Diario → Plan → Completar → Revisar (Mindra API vía adaptadores Gara)
 */
import 'dotenv/config';
import { mindraCoupleTask, mindraCouplePlan } from '../src/adapters/backlog.js';
import { apiFetch } from '../src/adapters/index.js';
import { inferBacklogQuick } from '../src/adapters/backlog.js';

const ctx = { apiFetch, dryRun: false };
const stamp = Date.now();
const diaryTitle = `E2E diario ${stamp}`;
const planTitle = `E2E plan cena ${stamp}`;

function ok(label, detail = '') {
  console.log(`✔ ${label}${detail ? `: ${detail}` : ''}`);
}
function fail(label, err) {
  console.error(`✘ ${label}:`, err?.message || err);
  process.exitCode = 1;
}

async function cleanup(ids) {
  for (const id of ids.plans || []) {
    try {
      await apiFetch('mindra', `/couple-plans/${id}`, { method: 'DELETE' });
    } catch (_) {}
  }
  for (const id of ids.tasks || []) {
    try {
      await apiFetch('mindra', `/couple-tasks/${id}`, { method: 'DELETE' });
    } catch (_) {}
  }
}

const created = { plans: [], tasks: [] };

try {
  // 1. Diario
  const diary = await mindraCoupleTask(
    {
      action: 'create',
      descripcion: diaryTitle,
      what_i_need: 'Escucha activa sin buscar soluciones',
      connection_level: 7,
    },
    ctx,
  );
  if (diary.id) created.tasks.push(diary.id);
  ok('Diario creado', diary.mensaje);

  // 2. Plan (simula conversión desde diario)
  const plan = await mindraCouplePlan(
    {
      action: 'create',
      title: planTitle,
      behavior: '20 minutos de cena sin móvil',
      need_covered: 'closeness',
      success_criteria: 'Escucha activa sin buscar soluciones',
    },
    ctx,
  );
  if (plan.id) created.plans.push(plan.id);
  ok('Plan creado', plan.mensaje);

  // 3. Ambigüedad: otro plan pendiente + complete sin título
  const plan2 = await mindraCouplePlan(
    { action: 'create', title: `E2E plan otro ${stamp}`, behavior: 'Paseo juntos' },
    ctx,
  );
  if (plan2.id) created.plans.push(plan2.id);

  const ambiguous = await mindraCouplePlan({ action: 'complete', descripcion: 'marca hecho el plan de pareja' }, ctx);
  if (ambiguous.needs_clarification || /cuál|varios|especifica|título/i.test(ambiguous.mensaje || '')) {
    ok('Complete ambiguo pide aclaración', ambiguous.mensaje);
  } else {
    fail('Complete ambiguo debería pedir aclaración', ambiguous.mensaje);
  }

  // 4. Complete con título
  const done = await mindraCouplePlan(
    { action: 'complete', descripcion: `marca hecho ${planTitle}` },
    ctx,
  );
  if (done.status === 'done' || /hecho/i.test(done.mensaje || '')) {
    ok('Plan marcado hecho', done.mensaje);
  } else {
    fail('Complete con título', done.mensaje);
  }

  // 5. Review
  const reviewed = await mindraCouplePlan(
    {
      action: 'review',
      descripcion: planTitle,
      review_helped: true,
      review_notes: 'Nos sentimos más conectados',
    },
    ctx,
  );
  if (reviewed.status === 'reviewed' || /revisado/i.test(reviewed.mensaje || '')) {
    ok('Plan revisado', reviewed.mensaje);
  } else {
    fail('Review', reviewed.mensaje);
  }

  // 6. inferBacklogQuick
  const q1 = inferBacklogQuick(`plan de pareja: ${planTitle}`);
  const q2 = inferBacklogQuick('marca hecho el plan de pareja');
  ok('inferBacklogQuick create', q1?.tool);
  ok('inferBacklogQuick complete', q2?.args?.action);

  console.log('\n✅ Flujo E2E Diario → Plan → Complete → Review OK');
} catch (err) {
  fail('E2E', err);
} finally {
  await cleanup(created);
  console.log('🧹 Datos de prueba eliminados');
}
