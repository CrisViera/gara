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
];

for (const case_ of GOLDEN) {
  test(`golden ${case_.id}: plantilla fiel`, () => {
    const reply = userFacingReply({ actions: case_.actions });
    for (const re of case_.must) assert.match(reply, re);
    for (const re of case_.mustNot) assert.doesNotMatch(reply, re);
  });
}

test('scrubFalseWriteClaims bloquea fingir registro sin write', () => {
  const scrubbed = scrubFalseWriteClaims('Lo he apuntado en iGym.', [
    { status: 'executed', tool: 'igym_get_nutricion_hoy', result: { mensaje: 'Hoy 100 kcal' } },
  ]);
  assert.doesNotMatch(scrubbed, /lo he apuntado/i);
  assert.match(scrubbed, /aún no|Aún no|Dime otra vez/i);
});

test('scrubFalseWriteClaims permite claim tras write real', () => {
  const text = scrubFalseWriteClaims('Lo he apuntado en iGym: yogur.', [
    {
      status: 'executed',
      tool: 'igym_register_consumo',
      result: { mensaje: 'Lo he apuntado de verdad en iGym (merienda) yogur (100 g).' },
    },
  ]);
  assert.match(text, /apuntado/i);
});
