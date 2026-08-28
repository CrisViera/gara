import { EdgeTTS } from '@andresaya/edge-tts';
import { config } from '../config.js';

let voicesCache = null;
let voicesCacheAt = 0;
const VOICES_TTL_MS = 24 * 60 * 60 * 1000;

function rateToEdge(rate) {
  const r = Number(rate);
  if (!Number.isFinite(r)) return '+0%';
  const pct = Math.round((r - 1) * 100);
  if (pct === 0) return '+0%';
  const clamped = Math.max(-35, Math.min(30, pct));
  return `${clamped >= 0 ? '+' : ''}${clamped}%`;
}

function pitchToEdge(pitch) {
  const p = Number(pitch);
  if (!Number.isFinite(p)) return '+0Hz';
  const hz = Math.round((p - 1) * 50);
  if (hz === 0) return '+0Hz';
  const clamped = Math.max(-20, Math.min(20, hz));
  return `${clamped >= 0 ? '+' : ''}${clamped}Hz`;
}

function pickVoiceId(requested) {
  const voice = String(requested || '').trim();
  if (voice && /^es-[A-Z]{2}-.+/i.test(voice)) return voice;
  return config.garaTtsVoice;
}

/**
 * Voces neurales en español (cache 24 h).
 */
export async function listSpanishNeuralVoices() {
  if (voicesCache && Date.now() - voicesCacheAt < VOICES_TTL_MS) return voicesCache;
  const tts = new EdgeTTS();
  const raw = await tts.getVoicesByLanguage('es');
  voicesCache = raw
    .filter((v) => /Neural/i.test(v.ShortName))
    .map((v) => ({
      id: v.ShortName,
      name: v.FriendlyName || v.LocalName || v.ShortName,
      locale: v.Locale,
      gender: v.Gender,
    }))
    .sort((a, b) => a.locale.localeCompare(b.locale) || a.name.localeCompare(b.name));
  voicesCacheAt = Date.now();
  return voicesCache;
}

/**
 * Sintetiza texto a MP3 con voces neurales de Edge.
 */
export async function synthesizeSpeech(text, { voice, rate, pitch } = {}) {
  const input = String(text || '').trim().slice(0, 600);
  if (!input) return { audio: '', mime: 'audio/mpeg', duration: 0 };

  const tts = new EdgeTTS();
  await tts.synthesize(input, pickVoiceId(voice), {
    rate: rateToEdge(rate),
    pitch: pitchToEdge(pitch),
  });
  const buffer = tts.toBuffer();
  const info = tts.getAudioInfo();
  return {
    audio: buffer.toString('base64'),
    mime: 'audio/mpeg',
    duration: info?.estimatedDuration || tts.getDuration() || 0,
  };
}
