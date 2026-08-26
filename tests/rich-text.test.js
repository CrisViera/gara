import test from 'node:test';
import assert from 'node:assert/strict';
import { renderRichText } from '../frontend/src/lib/richText.js';

test('renderRichText aplica negrita, cursiva y títulos', () => {
  const html = renderRichText('## Desayuno\n· **Café** · *80 kcal*\n\n*Listo*');
  assert.match(html, /class="rt-h2"/);
  assert.match(html, /<strong>Café<\/strong>/);
  assert.match(html, /<em>80 kcal<\/em>/);
  assert.match(html, /class="rt-li"/);
  assert.match(html, /class="rt-gap"/);
  assert.match(html, /<em>Listo<\/em>/);
});

test('renderRichText escapa HTML peligroso', () => {
  const html = renderRichText('<script>alert(1)</script> **ok**');
  assert.match(html, /&lt;script&gt;/);
  assert.doesNotMatch(html, /<script>/);
  assert.match(html, /<strong>ok<\/strong>/);
});
