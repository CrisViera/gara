import test from 'node:test';
import assert from 'node:assert/strict';
import { listSpanishNeuralVoices, synthesizeSpeech } from '../src/voice/speak.js';

test('listSpanishNeuralVoices incluye voces en español', async () => {
  const voices = await listSpanishNeuralVoices();
  assert.ok(voices.length >= 10);
  assert.ok(voices.some((v) => v.id === 'es-ES-ElviraNeural'));
});

test('synthesizeSpeech devuelve audio mp3 en base64', async (t) => {
  let result;
  try {
    result = await synthesizeSpeech('Hola, prueba de voz.', {
      voice: 'es-ES-ElviraNeural',
      rate: 0.95,
    });
  } catch (err) {
    if (String(err?.message || err).includes('403')) {
      t.skip('Edge TTS respondió 403 desde este host');
      return;
    }
    throw err;
  }
  assert.ok(result.audio.length > 100);
  assert.equal(result.mime, 'audio/mpeg');
  assert.ok(Buffer.from(result.audio, 'base64').length > 1000);
});
