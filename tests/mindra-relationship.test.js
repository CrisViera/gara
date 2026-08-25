import test from 'node:test';
import assert from 'node:assert/strict';
import {
  inferIntimacyConsent,
  inferIntimacyType,
  parseMindraScales,
  resolveCouplePlan,
} from '../src/adapters/mindraRelationship.js';

test('parseMindraScales lee presencia y deseo', () => {
  const s = parseMindraScales('registra intimidad emocional, presencia 8, deseo 3');
  assert.equal(s.presence, 8);
  assert.equal(s.desire_self, 3);
});

test('inferIntimacyConsent detecta presión', () => {
  assert.equal(inferIntimacyConsent('me sentí presionada'), 'pressured');
  assert.equal(inferIntimacyConsent('consentimiento claro y mutuo'), 'yes');
});

test('resolveCouplePlan pide aclaración con varios pendientes', () => {
  const list = [
    { id: 1, title: 'Cena sin móvil', status: 'proposed' },
    { id: 2, title: 'Paseo juntos', status: 'accepted' },
  ];
  const r = resolveCouplePlan(list, { descripcion: 'marca hecho el plan de pareja' });
  assert.ok(r.mensaje);
  assert.equal(r.plan, undefined);
  assert.equal(r.ambiguous?.length, 2);
});

test('resolveCouplePlan usa plan_id', () => {
  const list = [{ id: 5, title: 'X', status: 'proposed' }];
  assert.equal(resolveCouplePlan(list, { plan_id: 5 }).plan?.id, 5);
});

test('resolveCouplePlan resuelve por tokens del título', () => {
  const list = [
    { id: 1, title: 'E2E plan cena 123', status: 'proposed' },
    { id: 2, title: 'E2E plan otro 123', status: 'proposed' },
  ];
  const r = resolveCouplePlan(list, { descripcion: 'marca hecho E2E plan cena 123' });
  assert.equal(r.plan?.id, 1);
});

test('inferIntimacyType', () => {
  assert.equal(inferIntimacyType('abrazo largo'), 'physical');
  assert.equal(inferIntimacyType('sexo con conexión'), 'sexual');
});
