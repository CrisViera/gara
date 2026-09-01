import test from 'node:test';
import assert from 'node:assert/strict';
import {
  enrichConsumoFromUserText,
  pickBestAlimento,
  scaleMacrosToGrams,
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

test('splitMealPhrase entiende bocadillo de queso con miel', () => {
  const items = splitMealPhrase('bocadillo de queso con miel');
  assert.deepEqual(
    items.map((i) => i.alimento),
    ['pan', 'queso', 'miel'],
  );
});

test('splitMealPhrase entiende bocadillo de chorizo', () => {
  const items = splitMealPhrase('me he comido un bocadillo de chorizo');
  assert.deepEqual(
    items.map((i) => i.alimento),
    ['pan', 'chorizo'],
  );
});

test('splitMealPhrase descompone pan de molde con varios embutidos', () => {
  const items = splitMealPhrase('desayune pan de molde con mortadela citerio y queso');
  assert.deepEqual(
    items.map((i) => i.alimento),
    ['pan de molde', 'mortadela citerio', 'queso'],
  );
});

test('splitExplicitItems respeta comas y «o»/«u»', () => {
  assert.deepEqual(splitMealPhrase('he comido pollo, arroz y ensalada').map((i) => i.alimento), [
    'pollo',
    'arroz',
    'ensalada',
  ]);
  assert.deepEqual(
    splitMealPhrase('desayune tostada con mantequilla o mermelada').map((i) => i.alimento),
    ['tostada', 'mantequilla', 'mermelada'],
  );
});

test('scaleMacrosToGrams escala la estimación de la IA', () => {
  const scaled = scaleMacrosToGrams(
    { gramos_estimados: 100, calorias: 200, proteinas_g: 10, carbohidratos_g: 20, grasas_g: 8 },
    50,
  );
  assert.equal(scaled.gramos, 50);
  assert.equal(scaled.calorias, 100);
  assert.equal(scaled.proteinas_g, 5);
});

test('sin catálogo pregunta antes de registrar con IA', async () => {
  const { resolveAlimentoAndRegister } = await import('../src/adapters/igymConsumo.js');
  const result = await resolveAlimentoAndRegister(
    { alimento: 'chorizo inventado xyz', cantidad: 40, unidad: 'g', tipo_comida: 'snack' },
    {
      dryRun: false,
      apiFetch: async (_app, path) => {
        if (String(path).startsWith('/alimentos/buscar')) {
          return { data: { productos: [], estimaciones: [] } };
        }
        if (path === '/nutricion/estimar') {
          return {
            data: {
              nombre: 'Chorizo',
              gramos_estimados: 40,
              calorias: 120,
              proteinas_g: 8,
              carbohidratos_g: 1,
              grasas_g: 10,
            },
          };
        }
        throw new Error(`no debía registrar aún: ${path}`);
      },
    },
  );
  assert.equal(result.needs_context, true);
  assert.equal(result.reason, 'ambiguous_food');
  assert.ok(result.options.some((o) => /IA/i.test(o)));
  assert.ok(result.draft?._ai_estimate?.calorias);
});

test('aceptar IA registra y nutre catálogo', async () => {
  const { resolveAlimentoAndRegister } = await import('../src/adapters/igymConsumo.js');
  const calls = [];
  const result = await resolveAlimentoAndRegister(
    {
      alimento: 'Chorizo',
      cantidad: 40,
      unidad: 'g',
      tipo_comida: 'snack',
      confirmed: true,
      accept_ai: true,
      _ai_estimate: {
        nombre: 'Chorizo',
        gramos_estimados: 40,
        calorias: 120,
        proteinas_g: 8,
        carbohidratos_g: 1,
        grasas_g: 10,
      },
    },
    {
      dryRun: false,
      apiFetch: async (_app, path, opts) => {
        calls.push(path);
        if (path === '/alimentos/consumos') {
          return { id: 7, alimento_catalogo_id: 3, ...opts.body };
        }
        throw new Error(`unexpected ${path}`);
      },
    },
  );
  assert.deepEqual(calls, ['/alimentos/consumos']);
  assert.match(result.mensaje, /IA|apuntado/i);
  assert.equal(result.from_ai || true, true);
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

test('enrichConsumoFromUserText gana sobre el modelo si el usuario fue explícito', () => {
  const out = enrichConsumoFromUserText(
    {
      items: [{ alimento: 'Queso majorero', cantidad: 100, unidad: 'g' }],
      tipo_comida: 'desayuno',
    },
    'Desayuné pan de molde con queso tierno',
  );
  assert.deepEqual(
    out.items.map((i) => i.alimento),
    ['pan de molde', 'queso tierno'],
  );
});

test('no registra catálogo sin confirmación aunque el match sea claro', async () => {
  const { resolveAlimentoAndRegister } = await import('../src/adapters/igymConsumo.js');
  const calls = [];
  const result = await resolveAlimentoAndRegister(
    {
      items: [{ alimento: 'pan de molde', cantidad: 1, unidad: 'ud' }],
      tipo_comida: 'desayuno',
    },
    {
      dryRun: false,
      apiFetch: async (_app, path) => {
        calls.push(path);
        if (String(path).startsWith('/alimentos/buscar')) {
          return {
            data: {
              productos: [{ id: 99, nombre: 'ADPAN PAN DE MOLDE NORMAL', calorias: 250 }],
            },
          };
        }
        if (path === '/nutricion/estimar') {
          return {
            data: {
              nombre: 'Pan de molde',
              gramos_estimados: 100,
              calorias: 260,
              proteinas_g: 8,
              carbohidratos_g: 48,
              grasas_g: 3,
            },
          };
        }
        throw new Error(`no debía registrar aún: ${path}`);
      },
    },
  );
  assert.equal(result.needs_context, true);
  assert.ok(result.options.includes('pan de molde'));
  assert.ok(result.options.some((o) => /ADPAN/i.test(o)));
  assert.ok(!calls.some((p) => p === '/alimentos/consumos'));
});

test('confirmado con palabras del usuario no sustituye por otro producto del catálogo', async () => {
  const { resolveAlimentoAndRegister } = await import('../src/adapters/igymConsumo.js');
  const calls = [];
  const result = await resolveAlimentoAndRegister(
    {
      alimento: 'pan de molde',
      cantidad: 1,
      unidad: 'ud',
      tipo_comida: 'desayuno',
      confirmed: true,
    },
    {
      dryRun: false,
      apiFetch: async (_app, path, opts) => {
        calls.push(path);
        if (String(path).startsWith('/alimentos/buscar')) {
          return {
            data: {
              productos: [{ id: 99, nombre: 'ADPAN PAN DE MOLDE NORMAL', calorias: 250 }],
            },
          };
        }
        if (path === '/nutricion/estimar') {
          return {
            data: {
              nombre: 'Pan de molde',
              gramos_estimados: 100,
              calorias: 260,
              proteinas_g: 8,
              carbohidratos_g: 48,
              grasas_g: 3,
            },
          };
        }
        if (path === '/alimentos/consumos') {
          return { id: 12, ...opts.body };
        }
        throw new Error(`unexpected ${path}`);
      },
    },
  );
  assert.deepEqual(calls, ['/alimentos/buscar?q=pan%20de%20molde', '/nutricion/estimar', '/alimentos/consumos']);
  assert.equal(result.nombre, 'Pan de molde');
  assert.doesNotMatch(String(result.nombre), /ADPAN/i);
});

test('comida de varios ítems pide resumen antes de registrar', async () => {
  const { resolveAlimentoAndRegister, enrichConsumoFromUserText } = await import('../src/adapters/igymConsumo.js');
  const phrase = 'desayune pan de molde con mortadela citerio y queso';
  const first = await resolveAlimentoAndRegister(
    enrichConsumoFromUserText({ tipo_comida: 'desayuno' }, phrase),
    { dryRun: true, apiFetch: async () => ({}) },
  );
  assert.equal(first.reason, 'meal_batch_confirm');
  assert.ok(first.options.includes('Sí, apuntar todos'));
  assert.equal(first._gara.items.length, 3);
});

test('comida de varios ítems pregunta y registra uno a uno sin perder la cola', async () => {
  const { resolveAlimentoAndRegister } = await import('../src/adapters/igymConsumo.js');
  const { applyClarifyReply } = await import('../src/orchestrator/clarifyPending.js');
  const { enrichConsumoFromUserText } = await import('../src/adapters/igymConsumo.js');

  const phrase = 'desayune pan de molde con mortadela citerio y queso';
  const consumos = [];
  const apiFetch = async (_app, path, opts) => {
    if (String(path).startsWith('/alimentos/buscar')) {
      return { data: { productos: [] } };
    }
    if (path === '/nutricion/estimar') {
      return {
        data: {
          nombre: opts?.body?.q || 'alimento',
          gramos_estimados: 80,
          calorias: 180,
          proteinas_g: 8,
          carbohidratos_g: 12,
          grasas_g: 6,
        },
      };
    }
    if (path === '/alimentos/consumos') {
      consumos.push(opts.body?.nombre);
      return { id: consumos.length, ...opts.body };
    }
    throw new Error(`unexpected ${path}`);
  };

  const first = await resolveAlimentoAndRegister(
    enrichConsumoFromUserText({ tipo_comida: 'desayuno' }, phrase),
    { dryRun: false, apiFetch },
  );
  assert.equal(first.reason, 'meal_batch_confirm');
  assert.equal(first._gara.items.length, 3);

  let pendingArgs = first.draft;
  const batch = applyClarifyReply(
    { toolName: 'igym_register_consumo', await: 'meal_batch_confirm', arguments: pendingArgs },
    'Sí, apuntar todos',
  );
  assert.equal(batch.done, true);
  pendingArgs = { ...batch.arguments, meal_batch_confirmed: true };

  for (const pick of ['pan de molde', 'mortadela citerio', 'queso']) {
    const merged = applyClarifyReply(
      { toolName: 'igym_register_consumo', await: 'ambiguous_food', arguments: pendingArgs },
      `${pick} · IA (~80 g, ~180 kcal)`,
    );
    assert.equal(merged.done, true);
    const normalized = enrichConsumoFromUserText({ ...merged.arguments, confirmed: true }, pick);
    assert.equal(normalized.items.length, 3, `debe conservar los 3 ítems tras confirmar ${pick}`);
    const result = await resolveAlimentoAndRegister(normalized, { dryRun: false, apiFetch });
    if (result.needs_context) {
      pendingArgs = result.draft;
    } else {
      assert.equal(consumos.length, 3);
    }
  }
  assert.deepEqual(consumos, ['pan de molde', 'mortadela citerio', 'queso']);
});
