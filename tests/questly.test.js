import test from 'node:test';
import assert from 'node:assert/strict';
import { inferQuickAction } from '../src/intent/quick.js';
import { inferConsult } from '../src/intent/consult.js';
import {
  extractTaskQueries,
  pickBestTask,
  summarizePending,
} from '../src/adapters/questlyTasks.js';
import { toolsByName } from '../src/contracts/tools.js';

test('questly_complete_task ya no exige un id a ciegas', () => {
  const def = toolsByName().get('questly_complete_task');
  assert.equal(def.autonomy, 'auto');
  assert.ok(def.parameters.properties.queries);
});

test('extractTaskQueries parte cole y compra', () => {
  assert.deepEqual(extractTaskQueries('completa la del cole y la de la compra'), [
    'cole',
    'compra',
  ]);
  assert.deepEqual(extractTaskQueries('he hecho los deberes y recoger la habitacion'), [
    'deberes',
    'recoger la habitacion',
  ]);
});

test('pickBestTask empareja por fragmento del título', () => {
  const pending = [
    { id: 1, title: 'Deberes del cole' },
    { id: 2, title: 'Lista de la compra' },
    { id: 3, title: 'Hacer la cama' },
  ];
  assert.equal(pickBestTask(pending, 'cole').best.id, 1);
  assert.equal(pickBestTask(pending, 'compra').best.id, 2);
  assert.equal(pickBestTask(pending, 'cama').best.id, 3);
});

test('pickBestTask pregunta si hay varias tareas parecidas', () => {
  const pending = [
    { id: 1, title: 'Deberes del cole' },
    { id: 2, title: 'Mochila del cole' },
    { id: 3, title: 'Lista de la compra' },
  ];
  const amb = pickBestTask(pending, 'cole');
  assert.equal(amb.ambiguous, true);
  assert.equal(amb.best, null);
  assert.equal(amb.close.length, 2);
});

test('inferQuickAction completa varias tareas por nombre', () => {
  const hit = inferQuickAction('Completa la del cole y la de la compra');
  assert.equal(hit.tool, 'questly_complete_task');
  assert.deepEqual(hit.args.queries, ['cole', 'compra']);
});

test('preguntar tareas no las marca hechas', () => {
  assert.equal(inferConsult('qué tareas hay')?.tool, 'questly_list_pending_tasks');
  assert.equal(inferQuickAction('qué tareas hay'), null);
});

test('summarizePending lista títulos sin ids crudos', () => {
  const msg = summarizePending([{ id: 9, title: 'Deberes del cole' }]);
  assert.match(msg, /Deberes del cole/);
  assert.doesNotMatch(msg, /#9/);
});
