import test from 'node:test';
import assert from 'node:assert/strict';
import { detectPlatform } from '../frontend/src/platform.js';

test('detectPlatform: iPhone es glass, Android es material', () => {
  assert.deepEqual(detectPlatform('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', 'iPhone', 5), {
    os: 'ios',
    ui: 'glass',
  });
  assert.deepEqual(detectPlatform('Mozilla/5.0 (Linux; Android 14; Pixel 8)', 'Linux armv8l', 5), {
    os: 'android',
    ui: 'material',
  });
  assert.equal(detectPlatform('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15)', 'MacIntel', 0).ui, 'glass');
  assert.equal(detectPlatform('Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 'Win32', 0).ui, 'material');
});

test('iPadOS táctil sin iPad en UA cuenta como iOS glass', () => {
  assert.deepEqual(detectPlatform('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 'MacIntel', 5), {
    os: 'ios',
    ui: 'glass',
  });
});
