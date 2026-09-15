import test from 'node:test';
import assert from 'node:assert/strict';
import {
  userHasCapability,
  userHasAnyAnalytics,
  canAccessAnalyticsSection,
  CAPABILITIES,
} from '../src/identity/capabilities.js';
import { grantCapability, publicUser } from '../src/identity/store.js';
import { aggregateEvents } from '../src/analytics/aggregateCore.js';
import { percentile } from '../src/analytics/ops.js';

test('userHasCapability lee capabilities del usuario', () => {
  assert.equal(userHasCapability({ capabilities: ['analytics'] }, CAPABILITIES.ANALYTICS), true);
  assert.equal(userHasCapability({ capabilities: [] }, CAPABILITIES.ANALYTICS), false);
  assert.equal(
    userHasCapability({ capabilities: ['analytics:ops'] }, CAPABILITIES.ANALYTICS_OPS),
    true,
  );
  assert.equal(
    userHasCapability({ capabilities: ['analytics:ops'] }, CAPABILITIES.ANALYTICS_PRODUCT),
    false,
  );
});

test('analytics super-cap otorga todas las secciones', () => {
  const admin = { capabilities: ['analytics'] };
  assert.equal(canAccessAnalyticsSection(admin, 'ops'), true);
  assert.equal(canAccessAnalyticsSection(admin, 'users'), true);
});

test('capabilities granulares limitan secciones', () => {
  const ops = { capabilities: ['analytics:ops'] };
  assert.equal(canAccessAnalyticsSection(ops, 'ops'), true);
  assert.equal(canAccessAnalyticsSection(ops, 'users'), false);
  assert.equal(userHasAnyAnalytics(ops), true);
});

test('publicUser expone capabilities', () => {
  const u = publicUser({
    id: '1',
    name: 'Test',
    email: 'a@b.c',
    createdAt: 1,
    capabilities: ['analytics'],
  });
  assert.deepEqual(u.capabilities, ['analytics']);
  assert.deepEqual(u.ops, { crowdsec: false, openai: false });
});

test('grantCapability persiste en identity store', () => {
  const email = `cap-${Date.now()}@test.local`;
  assert.throws(() => grantCapability(email, 'analytics'));
});

test('aggregateEvents calcula DAU y latencias', () => {
  const now = Date.now();
  const userId = 'user-1';
  const events = [
    { ts: now, type: 'session_start', userId, meta: { source: 'login' } },
    { ts: now, type: 'chat_turn', userId, meta: {} },
    {
      ts: now,
      type: 'conversion_ok',
      userId,
      meta: { durationMs: 100, outputBytes: 500, format: 'mp3' },
    },
    {
      ts: now,
      type: 'tool_executed',
      userId,
      meta: { tool: 'igym_register_water', app: 'igym', durationMs: 50 },
    },
    { ts: now, type: 'fast_path_hit', userId, meta: { path: 'media_conversion' } },
    { ts: now, type: 'llm_turn', userId, meta: { toolCalls: 2 } },
  ];
  const dash = aggregateEvents(events, { userCount: 3, rangeDays: 7, sinceMs: now - 86400000 });
  assert.equal(dash.totals.chatTurns, 1);
  assert.equal(dash.totals.conversionsOk, 1);
  assert.equal(dash.users.dau, 1);
  assert.equal(dash.media.latencyMs.p50, 100);
  assert.equal(dash.product.fastPathHits, 1);
  assert.equal(dash.product.llmTurns, 1);
});

test('percentile calcula p95', () => {
  assert.equal(percentile([10, 20, 30, 40, 100], 50), 30);
  assert.equal(percentile([10, 20, 30, 40, 100], 95), 100);
});
