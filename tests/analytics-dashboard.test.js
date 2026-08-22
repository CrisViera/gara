import test from 'node:test';
import assert from 'node:assert/strict';
import { buildComparison } from '../src/analytics/compare.js';
import { dashboardToCsv } from '../src/analytics/export.js';
import { attachEventLabels, humanizeEventType } from '../src/analytics/labels.js';
import { aggregateEvents } from '../src/analytics/aggregateCore.js';

test('buildComparison calcula delta y porcentaje', () => {
  const cmp = buildComparison(
    { chatTurns: 12, conversionsOk: 8 },
    { chatTurns: 10, conversionsOk: 4 },
  );
  assert.equal(cmp.chatTurns.delta, 2);
  assert.equal(cmp.chatTurns.deltaPct, 20);
  assert.equal(cmp.conversionsOk.delta, 4);
  assert.equal(cmp.conversionsOk.deltaPct, 100);
});

test('humanizeEventType y attachEventLabels en español', () => {
  assert.equal(humanizeEventType('chat_turn'), 'Turno de chat');
  const rows = attachEventLabels([{ type: 'conversion_ok', count: 3 }]);
  assert.equal(rows[0].label, 'Conversión correcta');
});

test('aggregateEvents incluye embudo con tasas', () => {
  const events = [
    { ts: Date.now(), type: 'chat_turn', meta: {} },
    { ts: Date.now(), type: 'chat_turn', meta: {} },
    { ts: Date.now(), type: 'conversion_ok', meta: {} },
    { ts: Date.now(), type: 'download_clicked', meta: {} },
  ];
  const agg = aggregateEvents(events);
  assert.equal(agg.funnel.steps[0].count, 2);
  assert.equal(agg.funnel.steps[2].count, 1);
  assert.equal(agg.funnel.rates.okToDownload, 100);
});

test('dashboardToCsv exporta secciones clave', () => {
  const csv = dashboardToCsv({
    rangeDays: 7,
    generatedAt: Date.UTC(2026, 0, 15),
    overview: {
      totals: { chatTurns: 5, events: 10 },
      breakdown: { byType: [{ type: 'chat_turn', label: 'Turno de chat', count: 5 }] },
    },
    funnel: { steps: [{ label: 'Turnos de chat', count: 5 }] },
    comparison: {
      chatTurns: { current: 5, previous: 3, delta: 2, deltaPct: 66.7 },
    },
  });
  assert.match(csv, /^seccion,metrica,valor/);
  assert.match(csv, /general,chatTurns,5/);
  assert.match(csv, /eventos,Turno de chat,5/);
  assert.match(csv, /embudo,Turnos de chat,5/);
  assert.match(csv, /comparativa_chatTurns,delta,2/);
});
