import Groq, { toFile } from 'groq-sdk';
import { config } from '../config.js';

let client;

function getClient() {
  if (!config.groqApiKey) return null;
  if (!client) {
    client = new Groq({
      apiKey: config.groqApiKey,
      timeout: config.groqTimeoutMs,
      maxRetries: 0,
    });
  }
  return client;
}

/**
 * Transcribe audio (webm/ogg/mp4) a texto en español.
 */
export async function transcribeAudioBuffer(buffer, mime = 'audio/webm') {
  const groq = getClient();
  if (!groq) {
    const err = new Error('No hay clave Groq para transcribir.');
    err.status = 503;
    throw err;
  }
  const ext = mime.includes('ogg') ? 'ogg' : mime.includes('mp4') ? 'mp4' : 'webm';
  const file = await toFile(buffer, `clip.${ext}`, { type: mime || 'audio/webm' });
  const result = await groq.audio.transcriptions.create({
    file,
    model: config.groqWhisperModel,
    language: 'es',
    temperature: 0,
    response_format: 'json',
  });
  const text = String(result?.text || '').trim();
  return text;
}
