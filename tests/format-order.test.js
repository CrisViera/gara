import test from 'node:test';
import assert from 'node:assert/strict';
import { orderedBlock, orderedConfirm, joinSections } from '../src/present/format.js';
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
  assert.match(out.mensaje, /En Mindra, hoy:\n/);
  assert.match(out.mensaje, /tristeza/);
  assert.match(out.mensaje, /ansia/);
});
