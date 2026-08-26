import test from 'node:test';
import assert from 'node:assert/strict';
import {
  orderedBlock,
  orderedConfirm,
  joinSections,
  compactListMessage,
  frequencyDigestMessage,
} from '../src/present/format.js';
import { summarizeMindraEmotions } from '../src/adapters/mindraEmotions.js';

test('orderedConfirm: un ítem en frase, varios en bloque', () => {
  assert.equal(orderedConfirm('He apuntado en Mindra', ['tristeza']), 'He apuntado en Mindra tristeza.');
  assert.equal(
    orderedConfirm('He apuntado en Mindra', ['tristeza', 'ansiedad']),
    'He apuntado en Mindra:\ntristeza\nansiedad',
  );
});

test('orderedBlock y joinSections', () => {
  assert.equal(orderedBlock('Lista:', ['pan', 'leche']), 'Lista:\npan\nleche');
  assert.equal(joinSections('A\n1', 'B\n2'), 'A\n1\n\nB\n2');
});

test('summarizeMindraEmotions ordena en líneas', () => {
  const now = new Date();
  const iso = now.toISOString();
  const out = summarizeMindraEmotions(
    {
      data: [
        { emotion: 'tristeza', intensity: 4, created_at: iso },
        { emotion: 'ansia', intensity: 6, created_at: iso },
      ],
    },
    'today',
  );
  assert.match(out.mensaje, /En Mindra, hoy/);
  assert.match(out.mensaje, /tristeza/);
  assert.match(out.mensaje, /ansia/);
});

test('summarizeMindraEmotions digiere muchos registros', () => {
  const now = new Date();
  const data = [];
  for (let i = 0; i < 20; i++) {
    const d = new Date(now);
    d.setMinutes(i);
    data.push({
      emotion: i % 2 === 0 ? 'tristeza' : 'alegría',
      intensity: 5,
      created_at: d.toISOString(),
    });
  }
  const out = summarizeMindraEmotions({ data }, 'today');
  assert.match(out.mensaje, /\*\*20\*\* registros/);
  assert.match(out.mensaje, /Lo más frecuente/);
  assert.match(out.mensaje, /Últimas/);
  assert.doesNotMatch(out.mensaje, /\ntristeza · 5/);
});
