import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cpuPercent,
  hostHotKey,
  hostTone,
  parseCpuLine,
  parseMeminfo,
} from '../src/ops/hostMetrics.js';
import { shouldNotifyTone } from '../src/ops/watch.js';

const mem = (pct, swapPct = 0, swapTotal = 0) => ({
  pct,
  swapPct,
  swapTotal,
  total: 100,
  used: pct,
  available: 100 - pct,
});

test('el porcentaje de CPU sale del delta de /proc/stat', () => {
  const a = parseCpuLine('cpu  100 0 100 800 0 0 0 0');
  const b = parseCpuLine('cpu  150 0 150 850 0 0 0 0');
  assert.equal(cpuPercent(null, b), null);
  assert.equal(cpuPercent(a, b), 66.7);
});

test('hostTone sube de tranquilo a urgencia según RAM, disco y swap', () => {
  assert.equal(hostTone(null).level, 'idle');
  assert.equal(hostTone({ cpu: 10, mem: mem(40), disk: { pct: 20 } }).level, 'ok');
  assert.equal(hostTone({ cpu: 10, mem: mem(76), disk: { pct: 20 } }).level, 'alert');
  assert.equal(hostTone({ cpu: 10, mem: mem(88), disk: { pct: 20 } }).level, 'warning');
  assert.equal(hostTone({ cpu: 10, mem: mem(40), disk: { pct: 91 } }).level, 'critical');
  assert.equal(hostTone({ cpu: 96, mem: mem(40), disk: { pct: 20 } }).level, 'warning');
  assert.equal(
    hostTone({ cpu: 10, mem: mem(40, 72, 2_000_000_000), disk: { pct: 20 } }).level,
    'critical',
  );
});

test('la alerta de consumo no se repite hasta que cambia el motivo o pasa el plazo', () => {
  const sample = { cpu: 10, mem: mem(88), disk: { pct: 20 } };
  const tone = hostTone(sample);
  const fingerprint = `host:${tone.level}:${hostHotKey(sample)}`;
  assert.equal(shouldNotifyTone({}, tone, fingerprint, 1_000), true);
  assert.equal(
    shouldNotifyTone({ fingerprint, level: tone.level, at: 1_000 }, tone, fingerprint, 2_000),
    false,
  );
  assert.equal(
    shouldNotifyTone({ fingerprint, level: 'alert', at: 1_000 }, tone, fingerprint, 2_000),
    true,
  );
});

test('parseMeminfo usa MemAvailable', () => {
  const parsed = parseMeminfo('MemTotal: 1000 kB\nMemAvailable: 250 kB\nSwapTotal: 0 kB\nSwapFree: 0 kB\n');
  assert.equal(parsed.pct, 75);
  assert.equal(parsed.swapPct, 0);
});
