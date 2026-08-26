import test from 'node:test';
import assert from 'node:assert/strict';
import {
  findActiveEntrenamiento,
  parseSetFromText,
  pickBestEjercicio,
  nextNumeroSerie,
} from '../src/adapters/igymSerie.js';
import { toolsByName } from '../src/contracts/tools.js';
import { buildSystemPrompt } from '../src/prompts/system.js';

test('tools incluyen igym_register_serie', () => {
  const map = toolsByName();
  assert.ok(map.has('igym_register_serie'));
  assert.equal(map.get('igym_register_serie').autonomy, 'auto');
});

test('prompt enseña a inferir un entrenamiento de una serie', () => {
  const prompt = buildSystemPrompt({ dryRun: true });
  assert.match(prompt, /Razonamiento de contexto/);
  assert.match(prompt, /igym_register_serie/);
  assert.match(prompt, /press inclinado/);
  assert.match(prompt, /No preguntes lo que se deduce/);
});

test('parseSetFromText extrae press inclinado 8x30', () => {
  const parsed = parseSetFromText(
    'registra una serie de 8 repeticiones de press inclinado con 30 kilos',
  );
  assert.ok(parsed);
  assert.equal(parsed.repeticiones, 8);
  assert.equal(parsed.peso_kg, 30);
  assert.match(parsed.ejercicio.toLowerCase(), /press inclinado/);
});

test('pickBestEjercicio ignora mayúsculas y no exige el nombre exacto', () => {
  const payload = {
    data: [
      { id: 1, nombre: 'Press banca plano' },
      { id: 2, nombre: 'Press banca inclinado' },
      { id: 3, nombre: 'Aperturas con mancuernas' },
    ],
  };
  const unique = pickBestEjercicio(payload, 'press inclinado');
  assert.equal(unique.best?.id, 2);
  assert.equal(unique.ambiguous, false);

  const mixed = pickBestEjercicio(payload, 'PRESS INCLINADO');
  assert.equal(mixed.best?.id, 2);
  assert.equal(mixed.ambiguous, false);

  const exactCase = pickBestEjercicio({ data: [{ id: 9, nombre: 'Press inclinado' }] }, 'press inclinado');
  assert.equal(exactCase.best?.id, 9);

  const amb = pickBestEjercicio(payload, 'press banca');
  assert.equal(amb.ambiguous, true);
  assert.equal(amb.best, null);
  assert.ok(amb.close.length >= 2);
});

test('pickBestEjercicio pregunta si hay varios remo', () => {
  const payload = {
    data: [
      { id: 1, nombre: 'Remo con barra' },
      { id: 2, nombre: 'Remo unilateral con mancuerna' },
      { id: 3, nombre: 'Remo en máquina' },
      { id: 4, nombre: 'Remo' },
      { id: 5, nombre: 'Press banca' },
    ],
  };
  const amb = pickBestEjercicio(payload, 'remo');
  assert.equal(amb.ambiguous, true);
  assert.equal(amb.best, null);
  assert.ok(amb.close.length >= 3);
  assert.ok(amb.close.every((e) => /remo/i.test(e.nombre)));
  assert.ok(!amb.close.some((e) => /press/i.test(e.nombre)));
});

test('parseSetFromText entiende registrame 1 serie de remo', () => {
  const parsed = parseSetFromText(
    'registrame 1 serie de 8 repeticiones de 50 kilos de remo',
  );
  assert.ok(parsed);
  assert.equal(parsed.repeticiones, 8);
  assert.equal(parsed.peso_kg, 50);
  assert.equal(parsed.ejercicio.toLowerCase(), 'remo');
});

test('parseSetFromText limpia regístrame y repeticiones', () => {
  const parsed = parseSetFromText(
    'regístrame una serie de 8 repeticiones de press inclinado con 30 kilos',
  );
  assert.ok(parsed);
  assert.equal(parsed.repeticiones, 8);
  assert.equal(parsed.peso_kg, 30);
  assert.match(parsed.ejercicio.toLowerCase(), /^press inclinado$/);
});

test('findActiveEntrenamiento ignora sesiones cerradas', () => {
  const activo = findActiveEntrenamiento({
    data: [
      { id: 1, inicio: '2026-08-20T10:00:00Z', fin: '2026-08-20T11:00:00Z' },
      { id: 2, inicio: '2026-08-21T09:00:00Z', fin: null },
    ],
  });
  assert.equal(activo?.id, 2);
});

test('nextNumeroSerie incrementa por ejercicio', () => {
  const n = nextNumeroSerie(
    {
      series: [
        { ejercicio_id: 7, numero_serie: 1 },
        { ejercicio_id: 7, numero_serie: 2 },
        { ejercicio_id: 9, numero_serie: 4 },
      ],
    },
    7,
  );
  assert.equal(n, 3);
});
