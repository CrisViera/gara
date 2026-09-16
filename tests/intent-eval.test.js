/**
 * Eval de intents (quick path). CI-friendly: falla si baja el acierto.
 * Amplía CASES con frases reales de producción.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { inferQuickAction } from '../src/intent/quick.js';

const CASES = [
  ['añade leche a la lista', 'quefalta_add_to_list'],
  ['está el PC encendido', 'carmen_pc_status'],
  ['cómo está la casa', 'gara_house_health'],
  ['qué hay pendiente', 'gara_list_pending'],
  ['cuántos bans', 'crowdsec_status'],
  ['abre Carmen', 'open_app'],
  ['qué recordatorios tengo', 'gara_list_reminders'],
];

test('eval intents quick: acierto mínimo 85%', () => {
  let ok = 0;
  const misses = [];
  for (const [text, expected] of CASES) {
    const got = inferQuickAction(text)?.tool;
    if (got === expected) ok += 1;
    else misses.push({ text, expected, got });
  }
  const rate = ok / CASES.length;
  assert.ok(
    rate >= 0.85,
    `Acierto ${(rate * 100).toFixed(0)}% < 85%. Fallos: ${JSON.stringify(misses)}`,
  );
});
