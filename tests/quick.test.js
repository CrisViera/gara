import test from 'node:test';
import assert from 'node:assert/strict';
import { inferQuickAction, inferOpenTarget } from '../src/intent/quick.js';

test('inferQuickAction apunta agua sin LLM', () => {
  const hit = inferQuickAction('Apunta un vaso de agua');
  assert.equal(hit.tool, 'igym_register_water');
  assert.equal(hit.args.ml, 250);
});

test('inferQuickAction abre Mindra', () => {
  const hit = inferQuickAction('Abre Mindra');
  assert.equal(hit.tool, 'open_app');
  assert.equal(hit.args.app, 'mindra');
});

test('inferQuickAction anota compra en despensa y lista', () => {
  const hit = inferQuickAction('He comprado leche y pan');
  assert.equal(hit.tool, 'quefalta_register_purchase');
  assert.deepEqual(
    hit.args.items.map((i) => i.producto),
    ['leche', 'pan'],
  );
});

test('inferQuickAction no gasta despensa al comprar', () => {
  assert.notEqual(inferQuickAction('He comprado huevos')?.tool, 'quefalta_register_consumption');
});

test('inferOpenTarget distingue nutrición', () => {
  assert.equal(inferOpenTarget('abre iGym nutrición').screen, 'nutricion');
});

test('inferQuickAction no intercepta preguntas de agua', () => {
  assert.equal(inferQuickAction('cuánta agua llevo'), null);
});
