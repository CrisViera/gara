import test from 'node:test';
import assert from 'node:assert/strict';
import {
  preferStructuredRead,
  scrubFinalReply,
  scrubUserName,
} from '../src/orchestrator/scrub.js';

test('scrubUserName corrige Criscrian → Cristhian', () => {
  const out = scrubUserName(
    'Criscrian, en iGym tienes registrado el desayuno.',
    'Cristhian',
  );
  assert.match(out, /^Cristhian,/);
  assert.doesNotMatch(out, /Criscrian/);
});

test('scrubUserName no toca palabras distintas', () => {
  const out = scrubUserName('Cristiano Ronaldo no es el usuario.', 'Cristhian');
  assert.match(out, /Cristiano/);
});

test('preferStructuredRead recupera listado si el modelo usó viñetas raras', () => {
  const structured =
    '## En iGym, desayuno\n· **Sándwich mixto** · 180 g · *420 kcal*\n· **Café con Leche Galao** · 200 g · *80 kcal*';
  const mangled =
    'Cristhian, en **iGym** tienes anotado para el desayuno:\n\n- Sándwich mixto\n- Café con Leche Galao\n\nEso es todo.';
  const out = preferStructuredRead(mangled, [
    {
      status: 'executed',
      tool: 'igym_get_nutricion_hoy',
      result: { mensaje: structured },
    },
  ]);
  assert.equal(out, structured);
});

test('preferStructuredRead prioriza siempre el mensaje estructurado de la tool', () => {
  const structured = '## Desayuno\n· **Café**';
  const spoken = 'En iGym el desayuno fue café, nada más.';
  const out = preferStructuredRead(spoken, [
    {
      status: 'executed',
      tool: 'igym_get_nutricion_hoy',
      result: { mensaje: structured },
    },
  ]);
  assert.equal(out, structured);
});

test('scrubFinalReply corrige nombre y conserva estructura', () => {
  const structured =
    '## En iGym, desayuno\n· **Sándwich mixto** · 180 g · *420 kcal*\n· **Café con Leche Galao** · 200 g · *80 kcal*';
  const out = scrubFinalReply(
    'Criscrian, en iGym tienes registrado para el desayuno:\n= Sándwich mixto\n- Café',
    [
      {
        status: 'executed',
        tool: 'igym_get_nutricion_hoy',
        result: { mensaje: structured },
      },
    ],
    'Cristhian',
  );
  assert.equal(out, structured);
  assert.doesNotMatch(out, /Criscrian|=/);
});
