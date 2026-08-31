import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildModelHistory,
  buildThreadSummary,
  estimateTokens,
  inferThreadTopic,
  isAmbiguousForQuick,
  retrieveRelevantTurns,
  sliceByTokens,
  sliceHistory,
  sliceForSynth,
  verifiedBlocksFromActions,
  dataBlockFromActions,
} from '../src/orchestrator/context.js';
import { buildSynthPrompt, buildSystemPrompt } from '../src/prompts/system.js';
import { config } from '../src/config.js';
import { memoryPromptLines, sanitizeMemory } from '../src/memory/store.js';

test('sliceHistory respeta el límite', () => {
  const msgs = Array.from({ length: 40 }, (_, i) => ({ role: 'user', content: String(i) }));
  assert.equal(sliceHistory(msgs, 24).length, 24);
  assert.equal(sliceHistory(msgs, 24)[0].content, '16');
});

test('sliceByTokens prioriza recientes', () => {
  const msgs = [
    { role: 'user', content: 'a'.repeat(2000) },
    { role: 'assistant', content: 'b'.repeat(2000) },
    { role: 'user', content: 'hola corto' },
  ];
  const out = sliceByTokens(msgs, 80);
  assert.ok(out.length >= 1);
  assert.equal(out.at(-1).content, 'hola corto');
});

test('retrieveRelevantTurns encuentra turnos viejos', () => {
  const history = [
    { role: 'user', content: 'qué he comido de desayuno con bocadillo' },
    { role: 'gara', content: 'Desayuno bocadillo 900 kcal' },
    ...Array.from({ length: 10 }, () => ({ role: 'user', content: 'ok' })),
    { role: 'user', content: 'y el bocadillo de hoy?' },
  ];
  const hits = retrieveRelevantTurns(history, 'bocadillo desayuno', { excludeRecent: 8, maxTurns: 2 });
  assert.ok(hits.some((m) => /bocadillo/i.test(m.content)));
});

test('buildModelHistory mezcla retrieval y recientes', () => {
  const history = [
    { role: 'user', content: 'macros de pechuga y pollo' },
    { role: 'gara', content: 'Pechuga 360 kcal' },
    ...Array.from({ length: 12 }, (_, i) => ({ role: 'user', content: `msg ${i}` })),
    { role: 'user', content: 'cuánta pechuga llevo' },
  ];
  const out = buildModelHistory(history, 'pechuga', { synthLimit: 6, maxTokens: 2000 });
  assert.ok(out.length >= 2);
  assert.ok(out.some((m) => /pechuga/i.test(m.content)));
});

test('isAmbiguousForQuick detecta referencias vagas', () => {
  assert.equal(isAmbiguousForQuick('apunta eso otra vez'), true);
  assert.equal(isAmbiguousForQuick('he bebido un vaso de agua'), false);
});

test('dataBlockFromActions expone mensaje y macros', () => {
  const block = dataBlockFromActions([
    {
      status: 'executed',
      result: {
        mensaje: 'Hoy 2009 kcal',
        macros: { kcal: 2009 },
        meals: [{ label: 'Cena', items: [] }],
      },
    },
  ]);
  assert.match(block.mensaje, /2009/);
  assert.equal(block.macros.kcal, 2009);
  assert.ok(Array.isArray(block.visuals));
});

test('estimateTokens es positivo', () => {
  assert.ok(estimateTokens('hola mundo') >= 1);
});

test('sliceForSynth normaliza role gara → assistant', () => {
  const out = sliceForSynth([{ role: 'gara', text: 'hola' }, { role: 'user', content: 'qué tal' }], 10);
  assert.equal(out[0].role, 'assistant');
  assert.equal(out[0].content, 'hola');
});

test('inferThreadTopic por tool y texto', () => {
  assert.equal(
    inferThreadTopic([{ tool: 'igym_get_nutricion_hoy' }], 'qué he comido'),
    'nutrición',
  );
});

test('verifiedBlocksFromActions extrae mensajes', () => {
  const blocks = verifiedBlocksFromActions([
    { status: 'executed', result: { mensaje: 'Lista:\nleche\npan' } },
  ]);
  assert.deepEqual(blocks, ['Lista:\nleche\npan']);
});

test('buildThreadSummary incluye tema', () => {
  const s = buildThreadSummary(
    [
      { role: 'user', content: 'qué he comido hoy' },
      { role: 'gara', content: 'Hoy en iGym vas 2009 kcal' },
    ],
    { topic: 'nutrición' },
  );
  assert.match(s, /nutrición/);
});

test('prompts piden voz natural y estructura', () => {
  const sys = buildSystemPrompt({ threadSummary: 'Tema reciente: nutrición.' });
  assert.match(sys, /ítem por línea/);
  const synth = buildSynthPrompt({ userName: 'Cris' });
  assert.match(synth, /Seguimos con algo más/);
});

test('config expone modelo de chat y ventanas', () => {
  assert.ok(config.llmChatModel || config.groqChatModel);
  assert.ok(config.planHistoryLimit >= 20);
  assert.ok(config.synthMaxTokens >= 500);
  assert.ok(config.synthTemperature > 0);
});

test('sanitizeMemory guarda estilo, hechos y acuerdos', () => {
  const m = sanitizeMemory({
    styleNotes: 'sé más directa',
    durableFacts: ['peso 70 kg'],
    chatAgreements: ['esta semana estoy de viaje'],
  });
  assert.match(m.styleNotes, /directa/);
  assert.ok(m.durableFacts.some((f) => /70/.test(f)));
  assert.ok(m.chatAgreements.some((f) => /viaje/.test(f)));
  const lines = memoryPromptLines(m);
  assert.ok(lines.some((l) => /Estilo/.test(l)));
  assert.ok(lines.some((l) => /Acuerdos/.test(l)));
});
