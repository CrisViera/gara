import test from 'node:test';
import assert from 'node:assert/strict';
import {
  enrichConsumoFromUserText,
  pickBestAlimento,
  splitMealPhrase,
  toGramos,
} from '../src/adapters/igymConsumo.js';
import { buildSystemPrompt } from '../src/prompts/system.js';

test('toGramos convierte unidades', () => {
  assert.equal(toGramos(200, 'g'), 200);
  assert.equal(toGramos(1, 'ud'), 100);
  assert.equal(toGramos(2, 'porcion'), 300);
});

test('splitMealPhrase descompone bocadillo, miel y café', () => {
  const items = splitMealPhrase(
    'Añade un bocadillo de queso tierno y miel y un café al desayuno',
  );
  assert.deepEqual(
    items.map((i) => i.alimento),
    ['pan', 'queso tierno', 'miel', 'café'],
  );
});

test('enrichConsumoFromUserText no se deja un solo queso majorero', () => {
  const out = enrichConsumoFromUserText(
    { alimento: 'Queso majorero', cantidad: 100, unidad: 'g', tipo_comida: 'desayuno' },
    'Añade un bocadillo de queso tierno y miel y un café al desayuno',
  );
  assert.equal(out.tipo_comida, 'desayuno');
  assert.deepEqual(
    out.items.map((i) => i.alimento),
    ['pan', 'queso tierno', 'miel', 'café'],
  );
});

test('enrichConsumoFromUserText no pisa una foto confirmada con «sí»', () => {
  const out = enrichConsumoFromUserText(
    { alimento: 'yogur natural', cantidad: 125, unidad: 'g', tipo_comida: 'desayuno' },
    'sí',
  );
  assert.equal(out.items.length, 1);
  assert.equal(out.items[0].alimento, 'yogur natural');
  assert.equal(out.items[0].cantidad, 125);
});

test('pickBestAlimento prioriza catálogo local', () => {
  const picked = pickBestAlimento(
    {
      data: {
        productos: [
          { id: null, nombre: 'Pollo asado remoto', calorias: 150 },
          { id: 12, nombre: 'Pollo pechuga', calorias: 110 },
        ],
      },
    },
    'pollo pechuga',
  );
  assert.equal(picked.ambiguous, false);
  assert.equal(picked.best.id, 12);
});

test('pickBestAlimento pregunta si hay varios pollo', () => {
  const amb = pickBestAlimento(
    {
      data: {
        productos: [
          { id: null, nombre: 'Pollo asado remoto', calorias: 150 },
          { id: 12, nombre: 'Pollo pechuga', calorias: 110 },
        ],
      },
    },
    'pollo',
  );
  assert.equal(amb.ambiguous, true);
  assert.equal(amb.best, null);
  assert.ok(amb.close.length >= 2);
});

test('pickBestAlimento no cambia queso tierno por majorero', () => {
  const exact = pickBestAlimento(
    {
      data: {
        productos: [
          { id: 1, nombre: 'Queso majorero', calorias: 400 },
          { id: 2, nombre: 'Queso tierno', calorias: 350 },
        ],
      },
    },
    'queso tierno',
  );
  assert.equal(exact.best.id, 2);

  const generic = pickBestAlimento(
    {
      data: {
        productos: [
          { id: 1, nombre: 'Queso majorero', calorias: 400 },
          { id: 3, nombre: 'Queso', calorias: 350 },
        ],
      },
    },
    'queso tierno',
  );
  assert.equal(generic.best?.id, 3);
});

test('prompt pide registrar todos los ítems de una comida', () => {
  const prompt = buildSystemPrompt({ dryRun: true });
  assert.match(prompt, /queso tierno/);
  assert.match(prompt, /bocadillo/);
});
