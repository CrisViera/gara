import test from 'node:test';
import assert from 'node:assert/strict';
import {
  inferMediaConversionIntent,
  extractYoutubeUrl,
  inferYoutubeConversion,
  parseConversionIntent,
  attachmentFromTurn,
  isFoodPhotoIntent,
} from '../src/intent/mediaConvert.js';

test('inferMediaConversionIntent detecta conversión explícita', () => {
  assert.equal(inferMediaConversionIntent('Convierte este vídeo a mp3'), true);
  assert.equal(inferMediaConversionIntent('solo mira la foto'), false);
});

test('extractYoutubeUrl normaliza enlaces', () => {
  assert.equal(
    extractYoutubeUrl('Pásalo https://youtu.be/abc123xyz'),
    'https://youtu.be/abc123xyz',
  );
});

test('inferYoutubeConversion pide mp3 por defecto', () => {
  const hit = inferYoutubeConversion('Extrae el audio https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  assert.ok(hit);
  assert.equal(hit.format, 'mp3');
  assert.match(hit.url, /youtube/);
});

test('parseConversionIntent vídeo → mp3', () => {
  const intent = parseConversionIntent('a mp3', {
    name: 'clip.mp4',
    mime: 'video/mp4',
  });
  assert.deepEqual(intent, { type: 'file', format: 'mp3', kind: 'video' });
});

test('parseConversionIntent docx → pdf', () => {
  const intent = parseConversionIntent('pásalo a pdf', {
    name: 'informe.docx',
    mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
  assert.deepEqual(intent, { type: 'document', operation: 'docx-to-pdf' });
});

test('attachmentFromTurn prioriza adjunto explícito', () => {
  const file = attachmentFromTurn({
    attachment: { dataUrl: 'data:audio/mp3;base64,abc', name: 'a.mp3', mime: 'audio/mp3' },
    image: 'data:image/jpeg;base64,xyz',
  });
  assert.equal(file.name, 'a.mp3');
  assert.equal(file.mime, 'audio/mp3');
});

test('isFoodPhotoIntent distingue comida de conversión', () => {
  assert.equal(isFoodPhotoIntent('Apunta esta comida', { mime: 'image/jpeg' }), true);
  assert.equal(isFoodPhotoIntent('Convierte a webp', { mime: 'image/jpeg' }), false);
  assert.equal(isFoodPhotoIntent('', { mime: 'video/mp4' }), false);
});
