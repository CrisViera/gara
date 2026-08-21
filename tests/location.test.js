import test from 'node:test';
import assert from 'node:assert/strict';
import { inferQuickAction, inferLocationNeed } from '../src/intent/quick.js';
import { labelFromNominatim, sanitizeCoords, weatherPhrase } from '../src/location/place.js';
import { toolsByName } from '../src/contracts/tools.js';
import { executeTool } from '../src/adapters/index.js';
import { runWithIdentity } from '../src/identity/context.js';
import { userFacingReply } from '../src/orchestrator/index.js';
import { buildSystemPrompt } from '../src/prompts/system.js';

test('request_location está en el catálogo', () => {
  const tool = toolsByName().get('request_location');
  assert.equal(tool.autonomy, 'auto');
});

test('inferLocationNeed reconoce tiempo y dónde estoy', () => {
  assert.equal(inferLocationNeed('dónde estoy'), true);
  assert.equal(inferLocationNeed('qué tiempo hace'), true);
  assert.equal(inferLocationNeed('dime el clima'), true);
  assert.equal(inferLocationNeed('apunta un vaso de agua'), false);
});

test('formatPlaceReply no niega el clima', async () => {
  const { formatPlaceReply } = await import('../src/location/place.js');
  const reply = formatPlaceReply('qué tiempo hace', {
    label: 'Vegueta, Las Palmas',
    weather: '22 °C, despejado',
    summary: 'Vegueta, Las Palmas. 22 °C, despejado',
  }, 'Cristhian');
  assert.match(reply, /22/);
  assert.match(reply, /Vegueta|Las Palmas/);
  assert.doesNotMatch(reply, /no tengo acceso/i);
});

test('inferQuickAction pide ubicación si no hay zona', () => {
  const hit = inferQuickAction('Dónde estoy');
  assert.equal(hit.tool, 'request_location');
  assert.notEqual(inferQuickAction('Dónde estoy', {}, { hasLocation: true })?.tool, 'request_location');
});

test('sanitizeCoords y etiqueta Nominatim', () => {
  assert.equal(sanitizeCoords({ lat: 28.1, lon: -15.4 }).lat, 28.1);
  assert.equal(sanitizeCoords({ lat: 200, lon: 0 }), null);
  const label = labelFromNominatim({
    address: { suburb: 'Vegueta', city: 'Las Palmas de Gran Canaria', country: 'España' },
  });
  assert.match(label, /Vegueta/);
  assert.match(label, /Las Palmas/);
  assert.match(weatherPhrase(0, 22), /22/);
});

test('request_location pide permiso si no hay zona', async () => {
  const result = await runWithIdentity({ user: { id: 'u1', name: 'Cris' }, links: {} }, () =>
    executeTool('request_location', {}),
  );
  assert.equal(result.type, 'location_request');
});

test('userFacingReply explica el permiso', () => {
  const reply = userFacingReply({
    actions: [
      {
        status: 'executed',
        tool: 'request_location',
        result: {
          type: 'location_request',
          mensaje: 'Para eso necesito tu ubicación. Pulsa Permitir cuando te lo pida el teléfono.',
        },
      },
    ],
  });
  assert.match(reply, /ubicación/);
});

test('el prompt avisa si no hay ubicación', () => {
  const prompt = buildSystemPrompt({});
  assert.match(prompt, /request_location/);
  const withPlace = buildSystemPrompt({ placeSummary: 'Telde, España. 22 °C, despejado' });
  assert.match(withPlace, /Telde/);
});
