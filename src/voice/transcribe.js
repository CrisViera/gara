import Groq, { toFile } from 'groq-sdk';
import { config } from '../config.js';
import { buildWhisperPrompt } from './prompt.js';
import { normalizeTranscript } from './normalize.js';
import { repairTranscript, shouldRetryWhisper } from './repair.js';

let client;

function getClient() {
  if (!config.groqApiKey) return null;
  if (!client) {
    client = new Groq({
      apiKey: config.groqApiKey,
      timeout: config.groqTimeoutMs,
      maxRetries: 1,
    });
  }
  return client;
}

async function callWhisper(groq, buffer, mime, linkedApps = [], { conversational = false } = {}) {
  const ext = mime.includes('ogg') ? 'ogg' : mime.includes('mp4') ? 'mp4' : 'webm';
  const file = await toFile(buffer, `clip.${ext}`, { type: mime || 'audio/webm' });
  const params = {
    file,
    model: config.groqWhisperModel,
    language: config.groqWhisperLanguage,
    temperature: 0,
    response_format: 'json',
  };
  const prompt = buildWhisperPrompt(config.groqWhisperPrompt, linkedApps, { conversational });
  if (prompt) params.prompt = prompt;
  const result = await groq.audio.transcriptions.create(params);
  return String(result?.text || '').trim();
}

function pickBestTranscript(a, b) {
  const na = normalizeTranscript(a);
  const nb = normalizeTranscript(b);
  if (!na) return nb;
  if (!nb) return na;
  if (na === nb) return na;
  const aSusp = shouldRetryWhisper(na);
  const bSusp = shouldRetryWhisper(nb);
  if (aSusp && !bSusp) return nb;
  if (bSusp && !aSusp) return na;
  return nb.length >= na.length ? nb : na;
}

/**
 * Transcribe audio (webm/ogg/mp4) a texto en español.
 */
export async function transcribeAudioBuffer(
  buffer,
  mime = 'audio/webm',
  { linkedApps = [], context = [] } = {},
) {
  const groq = getClient();
  if (!groq) {
    const err = new Error('No hay clave Groq para transcribir.');
    err.status = 503;
    throw err;
  }
  if (!buffer?.length) return '';

  let text = '';
  try {
    text = await callWhisper(groq, buffer, mime, linkedApps);
  } catch (firstErr) {
    try {
      text = await callWhisper(groq, buffer, mime, linkedApps);
    } catch {
      throw firstErr;
    }
  }

  let normalized = normalizeTranscript(text);

  if (shouldRetryWhisper(normalized)) {
    try {
      const retry = await callWhisper(groq, buffer, mime, linkedApps, { conversational: true });
      normalized = pickBestTranscript(normalized, retry);
    } catch {
      /* mantener primera pasada */
    }
  }

  return repairTranscript(normalized, { context });
}
