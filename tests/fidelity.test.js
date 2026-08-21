import test from 'node:test';
import assert from 'node:assert/strict';
import {
  domainFlags,
  extractBoughtProducts,
  extractShoppingProducts,
  isPureDomain,
  parseEmotionsFromText,
  preferRicherList,
} from '../src/intent/phrases.js';
import { inferQuickAction } from '../src/intent/quick.js';
import { parseSetsFromText, pickBestEjercicio } from '../src/adapters/igymSerie.js';
import { enrichConsumoFromUserText } from '../src/adapters/igymConsumo.js';

test('no trata un desayuno con agua como solo agua', () => {
  const text = 'Añade un bocadillo de queso tierno y un vaso de agua al desayuno';
  assert.equal(isPureDomain(text, 'water'), false);
  assert.equal(inferQuickAction(text), null);
  const flags = domainFlags(text);
  assert.equal(flags.food, true);
  assert.equal(flags.water, true);
});

test('falta leche y pan añade los dos a QueFalta', () => {
  const hit = inferQuickAction('Falta leche y pan');
  assert.equal(hit.tool, 'quefalta_add_to_list');
  assert.deepEqual(
    hit.args.items.map((i) => i.producto),
    ['leche', 'pan'],
  );
});

test('extractShoppingProducts no deja productos fuera', () => {
  assert.deepEqual(extractShoppingProducts('añade leche, pan y huevos a la lista'), [
    'leche',
    'pan',
    'huevos',
  ]);
  assert.deepEqual(extractBoughtProducts('he comprado yogur y tomate'), ['yogur', 'tomate']);
});

test('añade sin lista va a la despensa, no a la compra', () => {
  const pantry = inferQuickAction('añade leche y pan a la despensa');
  assert.equal(pantry.tool, 'quefalta_add_to_pantry');
  assert.deepEqual(
    pantry.args.items.map((i) => i.producto),
    ['leche', 'pan'],
  );
  assert.equal(inferQuickAction('añade leche')?.tool, 'quefalta_add_to_pantry');
  assert.equal(inferQuickAction('añade leche a la lista')?.tool, 'quefalta_add_to_list');
});

test('he comprado entra en despensa y no es un gasto', () => {
  const hit = inferQuickAction('he comprado leche y pan');
  assert.equal(hit.tool, 'quefalta_register_purchase');
  assert.notEqual(hit.tool, 'quefalta_register_consumption');
});

test('creatina y cerrar entrenamiento no se comen otros dominios', () => {
  assert.equal(inferQuickAction('he tomado creatina')?.tool, 'igym_register_creatine');
  assert.equal(inferQuickAction('he terminado de entrenar')?.tool, 'igym_finish_workout');
  assert.equal(inferQuickAction('he comido pollo y creatina'), null);
});

test('natación, carrera y peso se registran en iGym', () => {
  const swim = inferQuickAction('he nadado 1000 m de crol');
  assert.equal(swim.tool, 'igym_register_swim');
  assert.equal(swim.args.distancia_m, 1000);
  assert.equal(swim.args.estilo, 'crol');
  const run = inferQuickAction('he corrido 5 km');
  assert.equal(run.tool, 'igym_register_distance');
  assert.equal(run.args.deporte, 'running');
  assert.equal(run.args.distancia_m, 5000);
  assert.equal(inferQuickAction('peso 74 kg')?.tool, 'igym_register_metrics');
});

test('parseEmotionsFromText captura triste y ansioso', () => {
  const emotions = parseEmotionsFromText('Hoy estoy triste y un poco ansioso');
  assert.deepEqual(
    emotions.map((e) => e.emotion),
    ['tristeza', 'ansiedad'],
  );
  const hit = inferQuickAction('estoy triste y ansioso');
  assert.equal(hit.tool, 'mindra_create_emotion');
  assert.equal(hit.args.emotions.length, 2);
});

test('parseSetsFromText no deja el curl fuera', () => {
  const sets = parseSetsFromText('registra 8 reps de press inclinado con 30 kg y 10 de curl con 12 kg');
  assert.equal(sets.length, 2);
  assert.match(sets[0].ejercicio.toLowerCase(), /press/);
  assert.equal(sets[0].repeticiones, 8);
  assert.equal(sets[0].peso_kg, 30);
  assert.match(sets[1].ejercicio.toLowerCase(), /curl/);
  assert.equal(sets[1].repeticiones, 10);
  assert.equal(sets[1].peso_kg, 12);
});

test('3 series copia el mismo ejercicio', () => {
  const sets = parseSetsFromText('3 series de 8 repeticiones de press inclinado con 30 kg');
  assert.equal(sets.length, 3);
  assert.equal(sets[0].repeticiones, 8);
});

test('pickBestEjercicio no cambia press inclinado por banca', () => {
  const picked = pickBestEjercicio(
    {
      data: [
        { id: 1, nombre: 'Press banca plano' },
        { id: 2, nombre: 'Press banca inclinado' },
      ],
    },
    'press inclinado',
  );
  assert.equal(picked.best?.id, 2);
});

test('preferRicherList gana si el modelo deja ítems fuera', () => {
  assert.deepEqual(preferRicherList(['leche'], ['leche', 'pan']), ['leche', 'pan']);
});

test('comida mixta sigue descomponiéndose', () => {
  const out = enrichConsumoFromUserText(
    { alimento: 'Queso majorero', cantidad: 100, unidad: 'g' },
    'Añade un bocadillo de queso tierno y miel y un café al desayuno',
  );
  assert.ok(out.items.length >= 4);
});
