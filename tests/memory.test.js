import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { config } from '../src/config.js';
import {
  inferUsualIntent,
  learnFromUtterance,
  memoryPromptLines,
  replaceMemory,
} from '../src/memory/store.js';

const dir = mkdtempSync(join(tmpdir(), 'gara-mem-'));
const prevFile = config.identityFile;
config.identityFile = join(dir, 'identity.json');

test.after(() => {
  config.identityFile = prevFile;
  rmSync(dir, { recursive: true, force: true });
});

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
    customs: ['me gusta el café corto'],
  });
  assert.ok(lines.some((l) => /leche/.test(l)));
  assert.ok(lines.some((l) => /Curl/.test(l)));
  assert.ok(lines.some((l) => /avena/.test(l)));
  assert.ok(lines.some((l) => /café corto/.test(l)));
});

test('learnFromUtterance guarda desayuno y costumbres', () => {
  const mem = learnFromUtterance('u-learn', 'Siempre desayuno avena con yogur');
  assert.match(mem.typicalBreakfast, /avena/);
  const again = learnFromUtterance('u-learn', 'Prefiero que me tutees y seas breve');
  assert.ok(again.customs.some((c) => /tutees/.test(c)));
  const lines = memoryPromptLines(again);
  assert.ok(lines.some((l) => /Costumbres/.test(l)));
});

test('memoryPromptLines incluye tema del hilo', () => {
  const lines = memoryPromptLines({
    lastThreadTopic: 'nutrición',
    threadSummary: 'Usuario preguntó por macros; Gara listó desayuno.',
  });
  assert.ok(lines.some((l) => /nutrición/.test(l)));
  assert.ok(lines.some((l) => /macros/.test(l)));
});

test('wipe vacía la memoria', () => {
  replaceMemory('u-wipe', { typicalBreakfast: 'tostadas', notes: 'hola' });
  const empty = replaceMemory('u-wipe', { wipe: true });
  assert.equal(empty.typicalBreakfast, '');
  assert.equal(empty.notes, '');
  assert.deepEqual(empty.customs, []);
});
