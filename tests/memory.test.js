import test from 'node:test';
import assert from 'node:assert/strict';
import { inferUsualIntent, memoryPromptLines } from '../src/memory/store.js';

test('inferUsualIntent añade la compra habitual', () => {
  const mem = {
    usualProducts: [
      { producto: 'leche', cantidad: 1 },
      { producto: 'pan', cantidad: 1 },
    ],
  };
  const hit = inferUsualIntent('Añade lo de siempre a la lista', mem);
  assert.equal(hit.tool, 'quefalta_add_to_list');
  assert.equal(hit.args.items.length, 2);
});

test('inferUsualIntent apunta la última serie', () => {
  const mem = {
    lastSerie: { ejercicio: 'Press banca', repeticiones: 8, peso_kg: 30 },
    usualExercises: [],
  };
  const hit = inferUsualIntent('Apunta la serie de siempre', mem);
  assert.equal(hit.tool, 'igym_register_serie');
  assert.equal(hit.args.ejercicio, 'Press banca');
});

test('memoryPromptLines describe hábitos y desayuno', () => {
  const lines = memoryPromptLines({
    usualProducts: [{ producto: 'leche', cantidad: 2 }],
    lastSerie: { ejercicio: 'Curl', repeticiones: 10, peso_kg: 12 },
    usualExercises: [{ ejercicio: 'Curl', repeticiones: 10, peso_kg: 12 }],
    typicalBreakfast: 'avena',
  });
  assert.ok(lines.some((l) => /leche/.test(l)));
  assert.ok(lines.some((l) => /Curl/.test(l)));
  assert.ok(lines.some((l) => /avena/.test(l)));
});
