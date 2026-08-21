import test from 'node:test';
import assert from 'node:assert/strict';
import { inferQuickAction } from '../src/intent/quick.js';
import { toolsByName } from '../src/contracts/tools.js';
import { adapters } from '../src/adapters/index.js';
import { inferBacklogQuick } from '../src/adapters/backlog.js';

test('las tools nuevas tienen adaptador', () => {
  const names = [
    'igym_adjust_workout',
    'igym_manage_plan',
    'igym_create_cardio_session',
    'igym_nutrition_action',
    'igym_progress_action',
    'quefalta_kitchen_action',
    'mindra_thought_record',
    'mindra_couple_task',
    'questly_parent_plan',
    'musametrica_revise_poem',
    'gara_prepare_day',
    'gara_set_habit',
  ];
  const map = toolsByName();
  for (const name of names) {
    assert.ok(map.has(name), name);
    assert.equal(typeof adapters[name], 'function', name);
  }
});

test('frases del backlog no se pierden en quick', () => {
  assert.equal(inferQuickAction('qué ceno con lo que hay y si falta a la lista')?.tool, 'quefalta_kitchen_action');
  assert.equal(inferBacklogQuick('me faltan 30 g de proteina, que pico')?.tool, 'igym_nutrition_action');
  assert.equal(inferBacklogQuick('sesion de 1500 m de crol para hoy')?.tool, 'igym_create_cardio_session');
  assert.equal(inferBacklogQuick('plan de comidas de la semana')?.tool, 'igym_manage_plan');
  assert.equal(inferBacklogQuick('prepara el dia')?.tool, 'gara_prepare_day');
  assert.equal(inferBacklogQuick('los lunes no voy al gym')?.tool, 'gara_set_habit');
});
