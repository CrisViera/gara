/**
 * Golden set: naturalidad (plantilla sin coletilla) + no-alucinación de escrituras.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { userFacingReply } from '../src/orchestrator/index.js';
import { scrubFalseWriteClaims } from '../src/orchestrator/scrub.js';

const GOLDEN = [
  {
    id: 'nutricion',
    actions: [
      {
        status: 'executed',
        tool: 'igym_get_nutricion_hoy',
        result: {
          mensaje:
            'Hoy en iGym vas así:\n2009 de 2828 kcal\n\nDesayuno\nBocadillo · 912 kcal\n\nCena\nPechuga · 360 kcal',
        },
      },
    ],
    must: [/iGym/, /2009/, /Desayuno/, /Pechuga/],
    mustNot: [/Seguimos con algo más/, /lo he apuntado/i],
  },
  {
    id: 'lista',
    actions: [
      {
        status: 'executed',
        tool: 'quefalta_add_to_list',
        result: { mensaje: 'He añadido a la lista de QueFalta:\nleche\npan' },
      },
    ],
    must: [/QueFalta/, /leche/, /pan/],
    mustNot: [/Seguimos/],
  },
  {
    id: 'emocion',
    actions: [
      {
        status: 'executed',
        tool: 'mindra_create_emotion',
        result: { mensaje: 'He apuntado tristeza en Mindra.', emotion: 'tristeza' },
      },
    ],
    must: [/Mindra/, /tristeza/],
    mustNot: [/Seguimos/],
  },
  {
    id: 'agua',
    actions: [
      {
        status: 'executed',
        tool: 'igym_register_water',
        result: { mensaje: 'He apuntado 250 ml de agua en iGym.' },
      },
    ],
    must: [/250/, /agua/, /iGym/],
    mustNot: [/Seguimos/],
  },
  {
    id: 'serie',
    actions: [
      {
        status: 'executed',
        tool: 'igym_register_serie',
        result: { mensaje: 'Registrado en iGym:\nPress · 8 reps · 30 kg' },
      },
    ],
    must: [/Press/, /8 reps/, /iGym/],
    mustNot: [/Seguimos/],
  },
  {
    id: 'despensa',
    actions: [
      {
        status: 'executed',
        tool: 'quefalta_query_stock',
        result: { mensaje: 'En QueFalta queda:\nleche ×2\nhuevos ×6' },
      },
    ],
    must: [/QueFalta/, /leche/, /huevos/],
    mustNot: [/lo he apuntado/i],
  },
  {
    id: 'tareas',
    actions: [
      {
        status: 'executed',
        tool: 'questly_list_pending_tasks',
        result: { mensaje: 'Pendientes en Questly:\nDeberes\nRecoger habitación' },
      },
    ],
    must: [/Questly/, /Deberes/],
    mustNot: [/he registrado/i],
  },
  {
    id: 'poemas',
    actions: [
      {
        status: 'executed',
        tool: 'musametrica_list_recent_poems',
        result: { mensaje: 'Poemas recientes en MusaMetrica:\nMar (soneto)' },
      },
    ],
    must: [/MusaMetrica/, /Mar/],
    mustNot: [/Seguimos/],
  },
  {
    id: 'abrir',
    actions: [
      {
        status: 'executed',
        tool: 'open_app',
        result: { type: 'open_app', label: 'iGym', url: 'https://igym.example' },
      },
    ],
    must: [/iGym|abro/i],
    mustNot: [/apuntado/i],
  },
  {
    id: 'entrenos',
    actions: [
      {
        status: 'executed',
        tool: 'igym_list_workout',
        result: { mensaje: 'Hoy en iGym:\n1. Press · 8 reps · 30 kg' },
      },
    ],
    must: [/iGym/, /Press/],
    mustNot: [/lo he apuntado/i],
  },
];

for (const case_ of GOLDEN) {
  test(`golden ${case_.id}: plantilla fiel`, () => {
    const reply = userFacingReply({ actions: case_.actions });
    for (const re of case_.must) assert.match(reply, re);
    for (const re of case_.mustNot) assert.doesNotMatch(reply, re);
  });
}

const SCRUB_CASES = [
  {
    id: 'consulta-nutricion',
    claim: 'Lo he apuntado en iGym.',
    actions: [{ status: 'executed', tool: 'igym_get_nutricion_hoy', result: { mensaje: 'Hoy 100 kcal' } }],
    allow: false,
  },
  {
    id: 'lista-consulta',
    claim: 'He registrado la compra en QueFalta.',
    actions: [{ status: 'executed', tool: 'quefalta_query_shopping_list', result: { mensaje: 'Lista vacía' } }],
    allow: false,
  },
  {
    id: 'write-consumo',
    claim: 'Lo he apuntado en iGym: yogur.',
    actions: [
      {
        status: 'executed',
        tool: 'igym_register_consumo',
        result: { mensaje: 'Lo he apuntado de verdad en iGym (merienda) yogur (100 g).' },
      },
    ],
    allow: true,
  },
  {
    id: 'write-lista',
    claim: 'He anotado leche en QueFalta.',
    actions: [
      {
        status: 'executed',
        tool: 'quefalta_add_to_list',
        result: { mensaje: 'He añadido a la lista de QueFalta:\nleche' },
      },
    ],
    allow: true,
  },
];

for (const c of SCRUB_CASES) {
  test(`scrub ${c.id}`, () => {
    const out = scrubFalseWriteClaims(c.claim, c.actions);
    if (c.allow) {
      assert.match(out, /apuntado|anotado/i);
    } else {
      assert.doesNotMatch(out, /lo he apuntado|he registrado|he anotado/i);
    }
  });
}

test('scrub avisa claro si no se guardó en Mindra', () => {
  const out = scrubFalseWriteClaims('Lo he apuntado en Mindra.', [
    { status: 'error', tool: 'mindra_create_emotion', error: 'Mindra no respondió' },
  ]);
  assert.match(out, /Mindra no respondió|No he podido guardarlo en Mindra/i);
});

test('scrub en consulta usa el mensaje de la tool, no falso fallo de guardado', () => {
  const out = scrubFalseWriteClaims('Lo he apuntado en Mindra.', [
    { status: 'executed', tool: 'mindra_list_emotions', result: { mensaje: 'No hay emociones hoy.' } },
  ]);
  assert.match(out, /No hay emociones hoy/i);
  assert.doesNotMatch(out, /No he podido guardarlo/i);
});

test('scrub no trata «emociones registradas» de una consulta como escritura', () => {
  const out = scrubFalseWriteClaims('Hoy no hay emociones registradas en Mindra.', [
    {
      status: 'executed',
      tool: 'mindra_list_emotions',
      result: { mensaje: 'En Mindra no tienes emociones apuntadas de hoy.' },
    },
  ]);
  assert.match(out, /no tienes emociones apuntadas|emociones registradas/i);
  assert.doesNotMatch(out, /No he podido guardarlo/i);
});

test('scrub no deja Listo vacío sin acciones', () => {
  const out = scrubFalseWriteClaims('Listo.', []);
  assert.doesNotMatch(out, /^Listo\.?$/i);
  assert.match(out, /apunto de verdad|qué quieres hacer/i);
});
